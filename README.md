# Hopsh

A fast SSH client for Windows, built with Tauri 2, Rust and Svelte 5. Servers, terminals, files and tunnels in one quiet window.

![Home](docs/screenshots/02-hosts.png)

## What it does

- **Servers:** groups, tags, favourites, production marks, jump servers, import from `~/.ssh/config` and other clients.
- **Terminal:** splits, tabs or a side list, results and buttons on every command, past and saved commands at the cursor (Ctrl+Space), quiet colours for plain output, a question before dangerous commands on production, recordings you can replay.
- **Files:** browse, edit in place, move between this computer and a server, compare two folders.
- **Tunnels, saved commands, run on many servers at once.**
- **Vault:** passwords and keys are encrypted on this computer with your master password.
- **Quick terminal:** Ctrl+` opens a small one in the middle of the screen from any app, and hides it again.
- **Looks:** fifteen themes, each light and dark (Rosé Pine, Catppuccin, Tokyo Night, Gruvbox and more), or make your own from one colour.

The look and why it is that way: [docs/FEEL-PLAN.md](docs/FEEL-PLAN.md), built on [docs/NEW-LOOK-PLAN.md](docs/NEW-LOOK-PLAN.md). The original product plan: [HOPSH_PLAN.md](HOPSH_PLAN.md).

## Develop

Prerequisites: Rust (stable), Node 24, pnpm, and on Windows the MSVC C++ Build Tools plus WebView2.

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

## Layout

- `crates/`: Rust domain crates (`hopsh-core`, `hopsh-ssh`, `hopsh-vault`, …)
- `src-tauri/`: thin Tauri glue (commands only)
- `src/`: Svelte app, organized by feature (`src/features/*`), with shared code in `src/lib`
- `docs/adr/`: architecture decision records
