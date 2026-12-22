/** Run on hosts (§9.13 mode B, R3): pick hosts, run one command on all, collect results. */
import { wrap } from "$features/vault/vault.svelte";
import { commands, events, type GroupRunEvent, inTauri } from "$lib/ipc";
import { isDone } from "./results";

class GroupRunStore {
  open = $state(false);
  selected = $state<string[]>([]);
  command = $state("");
  parallel = $state(8);
  stopOnFail = $state(false);
  runId = $state<string | null>(null);
  /** Results by host id. */
  rows = $state<Record<string, GroupRunEvent>>({});
  /** The hosts and the command of the results shown; what is ticked may have changed since. */
  ranOn = $state<string[]>([]);
  ran = $state("");
  error = $state<string | null>(null);
  starting = $state(false);
  cancelling = $state(false);
  #listening = false;
  /** Events that arrived before their run id came back from the backend. */
  #early: GroupRunEvent[] = [];

  get results(): GroupRunEvent[] {
    return this.ranOn.flatMap((id) => this.rows[id] ?? []);
  }

  get done(): number {
    return this.results.filter(isDone).length;
  }

  get running(): boolean {
    return this.starting || this.results.some((r) => !isDone(r));
  }

  async #listen() {
    if (this.#listening || !inTauri) return;
    this.#listening = true;
    await events.groupRunEvent.listen((e) => {
      if (e.payload.runId === this.runId) this.rows[e.payload.hostId] = e.payload;
      else if (this.runId === null) this.#early.push(e.payload);
    });
  }

  show(hostIds: string[] = []) {
    if (hostIds.length) this.selected = [...hostIds];
    this.open = true;
    void this.#listen();
  }

  /** Run on what is ticked, or on `hosts` (the ones that failed, say). */
  async run(hosts = this.selected, command = this.command): Promise<boolean> {
    if (this.running) return false;
    this.starting = true;
    this.cancelling = false;
    this.error = null;
    await this.#listen();
    this.rows = {};
    this.ranOn = [...hosts];
    this.ran = command;
    this.runId = null;
    this.#early = [];
    const r = wrap(await commands.groupRun(this.ranOn, command, this.parallel, this.stopOnFail));
    this.starting = false;
    if (!r.ok) {
      this.error = r.error.message;
      return false;
    }
    this.runId = r.data;
    // Replay what arrived early, in order, so each host ends at its latest state (a
    // host that fails at once sends queued, running and failed before this point).
    for (const e of this.#early.splice(0)) {
      if (e.runId === r.data) this.rows[e.hostId] = e;
    }
    return true;
  }

  async cancel() {
    if (!this.runId) return;
    this.cancelling = true;
    await commands.groupRunCancel(this.runId);
  }
}

export const grouprun = new GroupRunStore();
