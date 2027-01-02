//! Server glance: load, memory and disks of a host, asked for from its details. One quiet
//! connection stays open while the panel does, so looking again costs a single command.

use std::collections::HashMap;
use std::sync::Arc;

use hopsh_core::AppError;
use hopsh_ssh::QuietConnection as Connection;
use serde::Serialize;
use specta::Type;
use tokio::sync::Mutex;

use crate::rooms::Mine;
use crate::sessions;
use crate::state::AppState;

/// Open connections, by host id.
#[derive(Default)]
pub struct Glances(Mutex<HashMap<String, Arc<Connection>>>);

impl Glances {
    /// Let every connection go (the profile closes).
    pub async fn close_all(&self) {
        let open: Vec<_> = self.0.lock().await.drain().map(|(_, c)| c).collect();
        for c in open {
            c.disconnect().await;
        }
    }
}

/// How full one file system is.
#[derive(Debug, Clone, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Disk {
    /// Where it is mounted.
    pub mount: String,
    /// Size in bytes.
    pub total: f64,
    /// Used bytes.
    pub used: f64,
}

/// A server at this moment. Parts it doesn't tell are left out.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct Glance {
    /// "Ubuntu 24.04 LTS".
    pub os: Option<String>,
    /// Seconds since it started.
    pub uptime: Option<f64>,
    /// Processor cores.
    pub cores: Option<u32>,
    /// Load average of the last minute.
    pub load: Option<f64>,
    /// How busy the processors are, 0 to 100.
    pub cpu: Option<f64>,
    /// Memory in bytes.
    pub memory: Option<f64>,
    /// Memory in use, without what the system would give back.
    pub memory_used: Option<f64>,
    /// Real file systems, fullest first.
    pub disks: Vec<Disk>,
}

/// Reads only; prints one fact per line. The two `cpu` lines are 0.4 s apart.
const SCRIPT: &str = r#"
[ -r /etc/os-release ] && (. /etc/os-release; echo "os $PRETTY_NAME") || echo "os $(uname -sr)"
[ -r /proc/uptime ] && echo "uptime $(cut -d' ' -f1 /proc/uptime)"
echo "cores $(nproc 2>/dev/null || getconf _NPROCESSORS_ONLN 2>/dev/null || sysctl -n hw.ncpu 2>/dev/null)"
if [ -r /proc/loadavg ]; then echo "load $(cut -d' ' -f1 /proc/loadavg)"
else echo "load $(sysctl -n vm.loadavg 2>/dev/null | tr -d '{}' | awk '{print $1}')"; fi
if [ -r /proc/stat ]; then
  head -n 1 /proc/stat; sleep 0.4 2>/dev/null || sleep 1; head -n 1 /proc/stat
fi
if [ -r /proc/meminfo ]; then grep -E '^(MemTotal|MemFree|MemAvailable|Buffers|Cached):' /proc/meminfo
else echo "MemBytes: $(sysctl -n hw.memsize 2>/dev/null)"; fi
echo disks
df -Pk 2>/dev/null
"#;

/// File systems that live in memory or are part of the system image.
fn is_real(device: &str, mount: &str) -> bool {
    let virtual_device = [
        "tmpfs", "devtmpfs", "udev", "overlay", "shm", "none", "efivarfs", "devfs", "map",
    ]
    .contains(&device);
    let system = [
        "/dev",
        "/run",
        "/sys",
        "/proc",
        "/snap",
        "/boot/efi",
        "/System/Volumes",
    ]
    .iter()
    .any(|p| {
        mount
            .strip_prefix(p)
            .is_some_and(|rest| rest.is_empty() || rest.starts_with('/'))
    });
    !virtual_device && !device.starts_with("/dev/loop") && !system
}

/// "/dev/sda1 1000 400 600 40% /srv/my data"
fn disk(line: &str) -> Option<Disk> {
    let mut rest = line;
    let mut fields = [""; 5];
    for f in &mut fields {
        rest = rest.trim_start();
        let end = rest.find(char::is_whitespace)?;
        (*f, rest) = rest.split_at(end);
    }
    let mount = rest.trim();
    let [device, total, used, _, _] = fields;
    let (total, used) = (total.parse::<f64>().ok()?, used.parse::<f64>().ok()?);
    (total > 0.0 && is_real(device, mount)).then(|| Disk {
        mount: mount.to_owned(),
        total: total * 1024.0,
        used: used * 1024.0,
    })
}

/// (busy, total) of a `/proc/stat` line.
fn cpu_times(line: &str) -> Option<(f64, f64)> {
    let t: Vec<f64> = line
        .split_whitespace()
        .skip(1)
        // user nice system idle iowait irq softirq steal; guest time is in user already
        .take(8)
        .map_while(|n| n.parse().ok())
        .collect();
    let total: f64 = t.iter().sum();
    let idle = t.get(3)? + t.get(4).unwrap_or(&0.0);
    Some((total - idle, total))
}

