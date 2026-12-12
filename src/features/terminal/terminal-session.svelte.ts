/**
 * One terminal session on the UI side: owns the binary output channel, buffers output until a
 * terminal is attached, acks rendered bytes (flow control), and mirrors the backend state
 * machine (including host-key and login prompts).
 */
import { Channel } from "@tauri-apps/api/core";
import { historyPrefs } from "$features/history/prefs.svelte";
import { isDark } from "$lib/design/themes";
import {
  type CommandRecord,
  type ConnectTarget,
  commands,
  type Environment,
  events,
  type HostKeyDecision,
  inTauri,
  type RawBytes,
  type SessionState,
} from "$lib/ipc";
import { sessionSpec } from "./colors";
import { type Transcoder, transcoder } from "./encoding";
import type { Fix } from "./fixes";
import { hostOptions } from "./hostoptions";
import { prefs } from "./prefs.svelte";
import { shellOptions } from "./shelloptions.svelte";
import { runStart } from "./startsteps";

/** What a tab connects to. Never holds secrets. */
export type TabTarget =
  | { kind: "host"; hostId: string; label: string; environment: Environment; trail: string[] }
  | { kind: "quick"; host: string; port: number; username: string }
  /** A host of `~/.ssh/config`, by its name there. */
  | { kind: "config"; alias: string }
  | { kind: "local"; shellId: string; label: string /** Folder to start in. */; cwd?: string };

/** Prefill for the quick-connect form. */
export interface QuickDraft {
  host?: string;
  port?: number;
  username?: string;
}

/** What a mounted terminal provides to its session. */
export interface TerminalSink {
  write(data: Uint8Array, done: () => void): void;
  /** Buffer as plain text, optionally only the last `maxLines` (copy output, dev E2E hook). */
  snapshot(maxLines?: number): string;
  clearBuffer(): void;
  /** Open the search bar, on some text or the last search. */
  find(query?: string): void;
  /** Copy the selection to the clipboard. */
  copy(): void;
  /** Paste the clipboard (through the multi-line guard). */
  paste(): void;
  selectAll(): void;
  cursor(): { col: number; cols: number; row: number; rows: number };
  /** Select with the keyboard. */
  mark(): void;
  /** Screen and scrollback as escape sequences, to replay in another window. */
  serialize(): string;
  /** The latest lines without any full-screen program, to show again after a restart. */
  keepable(): string;
  /** What is on the screen now, with its colours. */
  picture(): string;
  /** Scroll to the previous (-1) or next (1) prompt (shell integration). */
  jumpPrompt(dir: -1 | 1): void;
  /** Whether any prompt marks are known. */
  hasPrompts(): boolean;
  /** First buffer line shown (scroll position). */
  viewportY(): number;
  /** Scroll so buffer line `line` is at the top. */
  scrollToLine(line: number): void;
  /** A shell waits for a command. */
  waiting(): boolean;
  /** Put a command on the line in place of what is there, and run it. False: nothing waits. */
  place(command: string, run: boolean): boolean;
}

/** A finished command, and where it is in the pane. */
export interface BlockAt {
  command: string;
  /** Its prompt's buffer line. */
  line: number;
  output: () => string;
  /** From the top of the terminal, in pixels. */
  top: number;
}

/** The menu for one command block. */
export interface BlockMenu {
  command: string;
  output: string;
  x: number;
  y: number;
}

/** A command that finished in a terminal. */
export interface CommandDone {
  command: string;
  exit: number | null;
  cwd: string | null;
  durationMs: number;
}

function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
}

/** A live session handed over from another window (tear-off). */
export interface Adopted {
  id: string;
  state: SessionState;
  scrollback: string;
}

/** Acks are coalesced: one IPC per ~frame or per 512 KiB, not one per rendered batch. */
const ACK_FLUSH_MS = 16;
const ACK_FLUSH_BYTES = 512 * 1024;

/** How long a shell may take to answer the line Hopsh typed (see `hideUntilPrompt`). */
const HOLD_MS = 2500;
/** ESC ] 1 3 3 ; */
const PROMPT_MARK = [0x1b, 0x5d, 0x31, 0x33, 0x33, 0x3b];
const hasPromptMark = (b: Uint8Array) =>
  b.some((_, i) => PROMPT_MARK.every((v, k) => b[i + k] === v));

