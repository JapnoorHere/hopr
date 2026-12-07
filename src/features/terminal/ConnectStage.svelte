<script lang="ts">
/** The page a terminal shows until it is connected: the ring, one big line, and what to do. */
import type { Snippet } from "svelte";
import { fade } from "svelte/transition";
import { rise, sink } from "$lib/motion";
import { motion } from "$lib/platform";
import ConnectRing from "./ConnectRing.svelte";
import ConnectRoute from "./ConnectRoute.svelte";
import type { Progress } from "./connect";
import type { TerminalSession } from "./terminal-session.svelte";

interface Props {
  session: TerminalSession;
  progress: Progress;
  /** Hopr waits for an answer: the ring stands still. */
  asking?: boolean;
  /** Very fast connections shouldn't flash this page. */
  delay?: number;
  children: Snippet;
}

let { session, progress, asking = false, delay = 0, children }: Props = $props();
</script>

<div class="stage" data-connecting in:fade={{ duration: motion(delay ? 160 : 120), delay: motion(delay) }} out:fade={{ duration: motion(180) }}>
  <div class="column" in:rise={{ y: 10, delay }} out:sink={{ y: -6, duration: 160 }}>
    <div class="top"><ConnectRing {session} {progress} {asking} /></div>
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
    overflow-y: auto;
    background: var(--term-bg, var(--bg));
    container: stage / size;
  }
  .column {
    display: flex;
    flex-direction: column;
    gap: 22px;
    align-items: center;
    width: min(480px, 100%);
  }
  .column :global(h2) {
    font-size: 28px;
    font-weight: 400;
    line-height: 1.25;
    text-align: center;
    letter-spacing: -0.02em;
    overflow-wrap: anywhere;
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
  /* A small pane: the words and the buttons matter more than the picture. */
  @container stage (max-height: 430px) {
    .top {
      display: none;
    }
    .column {
      gap: 14px;
    }
    .column :global(h2) {
      font-size: 20px;
    }
  }
</style>
