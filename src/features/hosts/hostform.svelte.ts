/** The host editor's fields: what is typed, what is wrong with it, and what gets saved. */
import type {
  AuthKind,
  Environment,
  Host,
  HostInput,
  HostOptions,
  Parity,
  Protocol,
  ProxyProtocol,
  SecretChange,
  SerialFlow,
} from "$lib/ipc";
import { type FieldErrors, parsePort } from "$lib/ui/form";
import type { SshLine } from "./sshline";

export type Field =
  | "hostname"
  | "port"
  | "username"
  | "label"
  | "key"
  | "proxyCommand"
  | "proxyHost"
  | "proxyPort"
  | "proxyUser"
  | "newGroup"
  | "serial"
  | "notes"
  | "keepAlive"
  | "startCommand"
  | "startFolder"
  | "agentPath"
  | "knock"
  | "wakeMac";

export type SectionId = "route" | "security" | "look" | "advanced";

/** Which closed section holds a field, so an error in it can open it. */
const SECTION_OF: Partial<Record<Field, SectionId>> = {
  proxyCommand: "route",
  proxyHost: "route",
  proxyPort: "route",
  proxyUser: "route",
  knock: "route",
  wakeMac: "route",
  agentPath: "security",
  newGroup: "look",
  notes: "look",
  keepAlive: "advanced",
  startCommand: "advanced",
  startFolder: "advanced",
};

/** The choice "New group…" in the group list. */
export const NEW_GROUP = "__new";

function secret(value: string, clear: boolean): SecretChange {
  if (value) return { action: "set", value };
  return clear ? { action: "clear" } : { action: "keep" };
}

export class HostForm {
  protocol = $state<Protocol>("ssh");
  hostname = $state("");
  port = $state("22");
  username = $state("");
  label = $state("");
  auth = $state<AuthKind>("password");
  keyId = $state("");
  password = $state("");
  clearPassword = $state(false);

  baud = $state("9600");
  dataBits = $state(8);
  parity = $state<Parity>("none");
  stopBits = $state(1);
  flow = $state<SerialFlow>("none");

  jumpHostId = $state("");
  proxyCommand = $state("");
  proxyProtocol = $state<ProxyProtocol | "">("");
  proxyHost = $state("");
  proxyPort = $state("1080");
  proxyUser = $state("");
  proxyPassword = $state("");
  clearProxyPassword = $state(false);

  knock = $state("");
  wakeMac = $state("");

  totp = $state("");
  clearTotp = $state(false);
  agentForwarding = $state(false);
  agentPath = $state("");

  groupId = $state("");
  newGroup = $state("");
  tags = $state("");
  environment = $state<Environment>("none");
  favorite = $state(false);
  theme = $state("");
  notes = $state("");

  startCommand = $state("");
  startFolder = $state("");
  /** Seconds as text; "" = the usual 15. */
  keepAlive = $state("");
  encoding = $state("");

  errors = $state<FieldErrors<Field>>({});
  /** The form as it was opened, to know what changed. */
  #before = "";

  constructor(host?: Host) {
    if (host) this.#load(host);
    this.settle();
  }

