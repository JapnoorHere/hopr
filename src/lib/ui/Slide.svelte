<script lang="ts">
/**
 * Slide to confirm: the fill follows the knob, and at the end the arrow becomes a tick. For
 * questions that deserve a moment. Enter or Space does the same; a plain click only shows how.
 */
import { ArrowRight, Check } from "$lib/icons";
import { motion } from "$lib/platform";

interface Props {
  label: string;
  danger?: boolean;
  onconfirm: () => void;
}
let { label, danger = false, onconfirm }: Props = $props();

const KNOB = 40;
/** Far enough to mean it. */
const ENOUGH = 0.9;
let bar = $state<HTMLButtonElement>();
let part = $state(0);
let held = $state<{ id: number; x: number } | null>(null);
let moved = false;
let done = $state(false);

function finish() {
  if (done) return;
  done = true;
  held = null;
  part = 1;
  setTimeout(onconfirm, motion(320));
}
function down(e: PointerEvent) {
  if (done || e.button) return;
  held = { id: e.pointerId, x: e.clientX };
  moved = false;
  bar?.setPointerCapture(e.pointerId);
}
function move(e: PointerEvent) {
  if (held?.id !== e.pointerId || !bar) return;
  const way = bar.clientWidth - KNOB - 8;
  part = Math.min(1, Math.max(0, (e.clientX - held.x) / way));
  moved ||= part > 0.02;
  if (part === 1) finish();
}
function up() {
  if (!held) return;
  held = null;
  if (part >= ENOUGH) finish();
  else part = 0;
}
function click(e: MouseEvent) {
  // The keyboard and screen readers give a click without a pointer.
  if (e.detail === 0) finish();
  else if (!moved && !done) {
    part = 0.12;
    setTimeout(() => {
      if (!held && !done) part = 0;
    }, 260);
  }
}
</script>

<button
  bind:this={bar}
  type="button"
  class="slide"
  class:danger
  class:held
  class:done
  aria-label={label}
  title="Slide to confirm, or press Enter"
  style:--part={part}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onclick={click}
>
  <span class="fill mesh"></span>
  <span class="words">{label}</span>
  <span class="knob">{#if done}<Check size={18} />{:else}<ArrowRight size={18} />{/if}</span>
</button>

<style>
  .slide {
    --x: calc(var(--part) * (100cqw - 48px));

    position: relative;
    flex: 1 1 260px;
    min-width: 220px;
    height: 48px;
    overflow: hidden;
    touch-action: none;
    background: var(--surface-4);
    border-radius: var(--round);
    container-type: inline-size;
  }
  .fill {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    opacity: min(1, var(--part) * 25);
    transform: translateX(calc(var(--x) + 48px - 100cqw));
    transition:
      opacity var(--dur-fast) var(--ease-out),
      transform var(--dur-slow) var(--ease-out);
  }
  .danger .fill {
    background: var(--danger);
  }
  .words {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 0 52px;
    overflow: hidden;
    font-size: 15px;
    color: var(--text);
    white-space: nowrap;
    opacity: calc(1 - var(--part) * 1.6);
    transition: opacity var(--dur) var(--ease-out);
  }
  .knob {
    position: absolute;
    top: 4px;
    left: 4px;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    color: var(--inverse-fg);
    background: var(--inverse);
    border-radius: 50%;
    transform: translateX(var(--x));
    transition: transform var(--dur-slow) var(--ease-out);
  }
  .held :is(.fill, .knob, .words) {
    transition: none;
  }
  .slide:hover:not(.held, .done) {
    --x: calc(var(--part) * (100cqw - 48px) + 3px);
  }
</style>
