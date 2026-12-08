<script lang="ts" module>
/** The section last read, for the next time Settings opens. */
let last: SectionId = "general";
</script>

<script lang="ts">
/**
 * Settings: a full page. The sections are on the left and one of them is open; searching
 * shows every setting that matches, from all of them. A change applies at once.
 */
import { takeFocus } from "$lib/focus";
import { MagnifyingGlass, X } from "$lib/icons";
import { type Component, onDestroy, tick } from "svelte";
import ProfilesSettings from "$features/profiles/ProfilesSettings.svelte";
import { shell } from "$features/shell/shell.state.svelte";
import SecuritySettings from "$features/vault/SecuritySettings.svelte";
import { appearance } from "$lib/design/appearance.svelte";
import { PageFinder } from "$lib/find-in-page";
import { t } from "$lib/i18n/i18n.svelte";
import { appear } from "$lib/motion";
import IconButton from "$lib/ui/IconButton.svelte";
import AboutSettings from "./AboutSettings.svelte";
import AppearanceSettings from "./AppearanceSettings.svelte";
import BackupSettings from "./BackupSettings.svelte";
import GeneralSettings from "./GeneralSettings.svelte";
import HistorySettings from "./HistorySettings.svelte";
import KeyboardSettings from "./KeyboardSettings.svelte";
import { isSection, SECTIONS, type SectionId } from "./sections";
import SyncSettings from "./SyncSettings.svelte";
import TerminalSettings from "./TerminalSettings.svelte";
import TransfersSettings from "./TransfersSettings.svelte";
import { updates } from "./updates.svelte";
import WorkspacesSettings from "./WorkspacesSettings.svelte";

const VIEWS: Record<SectionId, Component> = {
  general: GeneralSettings,
  appearance: AppearanceSettings,
  terminal: TerminalSettings,
  keyboard: KeyboardSettings,
  workspaces: WorkspacesSettings,
  transfers: TransfersSettings,
  history: HistorySettings,
  profiles: ProfilesSettings,
  sync: SyncSettings,
  security: SecuritySettings,
  backups: BackupSettings,
  about: AboutSettings,
};

let query = $state("");
let current = $state<SectionId>(last);
let content = $state<HTMLDivElement>();
let box = $state<HTMLInputElement>();
/** Sections with something that matches the search. */
let matching = $state<SectionId[]>([]);
let found = $state({ at: -1, count: 0 });

const q = $derived(query.trim().toLowerCase());
const shown = $derived(q ? SECTIONS : SECTIONS.filter((s) => s.id === current));

// Opened for one section (Manage profiles…): go straight there.
$effect(() => {
  const want = shell.settingsSection;
  if (!want) return;
  shell.settingsSection = null;
  if (isSection(want)) go(want);
});

function go(id: SectionId) {
  query = "";
  current = id;
  last = id;
  content?.scrollTo({ top: 0 });
}

const finder = new PageFinder("settings");

// A section whose name or keywords match shows whole; of the others only the rows that match.
$effect(() => {
  const find = q;
  void tick().then(() => {
    const next: SectionId[] = [];
    for (const s of SECTIONS) {
      const el = content?.querySelector<HTMLElement>(`[data-section="${s.id}"]`);
      if (!el) continue;
      const whole = !find || `${s.label} ${s.keywords}`.toLowerCase().includes(find);
      let any = whole;
      for (const g of el.querySelectorAll<HTMLElement>("[data-group]")) {
        const all = whole || (g.getAttribute("aria-label") ?? "").toLowerCase().includes(find);
        const rows = [...g.querySelectorAll<HTMLElement>("[data-row]")];
        let hit = all || (!rows.length && (g.textContent ?? "").toLowerCase().includes(find));
        for (const row of rows) {
          row.hidden = !all && !(row.textContent ?? "").toLowerCase().includes(find);
          hit ||= !row.hidden;
        }
        g.hidden = !hit;
        any ||= hit;
      }
      el.hidden = !any;
      if (any) next.push(s.id);
    }
    matching = next;
    finder.find(content, find, "[hidden], select, option");
    found = { at: finder.at, count: finder.count };
  });
});

function step(by: number) {
  const at = finder.step(by)?.startContainer.parentElement;
  found = { at: finder.at, count: finder.count };
  at?.scrollIntoView({ block: "center" });
}

function onSearchKey(e: KeyboardEvent) {
  if (e.key === "Enter") {
    e.preventDefault();
    step(e.shiftKey ? -1 : 1);
  }
}

function onkeydown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
    e.preventDefault();
    box?.focus();
  } else if (e.key === "Escape" && query) {
    // The first Esc clears the search, the next one leaves.
    e.preventDefault();
    e.stopPropagation();
    query = "";
  }
}

/** Up and Down walk through the sections, like any list of tabs. */
function onNavKey(e: KeyboardEvent) {
  const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
  if (!by) return;
  e.preventDefault();
  const at = SECTIONS.findIndex((s) => s.id === current);
  const next = SECTIONS[(at + by + SECTIONS.length) % SECTIONS.length];
  if (!next) return;
  go(next.id);
  (e.currentTarget as HTMLElement).querySelector<HTMLElement>(`[data-id="${next.id}"]`)?.focus();
}

onDestroy(() => {
  finder.clear();
  // Settings may have been previewing Hopr's theme: show the profile's again.
  appearance.resetEditing();
});
</script>