const byId = new Map<string, TerminalSession>();
const earlyStates = new Map<string, SessionState>();

export class TerminalSession {
  readonly key: string = crypto.randomUUID();
  readonly target: TabTarget;
  id = $state<string | null>(null);
  state = $state<SessionState>({ kind: "connecting", hop: 1, total: 1 });
  /** When the terminal bell last rang (a background tab wiggles). */
  bellAt = $state(0);

  // A quick-connect password is kept only until the session is ready, so Retry works.
  #password: string | null;
  #sink: TerminalSink | null = null;
  #pending: Uint8Array[] = [];
  #unackedBeforeId = 0;
  #ackPending = 0;
  #ackTimer: ReturnType<typeof setTimeout> | undefined;
  #resizeTimer: ReturnType<typeof setTimeout> | undefined;
  #started = false;
  /** The host's start folder and command were typed on this connection. */
  #startRan = false;
  /** Set when the other end doesn't speak UTF-8. */
  #codec: Transcoder | null = null;
  /** What the other end is taken to speak ("" for UTF-8). */
  encoding = $state("");
  /** Last grid size the terminal asked for. */
  #size = $state.raw<{ cols: number; rows: number } | null>(null);
  /** Last grid size the backend took ("cols x rows"). A size asked for while the session
   *  wasn't ready, or refused because its queue was full, is sent again until it lands:
   *  a lost resize leaves the program drawing for a smaller screen than the one shown. */
  #sentSize: string | null = null;
  #retryTimer: ReturnType<typeof setTimeout> | undefined;
  /** Output bytes received (diagnostics). */
  bytesIn = 0;
  /** Input typed before the session id is known (see `write`). */
  #earlyWrites: Uint8Array[] = [];
  /** The shell has said something. That can reach us just before the news that it is ready, and
   *  a question in it (where is the cursor?) needs its answer: Windows shells wait for it. */
  #talking = false;
  /** Set when this session was moved from another window instead of connected here. */
  #adopted: Adopted | null = null;
  /** Working directory reported by the shell (OSC 7). */
  cwd = $state<string | null>(null);
  /** Title set by the program in it (OSC 0/2), cleaned up for a tab. */
  title = $state<string | null>(null);
  /** The command running now, when the shell reports commands. */
  running = $state<string | null>(null);
  /** When it started. */
  runningSince = 0;
  /** A full-screen program (vim, htop) has the terminal. */
  fullScreen = $state(false);
  /** Turning shell integration on was tried or offered on this connection. */
  integrationTried = false;
  /** The shell sends shell-integration marks (OSC 133). */
  integrated = $state(false);
  /** A shell was opened inside this one (`sudo su`) and hasn't reported a prompt itself.
   *  `hook`: Hopsh knows how to have it do so. */
  nested = $state.raw<{ command: string; hook: boolean } | null>(null);
  /** Its prompt is root's. */
  root = $state(false);
  /** The finished command under the pointer. */
  block = $state.raw<BlockAt | null>(null);
  /** A Windows console is on the other side (see `conpty.ts`). */
  windowsConsole = false;
  /** Recording file name while recording. */
  recording = $state<string | null>(null);
  /** The last command that finished (status bar, E2E). */
  lastCommand = $state<CommandDone | null>(null);

  constructor(target: TabTarget, password: string | null = null, adopted: Adopted | null = null) {
    this.target = target;
    this.#password = password;
    this.#adopted = adopted;
    this.setEncoding(hostOptions(target)?.encoding ?? "");
    // A moved session logged in long ago.
    this.#startRan = adopted?.state.kind === "ready";
    if (adopted) {
      this.id = adopted.id;
      this.state = adopted.state;
    } else if (target.kind === "local") {
      this.state = { kind: "ready" };
      this.readyAt = Date.now();
    }
  }

  /** Read and type in another encoding from now on. */
  setEncoding(name: string) {
    this.#codec = transcoder(name);
    this.encoding = this.#codec ? name : "";
  }

  /** Columns and rows, for the status bar. */
  get size(): { cols: number; rows: number } | null {
    return this.#size;
  }

