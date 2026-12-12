# Hopsh 0.1.0: issues before the first release

Found on 22 December 2026 by running a separate debug build of Hopsh on Windows 11 (its own data folder; the installed app wasn't touched), plus code review, theme measurements and web research. Commit `38f35ff`. The redesign is in [REVAMP-PLAN.md](REVAMP-PLAN.md).

**How sure:** *Seen* = reproduced in the running app. *Measured* = calculated from the real colours or sizes. *Code* = read in the source, not triggered.

**Status (24 December 2026):** fixed, except #8 (fixed here, needs a push to see CI green), #9 (publish the release) and #10 (sign the installer), which need the owner. #40 is labelled "partly translated". What was built is in [REVAMP-PROGRESS.md](REVAMP-PROGRESS.md); the findings below are kept as they were written.

## Fixed: search highlighting

| # | What was wrong | Now |
|---|---|---|
| F1 | Every match was a very pale wash, and the current match was painted over by the dull selection colour | Matches are solid amber blocks with dark text; the current one is a much brighter (or, on light themes, deeper) block with a ring |
| F2 | With more than 2,000 matches, only the *oldest* were highlighted, so the ones on screen had nothing | The matches around what you are looking at are highlighted, and follow as you scroll |
| F3 | On inverted text a match became near-black on dark brown | Each highlight brings its own text colour, at least 4.5:1 in all 17 themes |

*Based on:* the usual terminal and editor pattern, yellow for matches and orange for the current one ([par-term](https://docs.rs/crate/par-term/0.40.0/source/docs/features/SEARCH.md), [Firefox developer tools](https://bugzilla.mozilla.org/show_bug.cgi?id=1588796)). Files: `highlight.ts`, `fast-search.ts`, `Terminal.svelte`, and their tests. Not committed.

## A. Must fix before release

### 1. Right-click pastes the clipboard into full-screen programs
*Seen.* In a program that uses the mouse (vim, htop, mc), a right-click sends the click **and** pastes the clipboard. In vim's normal mode that runs whatever you copied as commands.
**Fix:** in the `contextmenu` handler in `Terminal.svelte`, do nothing while `t.modes.mouseTrackingMode !== "none"`; Shift+right-click still pastes. The click-to-move code already makes this check.

### 2. Links made by programs open a browser warning box
*Seen.* Clicking a named link (OSC 8: `ls --hyperlink`, GitHub CLI, Claude Code) shows a raw pop-up: "WARNING: This link could potentially be dangerous". A plain click does it, while ordinary URLs need Ctrl+click.
**Fix:** set xterm's `linkHandler`: Ctrl+click opens, hovering shows the real address and "Ctrl+click to open", http and https only.
*Based on:* [xterm.js link handling](https://xtermjs.org/docs/guides/link-handling/).

### 3. New tabs and splits forget the folder
*Seen.* Split a pane in `C:\Windows\System32\drivers` and the new one opens in your home folder. `spawn_local` always uses the home folder.
**Fix:** pass a starting folder: the one reported by shell integration (OSC 7, or OSC 9;9 which Windows shells use), else the shell process's current folder.

### 4. Closing a tab kills running work without asking
*Seen.* `Ctrl+Shift+W` on a tab running `ping -n 60` closed it at once. An upload, a build or a vim session would go the same way.
**Fix:** ask only when a program is running under the shell, naming it: "Close web-01? *vim* is still running." with "Don't ask again". One question for a whole window.
*Based on:* Windows Terminal confirms by default when a window has several tabs, and now has a wider `warning.confirmOnClose` ([docs](https://learn.microsoft.com/en-us/windows/terminal/customize-settings/appearance), [change](https://github.com/microsoft/terminal/pull/17933)).

### 5. Pasting several lines runs them at once
*Seen* in Command Prompt with default settings: both lines ran. The confirmation exists but `confirmPaste` is off by default.
**Fix:** confirm by default when the text has line breaks *and* the program hasn't turned on bracketed paste (when it has, pasting is already safe). Show the lines in the question.

### 6. Opening Files logs in to a host you didn't choose
*Code.* With no host picked, `FilesDrawer.svelte` connects to the first saved host. That could be production.
**Fix:** use the active terminal's host; otherwise show a host picker and connect only when one is chosen.

### 7. Dropped files go to the wrong place
*Code and seen.* Dropping a file on a terminal does nothing. With the Files drawer open, dropping a file *anywhere* in the window uploads it.
**Fix:** on a local terminal, type the quoted path; on an SSH terminal, offer "Upload to *folder*" or "Type path"; upload only when dropped on the file list.
*Based on:* VS Code types the path, escaped for the shell in use ([docs](https://code.visualstudio.com/docs/terminal/basics)).

### 8. CI is red, and partly by luck green
*Seen on GitHub.* None of the last six runs on `main` passed (four failed, two were cancelled).
- `cargo-deny` fails in all three runs I opened. Its log needs a GitHub login to read. Likely the Linux GTK3 crates that Tauri brings in, which RustSec marks unmaintained; confirm in the log.
- "Rust format + clippy" fails on macOS and Linux. Locally `cargo fmt --check` fails at `crates/hopsh-store/src/history.rs:383`.
- **The Windows job hides failures:** PowerShell reports only the last command of a step, so the same format error passes there, and a failing `cargo test --workspace` would too.

**Fix:** run `cargo fmt --all`; one command per step, or `shell: bash`; read the deny log and add dated, explained exceptions only for advisories Tauri itself brings ([example](https://rustsec.org/advisories/RUSTSEC-2024-0411.html)).

### 9. There is nothing to download or update from
*Seen on GitHub:* zero releases, while the updater and the website both point to `releases/latest`. The release workflow has never run.
**Fix:** tag `v0.1.0-rc.1` first; install it, publish rc.2, and check that the in-app update works before announcing anything.

### 10. The installer isn't signed
*Code* (`release.yml` says so). Windows SmartScreen will warn everyone who downloads it.
**Fix:** Microsoft's Artifact Signing accepts individuals only in the USA and Canada; elsewhere the documented route is an OV certificate. **Neither removes the warning on day one**: reputation builds with downloads, so say this on the download page. Submitting to winget helps too.
*Based on:* [Microsoft's signing options](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/code-signing-options).

## B. Hard to see

| # | Issue | How sure | Fix |
|---|---|---|---|
| 14 | **Grey text almost invisible** (timestamps, comments, shell suggestions). Bright black on the background: Nord **1.7**, Tokyo Night **1.9**, Catppuccin Mocha **2.5**, Midnight 2.7, Tide 2.8, Moss 2.9 | Measured | Lift to at least 3.0, and add a *Minimum contrast* setting (default 3) with xterm's `minimumContrastRatio`. [Ghostty](https://www.mintlify.com/ghostty-org/ghostty/config/appearance) has the same option |
| 15 | **Light themes: unreadable colours.** Yellow 2.05, cyan 2.6 (Rosé Pine Dawn); yellow 2.3, magenta 2.3, green 3.0 (Catppuccin Latte); cyan, green, yellow 2.9 to 3.0 (Solarized Light). In Solarized Light "grey" is *darker* than normal text | Measured | Default minimum contrast 4.5 on light themes; swap Solarized's bright black |
| 16 | **Selected text hard to find** once another pane or the search bar has focus: 1.25 to 1.49. Focused: 1.3 to 2.3 | Measured | At least 1.7 unfocused, 2.0 focused |
| 24 | Small tags and counts too faint: *staging* and *prod* tags 2.9 to 4.4, group counts 2.9 to 3.5, at 11 px | Measured | 12 px, 4.5:1; environment tag gets an icon and a full word |
| 25 | Host status is a red or green dot, and the meaning only appears on hover | Seen | Add shape: filled, hollow, spinning. [WCAG 1.4.1](https://www.w3.org/TR/WCAG22/) |
| 26 | Tab buttons are 20×20 px | Measured | 24×24 or more ([WCAG 2.5.8](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)) |
| 27 | Panels barely stand out from the page (1.07 to 1.13) and control edges are faint (1.5 to 1.8) | Measured | At least 1.20 for panels ([JetBrains](https://plugins.jetbrains.com/docs/intellij/supporting-islands-theme.html)), 3.0 for control edges |

## C. Broken or confusing

| # | Where | Issue | How sure | Fix |
|---|---|---|---|---|
| 11 | Tabs | **Detaching and attaching is hard.** Let go of a tab in the middle of the terminal: nothing happens. The only targets are outside the window or a small pill at the bottom. Nothing follows the pointer outside. New window took 1.1 to 1.5 s in a dev build, always 1000×680 | Seen | Plan §5.3 |
| 12 | Tabs | A program can't name its tab (`title`, vim, ssh, Claude Code) | Seen | Use xterm's `onTitleChange`; a rename by the user wins |
| 13 | Terminal | `Ctrl+/` sends nothing (undo in bash, comment in vim) | Seen | Send `\x1f` |
| 17 | Files | Dates wrap onto a second line and run into the next row | Seen | Never wrap; "Today 13:47" or "22 Dec"; full date on hover |
| 18 | Hosts | A search with no result shows an empty line, not "No hosts match" | Seen | `sectionHosts` returns one empty section for a query; return none. Offer "Clear search" and "Connect to …" |
| 19 | Import | Just opening Import shows a red error, "No SSH config found" | Seen | Say it quietly in that section; it isn't an error |
| 20 | Settings | At the minimum window size the section list disappears, and with it the search | Seen | Turn it into a dropdown under 760 px |
| 21 | Tabs | With 12 tabs the active one is cut off at the edge, with no way to list the hidden ones | Seen | Scroll after the opening animation ends; add ‹ › and a tab list |
| 22 | Sidebar | Hosts is never highlighted, even on the Hosts page | Seen | `Rail.svelte` tests `activeKey === null`; use `selectedTab?.isHome` |
| 23 | Drawers | Different widths make the page jump; at 720 px an open drawer crushes Hosts | Seen | One width; overlay under 900 px |
| 28 | Connecting | A wrong password can't be retyped: only Close, Edit connection or Retry with the same one | Seen | Password field on the failure card, with "Save to vault" |
| 29 | Connecting | "Couldn't connect to …" hides the reason under Technical details | Seen | Say it: "Nothing is listening on port 1", "Name not found", "Timed out", each with a next step |
| 30 | Files | No Shift+click range, `Ctrl+A`, arrow keys or right-click menu | Code | Plan §6.7 |
| 31 | Files | Creating a file or folder throws an error in the log (`naming.value` read after it is cleared). The folder is still made | Seen | Keep the input bound to its own value |
| 32 | Files | "Transfers done" never goes away and covers the list; its ring sits in a stray square | Seen | Leave after 5 s; keep the list one click away |
| 33 | Settings | Quick terminal "slides down from the top of the screen". It opens as a normal centred window | Seen | Fix the text now; build the slide later |
| 34 | Settings | Headings repeat ("Security", "SECURITY"), "Desktop" touches the text above, actions look like plain text | Seen | Plan §6.14 |
| 35 | Hosts | Group names you typed are shown in capitals | Seen | Show them as typed |
| 36 | Window | Closing the window hides Hopsh in the tray, and nothing tells you | Code | One notification the first time, with "Quit instead" |
| 37 | Terminal | `TERM_PROGRAM` isn't set, so programs can't recognise Hopsh | Seen | Set `TERM_PROGRAM=Hopsh` and `TERM_PROGRAM_VERSION` |
| 38 | History | Typing at a hidden password prompt saves a row of `******` as a command. The password itself isn't saved | Seen | Skip lines made only of `*` or `•` |
| 39 | Files | Any second copy of Hopsh (portable, test, dev) deletes the first one's open "Edit locally" files at start: they share `%TEMP%\hopsh-edit` | Code | A folder per process or data folder |
| 40 | Language | German is offered, but about 47 texts are translated | Code | Hide it until it is complete, or label it "partial" |
| 41 | Size | All JavaScript loads at once: 1.26 MB (343 KB compressed) | Measured | Load Settings, Files, Replay and Onboarding on demand |

## What works well

Checked in the running app, so don't break it: full-screen programs restore the screen; splitting doesn't repeat or lose lines; Hindi, Japanese, Korean and emoji are kept; tear-off keeps the session and scrollback; lock keeps sessions running; SFTP transfers are byte-identical, pause and resume; edit locally warns about server changes; jump hosts, SOCKS and HTTP proxies, ProxyCommand, telnet, certificates; tunnels; snippets with vault secrets; broadcast; run on hosts; recording and replay; importers; encrypted sync; backups; all 20 controls I tabbed through on Hosts show focus (text boxes by their border).

## Test results

| Suite | Result |
|---|---|
| Frontend unit tests | 286 of 286 pass, including 2 new ones for search |
| Type check, Biome, token check | Pass |
| `pnpm audit --prod` | No known vulnerabilities |
| `cargo fmt --check` | **Fails** (#8) |
| Rust tests | 165 of 165 pass |
| Release build (Windows, no installer) | Succeeds without warnings: 12.2 MB `hopsh.exe`. Not started or speed-tested |
| Clippy | Passes in the Windows CI job for this commit; not run to the end locally |
| End-to-end suite | 74 of 84 on the first run, while the compiler was running. Rerun on a quiet machine: 4 of the 10 failures passed, and 2 more passed in separate checks |

The other four: *unknown host key* (the test server was already trusted; the prompt itself was seen working), *updates* (needs your signing key), and *throughput* and *responsiveness*, which only mean something in a release build: 3.5 to 6.4 MB/s in this debug build, against a 50 MB/s goal. **Measure that on the release candidate.**

**Not tested:** macOS and Linux, real servers over a slow network, more than one monitor or mixed scaling, screen readers, a real mouse dragging a tab between windows, and installing or updating.
