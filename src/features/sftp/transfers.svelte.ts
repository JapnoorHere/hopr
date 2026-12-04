/** The transfer queue: mirrors the backend's jobs from progress events. */
import { commands, events, inTauri, type Transfer } from "$lib/ipc";

const ACTIVE = new Set(["queued", "running", "paused"]);
/** Finished ones kept in the list; the backend keeps as many. */
const KEEP = 50;
/** How long a finished transfer stays in the strip. */
const LINGER = 5000;

class TransfersStore {
  list = $state<Transfer[]>([]);
  open = $state(false);
  /** Goes up each time a file arrives, so folders on screen can be read again. */
  arrived = $state(0);
  /** Finished a moment ago. */
  fresh = $state(0);
  #started = false;
  #freshTimer: ReturnType<typeof setTimeout> | undefined;

  async init() {
    if (this.#started || !inTauri) return;
    this.#started = true;
    this.list = await commands.transfersList();
    await events.transfer.listen((e) => this.#upsert(e.payload));
  }

  #upsert(t: Transfer) {
    const i = this.list.findIndex((x) => x.id === t.id);
    const before = this.list[i]?.status;
    if (i === -1) {
      const old = this.list.filter((x) => !ACTIVE.has(x.status) && x.status !== "failed");
      const drop = new Set(old.slice(0, Math.max(0, old.length - KEEP)).map((x) => x.id));
      this.list = [...this.list.filter((x) => !drop.has(x.id)), t];
    } else this.list[i] = t;
    if (t.status === "done" && before !== "done") {
      this.arrived++;
      this.fresh++;
      clearTimeout(this.#freshTimer);
      this.#freshTimer = setTimeout(() => (this.fresh = 0), LINGER);
    }
  }

  get active(): Transfer[] {
    return this.list.filter((t) => ACTIVE.has(t.status));
  }

  get failed(): Transfer[] {
    return this.list.filter((t) => t.status === "failed");
  }

  /** There is something to say: moving, failed, just arrived, or the list is open. */
  get shown(): boolean {
    return (
      this.open ||
      this.fresh > 0 ||
      this.list.some((t) => ACTIVE.has(t.status) || t.status === "failed")
    );
  }

  /** Across unfinished transfers: count, overall percent, combined speed, bytes to go. */
  get summary() {
    const a = this.active;
    const total = a.reduce((n, t) => n + t.size, 0);
    const done = a.reduce((n, t) => n + t.done, 0);
    return {
      count: a.length,
      percent: total > 0 ? Math.round((done / total) * 100) : 0,
      speed: a.reduce((n, t) => n + (t.status === "running" ? t.speed : 0), 0),
      left: total - done,
      failed: this.failed.length,
      paused: a.length > 0 && a.every((t) => t.status === "paused"),
    };
  }

  pause(t: Transfer) {
    return commands.transferPause(t.id);
  }

  resume(t: Transfer) {
    return commands.transferResume(t.id);
  }

  cancel(t: Transfer) {
    return commands.transferCancel(t.id);
  }

  pauseAll() {
    return Promise.all(this.active.filter((t) => t.status !== "paused").map((t) => this.pause(t)));
  }

  resumeAll() {
    return Promise.all(this.active.filter((t) => t.status === "paused").map((t) => this.resume(t)));
  }

  cancelAll() {
    return Promise.all(this.active.map((t) => this.cancel(t)));
  }

  retryFailed() {
    return Promise.all(this.failed.map((t) => this.resume(t)));
  }

  async clear() {
    await commands.transfersClear();
    this.list = this.list.filter((t) => ACTIVE.has(t.status));
  }
}

export const transfers = new TransfersStore();