  get label(): string {
    const t = this.target;
    return t.kind === "quick" ? t.host : t.kind === "config" ? t.alias : t.label;
  }

  /** This target again, in the folder the shell is in now (a split, a duplicate). */
  get here(): TabTarget {
    const t = this.target;
    return t.kind === "local" && this.cwd ? { ...t, cwd: this.cwd } : t;
  }

  /** Hops after the origin, outermost first (the jump chain for saved hosts). */
  get hops(): string[] {
    return this.target.kind === "host" ? this.target.trail : [this.label];
  }

  /** Breadcrumb origin shown before the label. */
  get origin(): string {
    return this.target.kind === "local" ? "local" : "laptop";
  }

  get environment(): Environment {
    return this.target.kind === "host" ? this.target.environment : "none";
  }

  /** `user@host:port` for quick-connect tabs. */
  get address(): string | null {
    return this.target.kind === "quick"
      ? `${this.target.username}@${this.target.host}:${this.target.port}`
      : null;
  }

  takePassword(): string | null {
    const pw = this.#password;
    this.#password = null;
    return pw;
  }

  #connectTarget(): ConnectTarget {
    const t = this.target;
    switch (t.kind) {
      case "host":
        return { kind: "host", hostId: t.hostId };
      case "config":
        return { kind: "config", alias: t.alias };
      case "local":
        return {
          kind: "local",
          shellId: t.shellId,
          cwd: t.cwd ?? (shellOptions.of(t.shellId).cwd || null),
          integrate: prefs.current.shellIntegration,
          spaced: prefs.current.blocks === "full",
          light: !isDark(sessionSpec(t)),
        };
      case "quick":
        return {
          kind: "quick",
          host: t.host,
          port: t.port,
          username: t.username,
          password: this.#password,
        };
    }
  }

  /** Called by the terminal once it knows its grid size. */
  async start(cols: number, rows: number): Promise<void> {
    if (this.#started) return;
    this.#started = true;
    this.#size = { cols, rows };
    if (!inTauri) {
      this.setState({
        kind: "failed",
        error: {
          code: "internal",
          message: "Connections need the Hopsh desktop app",
          detail: null,
          retryable: false,
        },
      });
      return;
    }
    const channel = new Channel<ArrayBuffer>();
    channel.onmessage = (buf) => this.#onOutput(new Uint8Array(buf));
    const adopted = this.#adopted;
    if (adopted) {
      // Already connected: route its output here, then match this window's size.
      byId.set(adopted.id, this);
      const latest = earlyStates.get(adopted.id);
      earlyStates.delete(adopted.id);
      if (latest) this.setState(latest);
      if (this.state.kind === "closed" || this.state.kind === "failed") return;
      const res = await commands.sessionAttach(adopted.id, channel as unknown as Channel<RawBytes>);
      if (res.status === "error") {
        this.setState({ kind: "failed", error: res.error });
        return;
      }
      void this.#pushSize();
      this.recording = await commands.recordingStatus(adopted.id);
      return;
    }
    const res = await commands.sessionOpen(
      this.#connectTarget(),
      cols,
      rows,
      // Raw IPC bodies arrive as ArrayBuffer; specta can only describe them as number[].
      channel as unknown as Channel<RawBytes>,
    );
    if (res.status === "error") {
      this.setState({ kind: "failed", error: res.error });
      return;
    }
    this.id = res.data;
    byId.set(res.data, this);
    for (const data of this.#earlyWrites.splice(0)) {
      void commands.sessionWrite(res.data, Array.from(data));
    }
    // A new terminal (not a split or a restored one, which carry their folder) runs what its
    // shell is set to run.
    const local = this.target.kind === "local" && !this.target.cwd ? this.target.shellId : null;
    const command = local && shellOptions.of(local).command;
    if (command) this.write(new TextEncoder().encode(`${command}\r`));
    // Size changes made while the id was unknown were never sent: send the size now.
    const size = this.#size ?? { cols, rows };
    if (this.target.kind === "local") {
      // A fresh ConPTY may not paint its first frame (the prompt) until it is resized, so
      // nudge it by a row and back.
      void commands.sessionResize(res.data, size.cols, size.rows + 1);
      void commands.sessionResize(res.data, size.cols, size.rows);
      this.#sentSize = `${size.cols}x${size.rows}`;
    } else {
      // Opened at (cols, rows); a later size goes out once the session is ready.
      this.#sentSize = `${cols}x${rows}`;
      void this.#pushSize();
    }
    const early = earlyStates.get(res.data);
    if (early) {
      earlyStates.delete(res.data);
      this.setState(early);
    }
    if (this.#unackedBeforeId > 0) {
      void commands.sessionAck(res.data, this.#unackedBeforeId);
      this.#unackedBeforeId = 0;
    }
    // "Record every session" starts recording in the backend.
    this.recording = await commands.recordingStatus(res.data);
  }

  /** Start or stop recording this session. Returns an error message, or null. */
  async toggleRecording(): Promise<string | null> {
    if (!this.id) return "Not connected yet";
    if (this.recording) {
      const r = await commands.recordingStop(this.id);
      if (r.status === "error") return r.error.message;
      this.recording = null;
      return null;
    }
    const r = await commands.recordingStart(this.id, this.#sink?.picture() ?? "");
    if (r.status === "error") return r.error.message;
    this.recording = r.data;
    return null;
  }

  /** A command finished: save it to history, and notify if it ran long in the background. */
  commandFinished(done: CommandDone, exact: boolean) {
    this.lastCommand = done;
    if (!this.id || !inTauri) return;
    void commands
      .historyAdd({
        sessionId: this.id,
        command: done.command,
        cwd: done.cwd,
        exitCode: done.exit,
        exact,
        durationMs: exact ? Math.min(done.durationMs, 0xffffffff) : null,
      })
      .then((r) => {
        if (r.status === "ok" && r.data) onSaved(r.data);
      });
    const after = historyPrefs.current.notifyAfterSecs;
    const background = document.hidden || !document.hasFocus() || !inFront(this);
    if (exact && after > 0 && done.durationMs >= after * 1000 && background) {
      const status =
        done.exit === null
          ? "finished"
          : done.exit === 0
            ? "succeeded"
            : `failed (exit ${done.exit})`;
      void commands.notify(
        `${done.command.slice(0, 60)} ${status}`,
        `${this.label} · ran ${formatDuration(done.durationMs)}`,
      );
    }
  }

  /** A shell waits for a command. */
  get waiting(): boolean {
    return this.state.kind === "ready" && (this.#sink?.waiting() ?? false);
  }

  place(command: string, run: boolean): boolean {
    return this.waiting && (this.#sink?.place(command, run) ?? false);
  }

  jumpPrompt(dir: -1 | 1) {
    this.#sink?.jumpPrompt(dir);
  }

  get hasPrompts(): boolean {
    return this.#sink?.hasPrompts() ?? false;
  }

  get viewportY(): number {
    return this.#sink?.viewportY() ?? -1;
  }

  /** While scrolled back into a command's output, that command (pinned at the top). */
  sticky = $state<{ command: string; exit: number | null; line: number } | null>(null);
  /** The command that may help after the last one failed. */
  fix = $state<Fix | null>(null);

  /** Put the fix on the line; running it is left to the person. */
  useFix() {
    const fix = this.fix;
    this.fix = null;
    if (fix) this.write(new TextEncoder().encode(fix.command));
  }

  /** Reads the last finished command's output, when the shell reports commands. */
  lastOutput = $state.raw<(() => string) | null>(null);
  /** The open block menu, if any. */
  blockMenu = $state<BlockMenu | null>(null);

  scrollToLine(line: number) {
    this.#sink?.scrollToLine(line);
  }

  /** When the shell opened, and when it ended. */
  readyAt: number | null = null;
  endedAt: number | null = null;

  /** Reconnect now instead of after the pause. */
  retryNow() {
    if (this.id && this.state.kind === "reconnecting") void commands.sessionRetryNow(this.id);
  }

  /** Where the cursor is on its line, and how wide lines are. */
  get cursor(): ReturnType<TerminalSink["cursor"]> | null {
    return this.#sink?.cursor() ?? null;
  }

  /** The prompt is where a bar at the bottom of the terminal would cover it. */
  get promptIsLow(): boolean {
    const c = this.cursor;
    return !!c && c.row > c.rows - 6;
  }

  setState(state: SessionState) {
    this.state = state;
    if (["reconnecting", "closed", "failed"].includes(state.kind)) this.#talking = false;
    if (state.kind === "ready") this.readyAt ??= Date.now();
    if (state.kind === "closed") this.endedAt ??= Date.now();
    // A new shell after a drop hasn't reported anything yet.
    if (state.kind === "reconnecting") {
      this.integrated = false;
      this.integrationTried = false;
      this.nested = null;
      this.root = false;
      this.running = null;
      this.block = null;
      this.#startRan = false;
    }
    if (state.kind === "ready" && this.target.kind === "host" && !this.#startRan) {
      this.#startRan = true;
      runStart(this);
    }
    // Ready (connected, or back from a prompt): send a size that changed meanwhile. A
    // reconnect opens a new shell whose size isn't known here, so send it again then too.
    if (state.kind === "ready") queueMicrotask(() => void this.#pushSize());
    else if (state.kind === "reconnecting") this.#sentSize = null;
    if (state.kind === "ready") this.#password = null;
    if (state.kind === "closed" || state.kind === "failed") {
      if (this.id) byId.delete(this.id);
    }
  }

  attach(sink: TerminalSink) {
    this.#sink = sink;
    // Replayed scrollback is drawn first and never acknowledged (the backend sent it long ago).
    const replay = this.#carried ?? this.#adopted?.scrollback;
    this.#carried = null;
    if (this.#adopted) this.#adopted.scrollback = "";
    if (replay) sink.write(new TextEncoder().encode(replay), () => {});
    for (const chunk of this.#pending.splice(0)) this.#render(chunk);
  }

  /** The screen and scrollback, kept for the next terminal to attach. */
  #carried: string | null = null;

  /** About to be shown by another terminal (moved into another tab): keep the screen so
   *  the new terminal starts where this one was. */
  carryScreen() {
    this.#carried = this.#sink?.serialize() ?? null;
  }

  /** Text to keep for the next start. */
  keepable(): string {
    return this.#sink?.keepable() ?? "";
  }

  /** Start with the text this terminal had before a restart. */
  showKept(text: string) {
    this.#carried = `${text}\x1b[0m\r\n\x1b[2m── From your last session ──\x1b[0m\r\n`;
  }

  serialize(): string {
    return this.#sink?.serialize() ?? "";
  }

  /** Take this session's output back after a failed move to another window. */
  async reattach(): Promise<void> {
    if (!this.id) return;
    const channel = new Channel<ArrayBuffer>();
    channel.onmessage = (buf) => this.#onOutput(new Uint8Array(buf));
    await commands.sessionAttach(this.id, channel as unknown as Channel<RawBytes>);
  }

  /** Flush pending acks now (before the session moves to another window). */
  flushAcks() {
    this.#flushAcks();
  }

  detach() {
    this.#sink = null;
  }

  snapshot(maxLines?: number): string {
    return this.#sink?.snapshot(maxLines) ?? "";
  }

  clearBuffer() {
    this.#sink?.clearBuffer();
  }

  find(query?: string) {
    this.#sink?.find(query);
  }

  copy() {
    this.#sink?.copy();
  }

  paste() {
    this.#sink?.paste();
  }

  selectAll() {
    this.#sink?.selectAll();
  }

  markMode() {
    this.#sink?.mark();
  }

  /** Send input. `raw` bytes go as they are, whatever the host's encoding. */
  write(input: Uint8Array, raw = false) {
    if (this.state.kind !== "ready" && !this.#talking) return;
    const data = raw || !this.#codec ? input : this.#codec.input(input);
    if (this.id) {
      void commands.sessionWrite(this.id, Array.from(data));
    } else if (this.#earlyWrites.length < 64) {
      // A local shell is ready before its id comes back, and output can arrive first:
      // xterm's answer to ConPTY's opening cursor query must not be lost, or the shell
      // waits for it forever.
      this.#earlyWrites.push(data);
    }
  }

  resize(cols: number, rows: number) {
    this.#size = { cols, rows };
    clearTimeout(this.#resizeTimer);
    this.#resizeTimer = setTimeout(() => void this.#pushSize(), 50);
  }

  /** Send the terminal's current size if the backend doesn't have it yet. */
  async #pushSize(): Promise<void> {
    clearTimeout(this.#retryTimer);
    const id = this.id;
    const size = this.#size;
    if (!id || !size || this.state.kind !== "ready") return;
    const key = `${size.cols}x${size.rows}`;
    if (key === this.#sentSize) return;
    const res = await commands.sessionResize(id, size.cols, size.rows);
    if (res.status === "ok") {
      if (this.#size === size) this.#sentSize = key;
    } else if (byId.get(id) === this) {
      // Busy (queue full): try again shortly; the session may also have just closed.
      this.#retryTimer = setTimeout(() => void this.#pushSize(), 120);
    }
  }

  answerHostKey(decision: HostKeyDecision) {
    if (this.id) void commands.sessionHostKeyDecision(this.id, decision);
  }

  /** `null` cancels the login. */
  answerPrompt(responses: string[] | null, remember = false) {
    if (!this.id) return;
    void commands.sessionPromptResponse(this.id, responses ? { responses, remember } : null);
  }

  async close(): Promise<void> {
    clearTimeout(this.#resizeTimer);
    clearTimeout(this.#retryTimer);
    if (this.id) await commands.sessionClose(this.id);
  }

  /** Output held back while Hopsh types its own line into the shell. */
  #held: Uint8Array[] | null = null;

  /** Show nothing until the shell reports its next prompt, or gives no answer for a while: the
   *  line Hopsh types, and its echo, never flash by. */
  hideUntilPrompt() {
    if (this.#held) return;
    this.#held = [];
    setTimeout(() => this.#release(), HOLD_MS);
  }

  #release() {
    const held = this.#held;
    this.#held = null;
    for (const chunk of held ?? []) {
      if (this.#sink) this.#render(chunk);
      else this.#pending.push(chunk);
    }
  }

  #onOutput(chunk: Uint8Array) {
    this.bytesIn += chunk.byteLength;
    this.#talking = true;
    if (this.#held) {
      this.#held.push(chunk);
      if (hasPromptMark(chunk)) this.#release();
      return;
    }
    if (this.#sink) this.#render(chunk);
    else this.#pending.push(chunk);
  }

  #render(chunk: Uint8Array) {
    const sink = this.#sink;
    if (!sink) return;
    const shown = this.#codec ? this.#codec.output(chunk) : chunk;
    sink.write(shown, () => this.#queueAck(chunk.byteLength));
  }

  #queueAck(bytes: number) {
    this.#ackPending += bytes;
    if (this.#ackPending >= ACK_FLUSH_BYTES) this.#flushAcks();
    else this.#ackTimer ??= setTimeout(() => this.#flushAcks(), ACK_FLUSH_MS);
  }

  #flushAcks() {
    clearTimeout(this.#ackTimer);
    this.#ackTimer = undefined;
    const bytes = this.#ackPending;
    this.#ackPending = 0;
    if (bytes === 0) return;
    if (this.id) void commands.sessionAck(this.id, bytes);
    else this.#unackedBeforeId += bytes;
  }
}

/** A command went into the history. Set by the store, for the same reason as `inFront`. */
let onSaved: (r: CommandRecord) => void = () => {};
export function setOnSaved(run: (r: CommandRecord) => void) {
  onSaved = run;
}

/** Whether a session is the one in front. The store sets this, so neither module imports the other. */
let inFront: (s: TerminalSession) => boolean = () => false;
export function setInFront(check: (s: TerminalSession) => boolean) {
  inFront = check;
}

/** A session that went away (closed, torn off) stops receiving state events. */
export function forgetSession(id: string) {
  byId.delete(id);
}

/** Route backend state events to their sessions. Call once at startup. */
export async function initSessionEvents(): Promise<void> {
  if (!inTauri) return;
  await events.sessionStateEvent.listen((e) => {
    const { id, state } = e.payload;
    const session = byId.get(id);
    if (session) session.setState(state);
    else earlyStates.set(id, state); // event beat the sessionOpen reply
  });
}
