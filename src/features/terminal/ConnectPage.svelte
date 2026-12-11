<script lang="ts">
/** What the page before a terminal says: how far it is, a question, or what went wrong. */
import AuthPromptCard from "./AuthPromptCard.svelte";
import ConnectCard from "./ConnectCard.svelte";
import ConnectFailed from "./ConnectFailed.svelte";
import ConnectStage from "./ConnectStage.svelte";
import type { Progress } from "./connect";
import HostKeyCard from "./HostKeyCard.svelte";
import { sessions } from "./session.svelte";
import { asks } from "./state";
import type { TerminalSession } from "./terminal-session.svelte";

interface Props {
  session: TerminalSession;
  progress: Progress;
  shown: boolean;
  onedit: () => void;
  oncopy: (text: string) => void;
}

let { session, progress, shown, onedit, oncopy }: Props = $props();

const phase = $derived(session.state);
const front = $derived(sessions.active === session);
</script>

<ConnectStage {session} {progress} asking={asks(phase)} {shown}>
  {#if phase.kind === "verifying_host_key"}
    <HostKeyCard {front} prompt={phase.prompt} production={session.environment === "prod"} onanswer={(d) => session.answerHostKey(d)} />
  {:else if phase.kind === "prompting"}
    {#key phase.prompt}
      <AuthPromptCard {front} prompt={phase.prompt} onanswer={(r, remember) => session.answerPrompt(r, remember)} />
    {/key}
  {:else if phase.kind === "failed"}
    <ConnectFailed
      error={phase.error}
      where={session.address ?? session.label}
      local={session.target.kind === "local"}
      onclose={() => sessions.close(session)}
      {onedit}
      onretry={() => sessions.retry(session)}
      {oncopy}
    />
  {:else}
    <ConnectCard {progress} names={session.hops} label={session.label} address={session.address} oncancel={() => sessions.close(session)} />
  {/if}
</ConnectStage>