  #load(h: Host) {
    this.protocol = h.protocol;
    this.hostname = h.hostname;
    this.port = String(h.port);
    this.username = h.username;
    this.label = h.label;
    this.auth = h.auth;
    this.keyId = h.keyId ?? "";
    if (h.serial) {
      this.baud = String(h.serial.baud);
      this.dataBits = h.serial.dataBits;
      this.parity = h.serial.parity;
      this.stopBits = h.serial.stopBits;
      this.flow = h.serial.flow;
    }
    this.jumpHostId = h.jumpHostId ?? "";
    this.proxyCommand = h.proxyCommand ?? "";
    this.proxyProtocol = h.proxy?.protocol ?? "";
    this.proxyHost = h.proxy?.host ?? "";
    this.proxyPort = String(h.proxy?.port ?? 1080);
    this.proxyUser = h.proxy?.username ?? "";
    this.agentForwarding = h.agentForwarding;
    this.groupId = h.groupId ?? "";
    this.tags = h.tags.join(", ");
    this.environment = h.environment;
    this.favorite = h.favorite;
    this.notes = h.notes;
    const o = h.options;
    this.agentPath = o.agentPath ?? "";
    this.knock = o.knock ?? "";
    this.wakeMac = o.wakeMac ?? "";
    this.theme = o.theme ?? "";
    this.startCommand = o.startCommand ?? "";
    this.startFolder = o.startFolder ?? "";
    this.keepAlive =
      o.keepAliveSecs === null || o.keepAliveSecs === undefined ? "" : String(o.keepAliveSecs);
    this.encoding = o.encoding ?? "";
  }

  /** What is in the form now counts as unchanged. */
  settle() {
    this.#before = this.fingerprint;
  }

  get fingerprint(): string {
    return JSON.stringify([this.toInput(this.groupId || null), this.newGroup]);
  }

  get changed(): boolean {
    return this.fingerprint !== this.#before;
  }

  /** Switching protocol moves the port to its usual one, unless it was changed. */
  setProtocol(next: Protocol) {
    if (next === "telnet" && this.port === "22") this.port = "23";
    if (next === "ssh" && this.port === "23") this.port = "22";
    this.protocol = next;
    this.errors = {};
  }

  /**
   * Fill in from an ssh command or an address. Returns what couldn't be: a jump host or a key
   * Hopsh doesn't have.
   */
  fill(line: SshLine, hosts: Host[], keys: { id: string; label: string }[]): string[] {
    const missing: string[] = [];
    this.setProtocol("ssh");
    this.hostname = line.host;
    if (line.label) this.label = line.label;
    if (line.port) this.port = String(line.port);
    if (line.username) this.username = line.username;
    if (line.proxyCommand) this.proxyCommand = line.proxyCommand;
    if (line.forwardAgent !== undefined) this.agentForwarding = line.forwardAgent;
    if (line.command) this.startCommand = line.command;
    if (line.jump) {
      const name = line.jump.toLowerCase();
      const bare = name.replace(/^.*@/, "").replace(/:\d+$/, "");
      const jump =
        hosts.find((h) => h.label.toLowerCase() === name) ??
        hosts.find((h) => h.label.toLowerCase() === bare || h.hostname.toLowerCase() === bare);
      if (jump) this.jumpHostId = jump.id;
      else
        missing.push(
          `Jump server ${line.jump} isn't saved yet. Add it as a server, then choose it under Route.`,
        );
    }
    if (line.identity) {
      const file = line.identity.split(/[\\/]/).at(-1) ?? line.identity;
      const key = keys.find((k) => k.label.toLowerCase() === file.toLowerCase());
      this.auth = "key";
      if (key) this.keyId = key.id;
      else missing.push(`Import the key ${line.identity} below.`);
    }
    this.errors = {};
    return missing;
  }

  validate(hasKeys: boolean): FieldErrors<Field> {
    const e: FieldErrors<Field> = {};
    const host = this.hostname.trim();
    const ssh = this.protocol === "ssh";
    if (this.protocol === "serial") {
      if (!host) e.hostname = "Enter the serial port, e.g. COM3 or /dev/ttyUSB0";
    } else {
      if (!host) e.hostname = "Enter the address: a name or an IP";
      else if (/\s/.test(host)) e.hostname = "An address can't contain spaces";
      if (parsePort(this.port) === null) e.port = "The port must be between 1 and 65535";
      if (ssh && !this.username.trim()) e.username = "Enter the user to log in as";
    }
    if (this.username.length > 64) e.username = "User names are at most 64 characters";
    if (this.groupId === NEW_GROUP && !this.newGroup.trim()) e.newGroup = "Name the new group";
    if (!ssh) return e;
    if (this.auth === "key" && !this.keyId)
      e.key = hasKeys
        ? "Choose the key to log in with"
        : "Add a key first: make a new one, or import the one you use now";
    const command = this.proxyCommand.trim();
    if (command && (this.proxyProtocol || this.jumpHostId))
      e.proxyCommand = "Use either a ProxyCommand or a jump server and proxy, not both";
    else if (command.length > 1000) e.proxyCommand = "Keep it under 1000 characters";
    if (this.direct) {
      const knocks = this.knock.split(/[\s,;]+/).filter(Boolean);
      const wrong = knocks.find((k) => {
        const [port = "", kind = "tcp", ...rest] = k.toLowerCase().split(/[/:]/);
        return rest.length > 0 || !["tcp", "udp"].includes(kind) || parsePort(port) === null;
      });
      if (wrong) e.knock = `“${wrong}” isn't a port. Write them like 7000, 8000, 9000/udp`;
      else if (knocks.length > 16) e.knock = "At most 16 ports";
      const mac = this.wakeMac.replace(/[\s:.-]/g, "");
      if (mac && !/^[0-9a-f]{12}$/i.test(mac)) e.wakeMac = "It looks like 00:11:22:33:44:55";
    }
    if (this.proxyProtocol) {
      if (!this.proxyHost.trim()) e.proxyHost = "Enter the proxy's name or IP address";
      if (parsePort(this.proxyPort) === null)
        e.proxyPort = "The proxy port must be between 1 and 65535";
    }
    return e;
  }

  /** Leaving a field: say what is wrong with what was typed. An empty one can wait for Save. */
  leave(field: Field, hasKeys: boolean) {
    const typed = {
      hostname: this.hostname,
      username: this.username,
      port: this.port,
      proxyHost: this.proxyHost,
      proxyPort: this.proxyPort,
      proxyCommand: this.proxyCommand,
      knock: this.knock,
      wakeMac: this.wakeMac,
    } as Partial<Record<Field, string>>;
    if (typed[field]?.trim()) this.errors[field] = this.validate(hasKeys)[field];
  }

  /** Clears a field's error as soon as it is edited. */
  fix = (field: Field) => () => {
    if (this.errors[field]) this.errors[field] = undefined;
  };

  /** Sections holding an error. */
  get broken(): Set<SectionId> {
    const out = new Set<SectionId>();
    for (const [f, message] of Object.entries(this.errors)) {
      const s = SECTION_OF[f as Field];
      if (message && s) out.add(s);
    }
    return out;
  }

  /** Dialled from this computer, not through another one. */
  get direct(): boolean {
    const around = this.jumpHostId || this.proxyProtocol || this.proxyCommand.trim();
    return this.protocol === "ssh" && !around;
  }

  get #options(): HostOptions {
    const ssh = this.protocol === "ssh";
    return {
      theme: this.theme || null,
      startCommand: this.startCommand.trim() || null,
      startFolder: this.startFolder.trim() || null,
      keepAliveSecs: ssh && this.keepAlive !== "" ? Number(this.keepAlive) : null,
      encoding: this.encoding || null,
      agentPath: (ssh && this.agentPath.trim()) || null,
      knock: (this.direct && this.knock.trim()) || null,
      wakeMac: (this.direct && this.wakeMac.trim()) || null,
    };
  }

  toInput(groupId: string | null): HostInput {
    const ssh = this.protocol === "ssh";
    const serial = this.protocol === "serial";
    return {
      label: this.label,
      protocol: this.protocol,
      hostname: this.hostname,
      port: serial ? 22 : (parsePort(this.port) ?? 22),
      serial: serial
        ? {
            baud: Number(this.baud),
            dataBits: this.dataBits,
            parity: this.parity,
            stopBits: this.stopBits,
            flow: this.flow,
          }
        : null,
      proxyCommand: ssh && this.proxyCommand.trim() ? this.proxyCommand : null,
      username: this.username,
      groupId,
      tags: this.tags.split(",").map((t) => t.trim()),
      auth: this.auth,
      keyId: this.auth === "key" ? this.keyId || null : null,
      jumpHostId: ssh ? this.jumpHostId || null : null,
      agentForwarding: this.agentForwarding,
      proxy:
        ssh && this.proxyProtocol
          ? {
              protocol: this.proxyProtocol,
              host: this.proxyHost,
              port: parsePort(this.proxyPort) ?? 1080,
              username: this.proxyUser || null,
            }
          : null,
      proxyPassword: secret(this.proxyPassword, this.clearProxyPassword),
      favorite: this.favorite,
      environment: this.environment,
      notes: this.notes,
      options: this.#options,
      password: secret(this.password, this.clearPassword),
      totpSeed: secret(this.totp.replace(/\s+/g, ""), this.clearTotp),
    };
  }

  /** Forget what was typed into secret fields. */
  wipe() {
    this.password = "";
    this.totp = "";
    this.proxyPassword = "";
  }
}

/** Puts an error from the backend next to the field it is about, when it names one. */
export function fieldOf(message: string): Field | null {
  const m = message.toLowerCase();
  if (m.includes("proxycommand")) return "proxyCommand";
  if (m.includes("proxy port")) return "proxyPort";
  if (m.includes("proxy username")) return "proxyUser";
  if (m.includes("proxy")) return "proxyHost";
  if (m.includes("start command")) return "startCommand";
  if (m.includes("start folder")) return "startFolder";
  if (m.includes("keep-alive")) return "keepAlive";
  if (m.includes("agent path")) return "agentPath";
  if (m.includes("knocking")) return "knock";
  if (m.includes("wake address")) return "wakeMac";
  if (m.includes("serial port") || m.includes("hostname")) return "hostname";
  if (m.includes("baud") || m.includes("data bits") || m.includes("stop bits")) return "serial";
  if (m.includes("username")) return "username";
  if (m.includes("port")) return "port";
  if (m.includes("label")) return "label";
  if (m.includes("key")) return "key";
  if (m.includes("notes")) return "notes";
  if (m.includes("group")) return "newGroup";
  return null;
}
