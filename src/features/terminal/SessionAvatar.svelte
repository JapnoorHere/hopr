<script lang="ts">
/** The picture of what a terminal is on: the server in its group's colour or its own, or this computer. */
import { library } from "$features/hosts/library.svelte";
import { TerminalWindow } from "$lib/icons";
import Avatar from "$lib/ui/Avatar.svelte";
import StateMark from "./StateMark.svelte";
import { describeState } from "./state";
import type { TerminalSession } from "./terminal-session.svelte";

let { session: s, size = 28 }: { session: TerminalSession; size?: number } = $props();

const host = $derived(s.target.kind === "host" ? library.host(s.target.hostId) : undefined);
const info = $derived(describeState(s.state));
</script>

{#snippet here()}<TerminalWindow size={Math.round(size * 0.6)} />{/snippet}
{#snippet mark()}<StateMark tone={info.tone} label={info.label} />{/snippet}

<Avatar
  name={host?.label ?? s.label}
  seed={s.target.kind === "local" ? null : (host?.groupId ?? host?.id ?? s.label)}
  {size}
  icon={s.target.kind === "local" ? here : undefined}
  {mark}
/>