fn parse(out: &str) -> Glance {
    let mut g = Glance::default();
    let mut cpu = Vec::new();
    let mut mem: HashMap<&str, f64> = HashMap::new();
    let mut lines = out.lines();
    for line in lines.by_ref() {
        let Some((key, value)) = line.split_once(' ') else {
            if line.trim() == "disks" {
                break;
            }
            continue;
        };
        let value = value.trim();
        match key {
            "os" => g.os = Some(value.to_owned()).filter(|v| !v.is_empty()),
            "uptime" => g.uptime = value.parse().ok(),
            "cores" => g.cores = value.parse().ok(),
            "load" => g.load = value.parse().ok(),
            "cpu" => cpu.extend(cpu_times(line)),
            "MemBytes:" => g.memory = value.parse().ok(),
            _ => {
                if let Some(name) = key.strip_suffix(':')
                    && let Some(kb) = value
                        .split_whitespace()
                        .next()
                        .and_then(|n| n.parse::<f64>().ok())
                {
                    mem.insert(name, kb * 1024.0);
                }
            }
        }
    }
    if let [(b0, t0), (b1, t1), ..] = cpu[..]
        && t1 > t0
    {
        g.cpu = Some(((b1 - b0) / (t1 - t0) * 100.0).clamp(0.0, 100.0));
    }
    if let Some(total) = mem.get("MemTotal") {
        let of = |k| mem.get(k).copied().unwrap_or(0.0);
        // Kernels before 3.14 don't say what is available.
        let free = mem
            .get("MemAvailable")
            .copied()
            .unwrap_or_else(|| of("MemFree") + of("Buffers") + of("Cached"));
        g.memory = Some(*total);
        g.memory_used = Some((total - free).max(0.0));
    }
    let mut seen = std::collections::HashSet::new();
    g.disks = lines
        // The same device can be mounted many times (containers, bind mounts).
        .filter(|l| seen.insert(l.split_whitespace().next().unwrap_or("").to_owned()))
        .filter_map(disk)
        .collect();
    g.disks
        .sort_by(|a, b| (b.used / b.total).total_cmp(&(a.used / a.total)));
    g
}

/// Look at a host now. The first look connects (asking nothing); later ones reuse it.
#[tauri::command]
#[specta::specta]
pub async fn host_glance(
    state: Mine<Arc<AppState>>,
    glances: Mine<Glances>,
    host_id: String,
) -> Result<Glance, AppError> {
    let params =
        sessions::quiet_params(&state, &host_id, hopsh_ssh::SessionHooks::default()).await?;
    let open = glances.0.lock().await.get(&host_id).cloned();
    let connection = match open.filter(|c| c.is_open()) {
        Some(c) => c,
        None => {
            let c = Arc::new(hopsh_ssh::connect_quiet(&params).await?);
            glances.0.lock().await.insert(host_id.clone(), c.clone());
            c
        }
    };
    // Over stdin to `sh`, whatever the account's own shell is.
    let out = connection
        .run("sh -s", SCRIPT.as_bytes(), params.connect_timeout)
        .await?;
    let glance = parse(&out.stdout);
    if glance.load.is_none() && glance.memory.is_none() && glance.disks.is_empty() {
        return Err(AppError::invalid(
            "This server doesn't say how it is doing. Linux and macOS servers do.",
        )
        .with_detail(out.stderr.trim().to_owned()));
    }
    Ok(glance)
}

/// The panel closed: let the connection go.
#[tauri::command]
#[specta::specta]
pub async fn host_glance_end(glances: Mine<Glances>, host_id: String) -> Result<(), AppError> {
    let open = glances.0.lock().await.remove(&host_id);
    if let Some(c) = open {
        c.disconnect().await;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const LINUX: &str = "os Ubuntu 24.04.1 LTS
uptime 93784.12
cores 4
load 0.52
cpu  100 0 100 800 0 0 0 0 0 0
cpu  130 0 110 860 0 0 0 0 0 0
MemTotal:        8000000 kB
MemFree:          500000 kB
MemAvailable:    6000000 kB
Buffers:          100000 kB
Cached:          5000000 kB
disks
Filesystem     1024-blocks      Used Available Capacity Mounted on
udev               4000000         0   4000000       0% /dev
tmpfs               800000      1000    799000       1% /run
/dev/sda1         40000000  10000000  30000000      25% /
/dev/sdb1        100000000  95000000   5000000      95% /srv/my data
/dev/loop3          60000     60000         0     100% /snap/core/1
/dev/sda1         40000000  10000000  30000000      25% /var/lib/docker/x
";

    #[test]
    fn reads_a_linux_server() {
        let g = parse(LINUX);
        assert_eq!(g.os.as_deref(), Some("Ubuntu 24.04.1 LTS"));
        assert_eq!((g.cores, g.load), (Some(4), Some(0.52)));
        assert_eq!(g.cpu, Some(40.0));
        assert_eq!(g.memory_used, Some(2_000_000.0 * 1024.0));
        let mounts: Vec<_> = g.disks.iter().map(|d| d.mount.as_str()).collect();
        assert_eq!(mounts, ["/srv/my data", "/"]);
    }

    #[test]
    fn reads_what_a_mac_tells() {
        let g = parse(
            "os Darwin 24.1.0\ncores 10\nload 2.10\nMemBytes: 17179869184\ndisks\nFilesystem 1024-blocks Used Available Capacity Mounted on\n/dev/disk3s1s1 971350180 10000000 600000000 2% /\ndevfs 200 200 0 100% /dev\n",
        );
        assert_eq!(g.memory, Some(17_179_869_184.0));
        assert_eq!((g.memory_used, g.cpu), (None, None));
        assert_eq!(g.disks.len(), 1);
    }

    #[test]
    fn an_answer_from_something_else_is_empty() {
        assert_eq!(parse("'sh' is not recognized\n"), Glance::default());
    }
}
