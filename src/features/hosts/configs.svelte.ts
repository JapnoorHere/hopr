/** Hosts of `~/.ssh/config`, listed under your own and connected to without saving them. */
import { layout } from "$features/shell/layout.svelte";
import { sessions } from "$features/terminal/session.svelte";
import { type ConfigHost, commands, type Host, inTauri } from "$lib/ipc";
import { library } from "./library.svelte";

/** The ones you haven't saved in Hopsh, by name or by where they lead. */
export function unsaved(configs: ConfigHost[], hosts: Host[]): ConfigHost[] {
  const names = new Set(hosts.map((h) => h.label.toLowerCase()));
  const places = new Set(hosts.map((h) => `${h.username}@${h.hostname.toLowerCase()}:${h.port}`));
  return configs.filter(
    (c) =>
      !names.has(c.alias.toLowerCase()) &&
      !places.has(`${c.username}@${c.hostname.toLowerCase()}:${c.port}`),
  );
}

export function configMatches(c: ConfigHost, query: string): boolean {
  const text = `${c.alias} ${c.username}@${c.hostname}:${c.port}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((w) => text.includes(w));
}

/** Where it leads, when its name doesn't say so already. */
export const configAddress = (c: ConfigHost) =>
  `${c.username}@${c.hostname}${c.port === 22 ? "" : `:${c.port}`}${c.jump ? ` via ${c.jump}` : ""}`;

class Configs {
  #all = $state.raw<ConfigHost[]>([]);
  readonly list = $derived(layout.current.showConfigHosts ? unsaved(this.#all, library.hosts) : []);

  /** Read the file again; it can change at any time. */
  async refresh() {
    if (!inTauri || !layout.current.showConfigHosts) return;
    const res = await commands.sshConfigHosts();
    if (res.status === "ok") this.#all = res.data;
  }

  connect(c: ConfigHost) {
    sessions.open({ kind: "config", alias: c.alias });
  }

  /** Open the editor with what the file says. */
  save(c: ConfigHost) {
    library.newHost({
      label: c.alias,
      host: c.hostname,
      username: c.username,
      port: c.port,
      jump: c.jump ?? undefined,
      identity: c.identity ?? undefined,
      proxyCommand: c.proxyCommand ?? undefined,
    });
  }

  saveNamed(alias: string) {
    const c = this.#all.find((x) => x.alias === alias);
    if (c) this.save(c);
  }

  find(name: string): ConfigHost | undefined {
    const lower = name.toLowerCase();
    return this.#all.find((c) => c.alias.toLowerCase() === lower);
  }
}

export const configs = new Configs();
