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

<div class="ruler" class:end={duration > 0 && pos >= duration} style:--done="{share(pos)}%">
  <span class="ticks" aria-hidden="true"></span>
  <span class="ticks past" aria-hidden="true"></span>
  <input type="range" min="0" max={duration} step="any" value={pos} oninput={(e) => onseek(Number(e.currentTarget.value))} aria-label="Position" />
  {#each ticks as t (t.at + t.command)}
    <button type="button" tabindex="-1" class="tick" class:bad={!!t.exit} style:left="{share(t.at)}%" aria-label="Go to {t.command}" onclick={() => onseek(t.at)}>
      <span class="tip" class:end={share(t.at) > 60}>{t.command}</span>
    </button>
  {/each}
</div>

<style>
  .ruler {
    position: relative;
    flex: 1;
    min-width: 160px;
    height: 32px;
    margin-inline: 6px;
  }
  input {
    position: absolute;
    inset: 0 -10px;
    width: calc(100% + 20px);
    height: 100%;
    margin: 0;
  }
  /* A ruler: the marks that were passed are dark. */
  .ticks {
    position: absolute;
    inset: 12px 0;
    background: repeating-linear-gradient(90deg, var(--border-control) 0 1px, transparent 1px 9px);
    opacity: 0.45;
    pointer-events: none;
  }
  .past {
    background: repeating-linear-gradient(90deg, var(--text) 0 1px, transparent 1px 9px);
    opacity: 1;
    clip-path: inset(0 calc(100% - var(--done)) 0 0);
  }
  input::-webkit-slider-runnable-track {
    background: none;
  }
  /* A clear ring on its way, dark once it has arrived. */
  input::-webkit-slider-thumb {
    background: var(--surface-2);
    border: 1.5px solid var(--inverse);
    box-shadow: 0 0 0 3px var(--surface-2);
  }
  .end input::-webkit-slider-thumb {
    background: var(--inverse);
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
    background: var(--live);
    border-radius: 1px;
    transition: scale var(--dur-fast) var(--ease-out);
  }
  /* Taller too, so it never depends on colour alone. */
  .tick.bad::before {
    inset: 0 4.5px;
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
    font-size: 14px;
    color: var(--text);
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: none;
    background: var(--surface-3);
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
