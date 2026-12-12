/** Open what was asked for from outside: `hopsh ssh web-01`, a folder in Explorer. */
import { configs } from "$features/hosts/configs.svelte";
import { library } from "$features/hosts/library.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { parseTarget } from "$features/terminal/target";
import { commands } from "$lib/ipc";
import { toast } from "$lib/ui/toast.svelte";
import { localShells } from "./shells";

async function openFolder(path: string) {
  const [first] = await localShells();
  if (!first) {
    toast.error("No local shell found");
    return;
  }
  sessions.open({ kind: "local", shellId: first.id, label: first.name, cwd: path });
}

async function connect(target: string) {
  if (!library.loaded) await library.refresh();
  const name = target.toLowerCase();
  const host =
    library.hosts.find((h) => h.label.toLowerCase() === name) ??
    library.hosts.find((h) => h.hostname.toLowerCase() === name);
  if (host) {
    library.connect(host);
    return;
  }
  await configs.refresh();
  const config = configs.find(target);
  if (config) {
    configs.connect(config);
    return;
  }
  const quick = parseTarget(target);
  if (quick?.username) {
    sessions.open({
      kind: "quick",
      host: quick.host,
      port: quick.port ?? 22,
      username: quick.username,
    });
    return;
  }
  toast.error(`No server named “${target}”. Use its name in Hopsh, or user@address.`);
}

export async function openLaunches() {
  for (const ask of await commands.launchTake()) {
    shell.leavePage();
    if (ask.kind === "folder") await openFolder(ask.path);
    else await connect(ask.target);
  }
}
