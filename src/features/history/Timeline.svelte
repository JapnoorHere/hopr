<script lang="ts">
/** The player's position, with a mark for each command. Hover one to see it, click to go. */
export interface Tick {
  at: number;
  command: string;
  exit: number | null;
}

interface Props {
  pos: number;
  duration: number;
  ticks: Tick[];
  onseek: (t: number) => void;
}

let { pos, duration, ticks, onseek }: Props = $props();
const share = (t: number) => (duration > 0 ? (t / duration) * 100 : 0);
</script>

<div class="line" style:--done="{share(pos)}%">
  <input type="range" min="0" max={duration} step="any" value={pos} oninput={(e) => onseek(Number(e.currentTarget.value))} aria-label="Position" />
  {#each ticks as t (t.at + t.command)}
    <button type="button" tabindex="-1" class="tick" class:bad={!!t.exit} style:left="{share(t.at)}%" aria-label="Go to {t.command}" onclick={() => onseek(t.at)}>
      <span class="tip" class:end={share(t.at) > 60}>{t.command}</span>
    </button>
  {/each}
</div>

<style>
  .line {
    position: relative;
    flex: 1;
    min-width: 160px;
    height: 24px;
    margin-inline: 6px;
  }
  .line::before {
    position: absolute;
    inset: 10px 0;
    content: "";
    background: linear-gradient(to right, var(--accent) var(--done), var(--surface-3) 0);
    border-radius: 2px;
  }
  input {
    position: absolute;
    inset: 0 -7px;
    width: calc(100% + 14px);
    height: 100%;
    margin: 0;
    appearance: none;
    cursor: pointer;
    background: transparent;
  }
  input::-webkit-slider-thumb {
    position: relative;
    z-index: 2;
    width: 14px;
    height: 14px;
    appearance: none;
    background: var(--accent);
    border: 2px solid var(--surface-1);
    border-radius: 50%;
  }
  .tick {
    position: absolute;
    top: 3px;
    width: 12px;
    height: 18px;
    translate: -50% 0;
  }
  .tick::before {
    position: absolute;
    inset: 3px 5px;
    content: "";
    background: var(--success);
    border-radius: 1px;
    transition: scale var(--dur-fast) var(--ease-out);
  }
  .tick.bad::before {
    background: var(--danger);
  }
  .tick:hover::before {
    scale: 1.8 1.3;
  }
  .tip {
    position: absolute;
    bottom: 24px;
    left: 0;
    display: none;
    max-width: 320px;
    padding: 5px 9px;
    overflow: hidden;
    font-family: var(--font-mono);
    font-size: 12px;
    color: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: none;
    background: var(--surface-3);
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-sm);
    box-shadow: var(--shadow-pop);
  }
  .tip.end {
    right: 0;
    left: auto;
  }
  .tick:hover .tip {
    display: block;
  }
</style>
