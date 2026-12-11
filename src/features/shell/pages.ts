/** Everything that isn't on screen at start: loaded when first opened, or while idle. */
import { connectPage, terminalEngine } from "$features/terminal/engine";
import { fetchWhenIdle, Lazy } from "$lib/lazy.svelte";

export const settingsPage = new Lazy(() => import("$features/settings/SettingsPage.svelte"));

export const pages = {
  palette: new Lazy(() => import("$features/palette/Palette.svelte")),
  settings: settingsPage,
  files: new Lazy(() => import("$features/sftp/FilesPage.svelte")),
  hostEditor: new Lazy(() => import("$features/hosts/HostEditor.svelte")),
  history: new Lazy(() => import("$features/history/HistoryPage.svelte")),
  tunnels: new Lazy(() => import("$features/tunnels/TunnelsPage.svelte")),
  snippets: new Lazy(() => import("$features/snippets/SnippetsPage.svelte")),
  keys: new Lazy(() => import("$features/keys/KeysPage.svelte")),
  import: new Lazy(() => import("$features/hosts/ImportDialog.svelte")),
  installKey: new Lazy(() => import("$features/keys/InstallKey.svelte")),
  runOnHosts: new Lazy(() => import("$features/grouprun/RunOnHosts.svelte")),
  runSnippet: new Lazy(() => import("$features/snippets/RunSnippet.svelte")),
  replay: new Lazy(() => import("$features/history/Replay.svelte")),
};

export const fetchPages = () =>
  fetchWhenIdle([terminalEngine, connectPage, ...Object.values(pages)]);

/** Only seen before there is a vault. */
export const onboardingPage = new Lazy(() => import("$features/vault/Onboarding.svelte"));
