//! Reaching a server that has to be asked first: port knocking (a firewall opens the SSH port
//! after the right ports were tried in the right order) and wake-on-LAN (a magic packet turns
//! the computer on). Both only make sense for a server dialled directly.

use std::io;
use std::net::{Ipv4Addr, SocketAddr};
use std::time::{Duration, Instant};

use hopsh_core::model::{Knock, KnockKind};
use tokio::net::{TcpStream, UdpSocket, lookup_host};

/// Between knocks. They have to arrive in order, and the first one can be the slowest.
const KNOCK_PAUSE: Duration = Duration::from_millis(200);
/// How long a running server may take to answer before it counts as asleep.
const AWAKE: Duration = Duration::from_secs(3);
/// Between tries while it starts, each with another packet (they can get lost).
const WAKE_PAUSE: Duration = Duration::from_secs(3);
/// A computer that starts from cold takes a minute or two.
const WAKE_LIMIT: Duration = Duration::from_secs(150);

/// What a server needs before it lets anyone connect.
#[derive(Debug, Clone, Default)]
pub struct Arrival {
    /// Ports to knock on, in order.
    pub knock: Vec<Knock>,
    /// Hardware address to wake it by.
    pub wake: Option<[u8; 6]>,
}

/// Knock on each port in turn. What happens there doesn't matter, only that it was tried.
async fn knock(host: &str, ports: &[Knock]) {
    if ports.is_empty() {
        return;
    }
    // Looked up once, so every knock goes to the same address.
    let Some(ip) = lookup_host((host, 0))
        .await
        .ok()
        .and_then(|mut a| a.next())
        .map(|a| a.ip())
    else {
        return;
    };
    for k in ports {
        let to = SocketAddr::new(ip, k.port);
        match k.kind {
            KnockKind::Tcp => {
                // Given up after the pause: a second SYN would be a knock too many.
                let _ = tokio::time::timeout(KNOCK_PAUSE, TcpStream::connect(to)).await;
            }
            KnockKind::Udp => {
                let any = if ip.is_ipv4() { "0.0.0.0:0" } else { "[::]:0" };
                if let Ok(s) = UdpSocket::bind(any).await {
                    let _ = s.send_to(&[0], to).await;
                }
                tokio::time::sleep(KNOCK_PAUSE).await;
            }
        }
    }
}

/// Six bytes of ones, then the address sixteen times.
fn magic_packet(mac: [u8; 6]) -> [u8; 102] {
    let mut p = [0xff; 102];
    p[6..].as_chunks_mut().0.fill(mac);
    p
}

/// This computer's address on the network the server is on, if that can be told.
async fn own_address(host: &str) -> Option<SocketAddr> {
    let to = lookup_host((host, 9)).await.ok()?.find(|a| a.is_ipv4())?;
    let s = UdpSocket::bind("0.0.0.0:0").await.ok()?;
    // Sends nothing; the system only picks the way there.
    s.connect(to).await.ok()?;
    s.local_addr().ok()
}

/// Send the magic packet: on the network that leads to `host`, where a computer with several
/// networks would otherwise pick just one, and on the usual one.
pub async fn wake(host: &str, mac: [u8; 6]) -> io::Result<()> {
    let packet = magic_packet(mac);
    let mut from = vec![SocketAddr::from((Ipv4Addr::UNSPECIFIED, 0))];
    if let Some(own) = own_address(host).await {
        from.push(SocketAddr::new(own.ip(), 0));
    }
    let mut result = Err(io::Error::from(io::ErrorKind::NetworkUnreachable));
    for a in from {
        let sent = async {
            let s = UdpSocket::bind(a).await?;
            s.set_broadcast(true)?;
            s.send_to(&packet, (Ipv4Addr::BROADCAST, 9)).await
        };
        match sent.await {
            Ok(_) => result = Ok(()),
            Err(e) if result.is_err() => result = Err(e),
            Err(_) => {}
        }
    }
    result
}

/// Open a connection to a server, knocking and waking it first where that is set up.
/// `waking` is called once it turns out to be asleep.
pub(crate) async fn dial(
    host: &str,
    port: u16,
    arrival: &Arrival,
    limit: Duration,
    waking: impl Fn(),
) -> io::Result<TcpStream> {
    let connect = async |limit| {
        knock(host, &arrival.knock).await;
        tokio::time::timeout(limit, TcpStream::connect((host, port)))
            .await
            .unwrap_or_else(|_| Err(io::ErrorKind::TimedOut.into()))
    };
    let Some(mac) = arrival.wake else {
        return connect(limit).await;
    };
    if let Ok(s) = connect(AWAKE).await {
        return Ok(s);
    }
    waking();
    let started = Instant::now();
    loop {
        wake(host, mac).await?;
        let tried = Instant::now();
        match connect(WAKE_PAUSE).await {
            Ok(s) => return Ok(s),
            Err(e) if started.elapsed() > WAKE_LIMIT => return Err(e),
            Err(_) => tokio::time::sleep(WAKE_PAUSE.saturating_sub(tried.elapsed())).await,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::net::TcpListener;

    #[test]
    fn magic_packets_repeat_the_address() {
        let p = magic_packet([1, 2, 3, 4, 5, 6]);
        assert_eq!(p[..6], [0xff; 6]);
        assert_eq!(p[6..12], [1, 2, 3, 4, 5, 6]);
        assert_eq!(p[96..], [1, 2, 3, 4, 5, 6]);
    }

    #[tokio::test]
    async fn knocks_in_order_before_connecting() {
        let tcp = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let udp = UdpSocket::bind("127.0.0.1:0").await.unwrap();
        let ssh = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let arrival = Arrival {
            knock: vec![
                Knock {
                    port: tcp.local_addr().unwrap().port(),
                    kind: KnockKind::Tcp,
                },
                Knock {
                    port: udp.local_addr().unwrap().port(),
                    kind: KnockKind::Udp,
                },
            ],
            wake: None,
        };
        let port = ssh.local_addr().unwrap().port();
        let order = async {
            tcp.accept().await.unwrap();
            let first = Instant::now();
            udp.recv_from(&mut [0; 4]).await.unwrap();
            let second = Instant::now();
            ssh.accept().await.unwrap();
            (first, second, Instant::now())
        };
        let second = Duration::from_secs(1);
        let (s, (a, b, c)) = tokio::join!(dial("127.0.0.1", port, &arrival, second, || {}), order);
        s.unwrap();
        assert!(a <= b && b < c);
    }

    #[tokio::test]
    async fn waits_for_a_server_that_wakes_up() {
        let spare = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = spare.local_addr().unwrap().port();
        drop(spare);
        let told = std::sync::atomic::AtomicBool::new(false);
        let arrival = Arrival {
            knock: Vec::new(),
            wake: Some([2, 0, 0, 0, 0, 1]),
        };
        let up = async {
            while !told.load(std::sync::atomic::Ordering::Relaxed) {
                tokio::time::sleep(Duration::from_millis(50)).await;
            }
            let l = TcpListener::bind(("127.0.0.1", port)).await.unwrap();
            l.accept().await.unwrap();
        };
        let dialled = dial("127.0.0.1", port, &arrival, AWAKE, || {
            told.store(true, std::sync::atomic::Ordering::Relaxed);
        });
        let (s, ()) = tokio::join!(dialled, up);
        assert!(s.is_ok());
    }
}
