# Hopsh

A fast SSH client, built with Tauri 2, Rust and Svelte 5. Servers, terminals, files and tunnels in one quiet window.

![Home](docs/screenshots/02-hosts.png)

Runs on Windows 10 and 11. Versions for Mac (macOS 13.3 or later) and Linux (Ubuntu 22.04, Debian 12, current Fedora or later) are being built and tested.

## What it does

- **Servers:** groups, tags, favourites, production marks, jump servers, import from `~/.ssh/config` and other clients.
- **Terminal:** splits, tabs or a side list, results and buttons on every command, past and saved commands at the cursor (Ctrl+Space, ⌘; on a Mac), quiet colours for plain output, a question before dangerous commands on production, recordings you can replay.
- **Files:** browse, edit in place, move between this computer and a server, compare two folders.
- **Tunnels, saved commands, run on many servers at once.**
- **Vault:** passwords and keys are encrypted on this computer. One password opens all your profiles, or each profile has its own; you choose, and can change it later.
- **Quick terminal:** Ctrl+` (⌃` on a Mac) opens a small one in the middle of the screen from any app, and hides it again.
- **Looks:** fifteen themes, each light and dark (Rosé Pine, Catppuccin, Tokyo Night, Gruvbox and more), or make your own from one colour.

The look and why it is that way: [docs/FEEL-PLAN.md](docs/FEEL-PLAN.md), built on [docs/NEW-LOOK-PLAN.md](docs/NEW-LOOK-PLAN.md). The original product plan: [HOPSH_PLAN.md](HOPSH_PLAN.md).

## Develop

Prerequisites: Rust (stable), Node 24, pnpm, and

- **Windows:** the MSVC C++ Build Tools and WebView2
- **Mac:** Xcode's command line tools
- **Linux:** `libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev libdbus-1-dev libxdo-dev patchelf pkg-config`

```sh
pnpm install
pnpm tauri dev        # run the app
cargo test --workspace && cargo test -p hopsh --lib && pnpm test
pnpm lint && pnpm check
cargo run -q -p hopsh -- --export-bindings   # regenerate src/lib/ipc/bindings.ts
```

With [just](https://github.com/casey/just) installed: `just dev`, `just test`, `just lint`, `just bindings`.

- End-to-end suite: `scripts/e2e-smoke.mjs` drives the real window; the first lines say what it needs.
- Pictures for these docs: `scripts/screenshots.mjs`.
- App icon: edit `src-tauri/icons/source/*.svg`, then `node scripts/icons.mjs`.

## On Mac and Linux

- **Linux, no tray (plain GNOME):** closing the window ends Hopsh. The extension “AppIndicator Support” adds a tray.
- **Linux with Wayland:** apps can't have global shortcuts. Add one in the system's keyboard settings that runs `hopsh --quick`.
- **Linux, “Remember on this computer”** needs a password store: GNOME Keyring or KWallet.
- **Mac, servers on your own network:** allow Hopsh in System Settings → Privacy & Security → Local Network.
- **Security keys on a Mac** need an agent that knows them, like the one of Homebrew's `openssh`.

Test installers for all three are attached to each run of the “Test installers” workflow.

## Layout

- `crates/`: Rust domain crates (`hopsh-core`, `hopsh-ssh`, `hopsh-vault`, …)
- `src-tauri/`: thin Tauri glue (commands only)
- `src/`: Svelte app, organized by feature (`src/features/*`), with shared code in `src/lib`
- `docs/adr/`: architecture decision records
