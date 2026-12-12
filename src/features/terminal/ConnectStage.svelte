<script lang="ts">
/** The page a terminal shows until it is connected: the way to the server, one big line, and what
 *  to do. It stays from the first try to the last answer, so the picture is never drawn anew. */
import type { Snippet } from "svelte";
import { cubicInOut } from "svelte/easing";
import { fade, type TransitionConfig } from "svelte/transition";
import { rise } from "$lib/motion";
import { motion, motionLevel } from "$lib/platform";
import ConnectPath from "./ConnectPath.svelte";
import ConnectRoute from "./ConnectRoute.svelte";
import type { Progress } from "./connect";
import type { TerminalSession } from "./terminal-session.svelte";

interface Props {
  session: TerminalSession;
  progress: Progress;
  /** Hopsh waits for an answer: nothing moves along the line. */
  asking?: boolean;
  /** Its tab is the one on screen. */
  shown?: boolean;
  children: Snippet;
}

let { session, progress, asking = false, shown = true, children }: Props = $props();

const alarm = $derived(session.state.kind === "verifying_host_key" && session.state.prompt.changed);
let picture = $state<HTMLElement>();
let was = 0;
// Words of another height move the picture: it glides there.
$effect.pre(() => {
  void session.state;
  was = picture?.offsetTop ?? 0;
});
$effect(() => {
  void session.state;
  const moved = picture && was ? was - picture.offsetTop : 0;
  if (Math.abs(moved) < 2 || motionLevel() !== "full") return;
  picture?.animate([{ translate: `0 ${moved}px` }, { translate: "0 0" }], {
    duration: 420,
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  });
});

/** Connected: the terminal opens out of the server. */
function leave(node: HTMLElement): TransitionConfig {
  if (progress.stage !== "ready" || motionLevel() !== "full")
    return fade(node, { duration: motion(180) });
  const page = node.getBoundingClientRect();
  const server = node.querySelector("[data-server]")?.getBoundingClientRect();
  const from = server?.width ? server : page;
  const x = from.left + from.width / 2 - page.left;
  const y = from.top + from.height / 2 - page.top;
  const far = Math.hypot(Math.max(x, page.width - x), Math.max(y, page.height - y));
  return {
    duration: 460,
    easing: cubicInOut,
    css: (_, u) =>
      `mask: radial-gradient(circle at ${x}px ${y}px, transparent ${u * far}px, black ${u * far + 1}px)`,
  };
}
</script>

<div
  class="stage"
  data-connecting
  data-still={shown ? undefined : ""}
  data-talk={asking || progress.failed ? "" : undefined}
  class:over={progress.stage === "ready"}
  in:fade={{ duration: motion(140) }}
  out:leave
>
  <div class="column" in:rise={{ y: 10 }}>
    <div class="picture" bind:this={picture}>
      <ConnectPath {progress} {asking} {alarm} local={session.target.kind === "local"} paused={!shown} />
    </div>
    {@render children()}
    <ConnectRoute {progress} names={session.hops} />
  </div>
</div>

<style>
  .stage {
    position: absolute;
    inset: 0;
    z-index: 10;
    display: grid;
    align-items: safe center;
    justify-items: center;
    padding: 24px 24px 5vh;
    overflow: hidden auto;
    background: var(--bg);
    container: stage / size;
  }
  /* The terminal below has the keyboard already; it gets the pointer too. */
  .over {
    pointer-events: none;
  }
  .column {
    --tile: 112px;
    display: flex;
    flex-direction: column;
    gap: 22px;
    align-items: center;
    width: min(480px, 100%);
  }
  .picture {
    width: 100%;
    margin-bottom: 6px;
  }
  .column :global(h2) {
    font-size: 28px;
    font-weight: 400;
    line-height: 1.25;
    text-align: center;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
  }
  :global(:root[data-motion="full"]) .column :global(h2) {
    animation: words 450ms var(--ease-out);
  }
  .column :global(.say) {
    max-width: 440px;
    margin-top: 6px;
    color: var(--text-muted);
    text-align: center;
    text-wrap: balance;
  }
  .column :global(.do) {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
  }
  @container stage (max-height: 620px) or (max-width: 460px) {
    .column {
      --tile: 84px;
      gap: 18px;
    }
  }
  /* A small pane: the words and the buttons matter more than the picture. */
  @container stage (max-height: 460px) or (max-width: 340px) {
    .column {
      --tile: 56px;
      gap: 14px;
    }
    .picture {
      margin-bottom: 0;
    }
    .column :global(h2) {
      font-size: 20px;
    }
  }
  @container stage (max-height: 430px) or ((max-height: 600px) and (max-width: 340px)) {
    [data-talk] .picture {
      display: none;
    }
  }
  @container stage (max-height: 350px) {
    .picture {
      display: none;
    }
  }
  @keyframes words {
    from {
      filter: blur(6px);
      opacity: 0;
      translate: 0 6px;
    }
  }
</style>
