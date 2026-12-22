<script lang="ts">
/** Where downloads go, what opens a remote file, and how hard transfers push. */
import { open as pick } from "@tauri-apps/plugin-dialog";
import { wrap } from "$features/vault/vault.svelte";
import { commands, inTauri, type TransferSettings } from "$lib/ipc";
import { toast } from "$lib/ui/toast.svelte";
import Choice from "./ui/Choice.svelte";
import Group from "./ui/Group.svelte";
import Row from "./ui/Row.svelte";

const LIMITS = [
  { value: 0, label: "No limit" },
  { value: 256, label: "256 KB/s" },
  { value: 1024, label: "1 MB/s" },
  { value: 5 * 1024, label: "5 MB/s" },
  { value: 10 * 1024, label: "10 MB/s" },
  { value: 50 * 1024, label: "50 MB/s" },
];
const AT_ONCE = [1, 2, 3, 4, 5, 6, 7, 8].map((value) => ({ value, label: String(value) }));

let s = $state<TransferSettings>({ concurrency: 3, limitKbps: 0, downloadDir: null, editor: null });
$effect(() => {
  if (inTauri) void commands.transfersSettings().then((v) => (s = v));
});

async function save(patch: Partial<TransferSettings>) {
  const next = { ...s, ...patch };
  const r = wrap(await commands.transfersSetSettings(next));
  if (r.ok) s = next;
  else toast.error(r.error.message);
}

async function chooseFolder() {
  const dir = await pick({ directory: true, title: "Folder for downloads" });
  if (typeof dir === "string") await save({ downloadDir: dir });
}

async function chooseEditor() {
  const file = await pick({
    title: "Program to edit remote files with",
    filters: navigator.userAgent.includes("Windows")
      ? [{ name: "Programs", extensions: ["exe", "cmd", "bat"] }]
      : [],
  });
  if (typeof file === "string") await save({ editor: file });
}

const nameOf = (path: string) => path.split(/[\\/]/).at(-1) ?? path;
</script>

<Group help="The same in every profile.">
  <Row label="Download folder" help={s.downloadDir ?? "Your Downloads folder"}>
    {#if s.downloadDir}<button type="button" class="btn-ghost" onclick={() => save({ downloadDir: null })}>Reset</button>{/if}
    <button type="button" class="btn-secondary" aria-label="Choose the download folder" onclick={chooseFolder}>Choose…</button>
  </Row>
  <Row label="Edit remote files with" help={s.editor ? nameOf(s.editor) : "The app each type of file opens in"}>
    {#if s.editor}<button type="button" class="btn-ghost" onclick={() => save({ editor: null })}>Reset</button>{/if}
    <button type="button" class="btn-secondary" aria-label="Choose the editor" onclick={chooseEditor}>Choose…</button>
  </Row>
</Group>
<Group title="Speed">
  <Choice label="Files at the same time" name="Transfers at the same time" value={s.concurrency} options={AT_ONCE} onchange={(concurrency) => save({ concurrency })} />
  <Choice label="Speed limit" help="For all transfers together, also the ones running now." value={s.limitKbps} options={LIMITS} onchange={(limitKbps) => save({ limitKbps })} />
</Group>