<!-- svelte-ignore a11y_no_noninteractive_element_interactions (Ctrl+F and Esc for the search box inside) -->
<section class="settings" aria-label={t("settings.title")} {onkeydown} in:appear={{ duration: 160 }}>
  <div class="halves">
  <nav aria-label="Settings sections">
    <h1>{t("settings.title")}</h1>
    <label class="search">
      <MagnifyingGlass size={18} />
      <input class="input" type="search" {@attach takeFocus} bind:this={box} bind:value={query} placeholder="Search settings" aria-label="Search settings" spellcheck="false" onkeydown={onSearchKey} />
    </label>
    <select class="input small" value={current} aria-label="Section" onchange={(e) => isSection(e.currentTarget.value) && go(e.currentTarget.value)}>
      {#each SECTIONS as s (s.id)}<option value={s.id}>{s.label}</option>{/each}
    </select>
    <!-- svelte-ignore a11y_no_static_element_interactions (arrow keys between its buttons) -->
    <div class="list" onkeydown={onNavKey}>
      {#each SECTIONS as s (s.id)}
        {@const Icon = s.icon}
        {@const on = !q && current === s.id}
        <button type="button" data-id={s.id} class:on class:dim={q && !matching.includes(s.id)} aria-current={on ? "page" : undefined} onclick={() => go(s.id)}>
          <Icon size={20} />
          <span class="truncate">{s.label}</span>
          {#if s.id === "about" && updates.available}<i title="An update is ready"></i>{/if}
        </button>
      {/each}
    </div>
  </nav>

  <div class="main">
    <div class="close">
      <IconButton label="Close settings" shortcut="Esc" tip="bottom-end" onclick={() => shell.close()}><X size={18} /></IconButton>
    </div>
    <div class="content" bind:this={content}>
      <div class="measure">
        {#if q && matching.length}
          <p class="count" role="status">{found.count ? `${found.at >= 0 ? `${found.at + 1} of ` : ""}${found.count} found` : "Found by topic"}, Enter for the next</p>
        {/if}
        {#each shown as s (s.id)}
          {@const View = VIEWS[s.id]}
          <article data-section={s.id} class:many={!!q}>
            <h2>{s.label}</h2>
            {#if !q}<p class="about">{s.about}</p>{/if}
            <View />
          </article>
        {/each}
        {#if q && !matching.length}<p class="none">No setting matches “{query.trim()}”.</p>{/if}
      </div>
    </div>
  </div>
  </div>
</section>

<style>
  .settings {
    position: absolute;
    inset: 0;
    z-index: 26;
    background: var(--bg);
    container: settings-page / inline-size;
  }
  .halves {
    display: grid;
    grid-template-columns: 256px minmax(0, 1fr);
    height: 100%;
  }
  nav {
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-height: 0;
    padding: 15px 12px 12px 20px;
    overflow-y: auto;
  }
  h1 {
    padding: 0 8px;
    font-size: 20px;
    color: var(--text);
  }
  .search {
    position: relative;
    color: var(--text-muted);
  }
  .search :global(svg) {
    position: absolute;
    top: 50%;
    left: 14px;
    translate: 0 -50%;
  }
  .search input {
    padding-left: 40px;
    border-radius: 999px;
  }
  .small {
    display: none;
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .list button {
    position: relative;
    display: flex;
    flex-shrink: 0;
    gap: 14px;
    align-items: center;
    height: 40px;
    padding: 0 14px;
    font-size: 14px;
    color: var(--text-muted);
    text-align: left;
    border-radius: 999px;
    transition:
      background var(--dur-fast) var(--ease-out),
      opacity var(--dur) var(--ease-out);
  }
  .list button:hover {
    color: var(--text);
    background: var(--surface-2);
  }
  .list button.on {
    font-weight: 500;
    color: var(--tonal-fg);
    background: var(--tonal);
  }
  .list button.dim {
    opacity: 0.45;
  }
  .list i {
    width: 7px;
    height: 7px;
    margin-left: auto;
    background: var(--accent);
    border-radius: 50%;
  }
  .main {
    position: relative;
    min-width: 0;
    min-height: 0;
  }
  /* In line with the window's own buttons. */
  .close {
    position: absolute;
    top: 0;
    right: calc(var(--wc, 0px) + 12px);
    z-index: 3;
    display: flex;
    align-items: center;
    height: var(--head);
  }
  /* It scrolls below the window's buttons, not behind them. */
  .content {
    height: calc(100% - var(--head));
    margin-top: var(--head);
    overflow-y: auto;
    scrollbar-gutter: stable;
  }
  .measure {
    max-width: 760px;
    padding: 4px 28px 72px;
    margin: 0 auto;
    container: settings / inline-size;
  }
  article.many + article.many {
    margin-top: 40px;
  }
  h2 {
    font-size: 28px;
    color: var(--text);
  }
  .many h2 {
    margin-bottom: 10px;
    font-size: 20px;
  }
  .about {
    margin: 4px 0 26px;
    font-size: 14px;
    color: var(--text-muted);
  }
  .count {
    margin-bottom: 16px;
    font-size: 14px;
    color: var(--text-muted);
  }
  .none {
    padding: 80px 0;
    color: var(--text-muted);
    text-align: center;
  }
  @container settings-page (max-width: 740px) {
    .halves {
      grid-template-rows: auto minmax(0, 1fr);
      grid-template-columns: minmax(0, 1fr);
    }
    nav {
      flex-direction: row;
      align-items: center;
      padding: 8px calc(var(--wc, 0px) + 60px) 8px 18px;
      overflow: visible;
      border-right: 0;
    }
    .search {
      flex: 1;
    }
    .small {
      display: block;
      flex: 1;
    }
    .list {
      display: none;
    }
    .main {
      position: static;
    }
    .content {
      height: 100%;
      margin-top: 0;
    }
    .measure {
      padding: 10px 18px 40px;
    }
    article:not(.many) h2 {
      display: none;
    }
    .about {
      margin-top: 0;
    }
  }
</style>
