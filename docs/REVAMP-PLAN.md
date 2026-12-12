# Hopsh revamp plan

The goal: Hopsh looks and feels like a product from a large software company, stays light, and is the easiest SSH tool to understand. This plan is based on running the app (every page, 17 themes), measuring it, and the published guidelines of companies that do this well. The bugs are in [RELEASE-ISSUES.md](RELEASE-ISSUES.md); numbers like **#12** point there.

**Contents:** [1. Verdict](#1-verdict) · [2. Principles](#2-principles-and-where-they-come-from) · [3. Foundation](#3-foundation) · [4. Components](#4-components) · [5. App shell and tabs](#5-app-shell-and-tab-flows) · [6. Screens](#6-screen-by-screen) · [7. Features](#7-features-to-add) · [8. Phases](#8-phases) · [9. Decisions for you](#9-decisions-for-you) · [Sources](#sources)

---

## 1. Verdict

**Yes, a revamp is worth it, but as a redesign of the shell, not a rewrite.** The engine is strong: SFTP, tunnels, sync, recording, certificates and importers all pass the end-to-end suite. The code already has design tokens, motion levels and one theme model. What makes it feel basic is how the features are presented:

| What makes it feel basic | Evidence | Fix |
|---|---|---|
| Everything is a side drawer | Files, Tunnels, Snippets, History, Keys, Import and Audit are drawers of different widths; the page behind resizes each time | Real pages, plus one panel of one width (§5.1) |
| Flat: panels barely separate from the page | Panel to page contrast is 1.07 to 1.13; JetBrains asks theme authors for at least 1.20 | New surface scale (§3.1) |
| Ten unlabelled icons | The rail has no text; Fluent's Nav has no icon-only layout | Sidebar with labels, collapsible (§5.1) |
| Buttons that look like text | "Lock now", "Back up now", "Export settings" have no shape | Three button levels (§4) |
| Small and spaced-out capitals everywhere | 11 px all-caps mono labels; 12 px is the smallest step on Microsoft's type ramp | Type scale, sentence case (§3.2) |
| The brand colour isn't the default | The logo is blue, the default theme (Ember) is orange | "Hopsh Dark" and "Hopsh Light" as defaults (§3.1) |
| Moving tabs takes aim and patience | See §5.3 | Chrome-like flow (§5.3) |

## 2. Principles, and where they come from

1. **Calm by default.** Content gets the contrast; the frame steps back. Linear cut icons, removed coloured icon backgrounds and moved to neutral chrome for this reason. [L1] [L2]
2. **Layers you can see.** Navigation is one layer, content another, floating things a third. Apple keeps its glass material for navigation and controls and out of content; JetBrains' Islands separates panels with spacing and contrast. [A1] [J1] [J2]
3. **Words with icons.** Labels in navigation; tooltips only as a backup. [F1]
4. **One primary button per view.** [P1] [P2]
5. **Say it where it happens.** Errors under the field, status next to the thing. Pop-ups only for what is critical. [A2] [C1]
6. **Never colour alone.** Every status has a shape or a word. [W1]
7. **Everything draggable also has a menu and a key.** WCAG 2.5.7 requires it. [W2]
8. **Motion explains, then gets out of the way.** Short, interruptible, compositor-only. [AT1] [G1]
9. **Fast is a feature.** A design that breaks a budget in §3.5 doesn't ship.

## 3. Foundation

### 3.1 Colour and themes

**Model.** Keep the current generator (one spec makes every token) and change its targets. Linear builds each theme from three inputs, base, accent and *contrast*; add the same **contrast** input: Normal or High. [L1]

| Token pair | Now | Target | Why |
|---|---|---|---|
| Panel on page | 1.07–1.13 | **≥ 1.20** | JetBrains' recommended minimum [J2] |
| Text | 7+ | 7+ | Keep |
| Faint text on menus and popovers | 4.1 | **≥ 4.5** | WCAG AA text [W3] |
| Input and button borders | 1.5–1.8 | **≥ 3.0** for the edge of a control | WCAG 1.4.11 [W4] |
| Selected text (terminal, focused) | 1.3–2.3 | **≥ 2.0**, and text on it ≥ 4.5 | Selection must be findable |
| Selected text, unfocused pane | 1.25–1.49 | **≥ 1.7** | You copy from one pane while typing in another |
| Bright black (grey terminal text) | 1.7–4.0 | **≥ 3.0**, comments and hints use it | See #14 |
| Any ANSI colour on a light theme | from 2.05 | **≥ 4.5** by default | See #15 |

**Minimum contrast setting.** Add *Settings → Terminal → Minimum contrast* (Off, 3, 4.5, 7), default **3**. It uses xterm's built-in `minimumContrastRatio`, so it also fixes colours that programs choose themselves. Ghostty, Windows Terminal, iTerm2 and kitty have the same idea. [T1] [T2]

**Theme line-up.** 17 today. Keep them all, repair the ones in #14 and #15, and add:

| New theme | Type | Why |
|---|---|---|
| **Hopsh Dark** (default), **Hopsh Light** | Original | Brand: neutral greys, logo blue. Light follows the system setting |
| **Hopsh High Contrast** dark and light | Original | GitHub ships high-contrast themes aimed at 7:1 [GH1] |
| **Hopsh Colour-blind** dark and light | Original | Blue and orange instead of green and red, as GitHub does [GH1] |
| Catppuccin Macchiato, Frappé | Port | Completes the family |
| Rosé Pine Moon | Port | Completes the family |
| Tokyo Night Storm, Day | Port | Day gives the family a light one |
| Gruvbox Light, Everforest Light, Solarized Dark | Port | Pairs for themes already here |
| One Dark, GitHub Dark, GitHub Light, Ayu Mirage | Port | Widely known from editors |

Take hex values only from each project's own repository, and run every theme through the contrast test before it ships. Popularity here is a judgement: no reliable survey ranks terminal themes.

**Also:** "Match system" picks a light and a dark theme that switch with Windows. Import accepts iTerm2, Windows Terminal, Ghostty and VS Code theme files, so people bring their own.

### 3.2 Type

One family for the interface (Geist), one for code (the terminal font). No text under 12 px: that is the smallest step on the Windows ramp. [M1]

| Role | Size / line | Weight | Used for |
|---|---|---|---|
| Page title | 20 / 28 | 600 | Hosts, Files, Settings sections |
| Section title | 14 / 20 | 600 | Groups on a page (replaces all-caps labels) |
| Body | 14 / 20 | 400 | Everything by default |
| Body strong | 14 / 20 | 500 | Host names, button labels |
| Small | 12 / 16 | 400 | Addresses, hints, table headers |
| Code | 13 / 20 | 400 mono | Commands, paths, fingerprints only |

Sentence case everywhere, numbers in tables use tabular figures, and mono is kept for things you could type (Vercel's rule). [V1] [P1]

### 3.3 Space, shape, icons

- **Grid:** 4 px. Steps 4, 8, 12, 16, 24, 32. Page padding 24, card padding 16.
- **Heights:** controls 32, compact 28, list rows 44 (two lines) or 32 (one line), title bar 44, status bar 28. Click targets at least 24×24; tab buttons are 20×20 today. [W5]
- **Radius:** 6 controls, 8 cards, 12 panels and dialogs. A shape inside another uses the outer radius minus the padding.
- **Shadow:** only on things that float (menus, dialogs, toasts, dragged tabs). Panels use contrast and a hairline, not shadow.
- **Icons:** 16 in controls, 20 in the sidebar, regular weight; **filled when selected**, so selection isn't only a colour. [F2]
- **Focus:** a 2 px accent ring with a 2 px gap on every focusable thing, shown for keyboard use only.

### 3.4 Motion and micro-interactions

The engine is good (springs, three levels, exits shorter than entrances). Tighten the numbers to what Microsoft and Atlassian publish, and remove effects that cost frames. [M2] [AT1]

| Moment | Motion | Time |
|---|---|---|
| Hover, press | Colour only; press scales to 0.98 | 80 ms in, 120 ms out |
| Menu, tooltip, dropdown | Fade and 4 px rise from its trigger | 120 in, 80 out |
| Panel, dialog | Fade and 8 px move, decelerate | 200 in, 140 out |
| Toast | Slide 12 px and fade | 240 in, 180 out |
| Tab opens or closes | Neighbours slide with `transform`; no width animation | 160 |
| Tab reorder and drag | The tab follows the pointer 1:1; neighbours spring | spring, ~200 |
| Switch page | Cross-fade only, no slide | 120 |
| Selection in a list or the sidebar | The highlight glides to the new row | 140 |
| Connected | The route line completes, then the terminal fades in | 300, once |
| Copied, saved | The icon turns into a tick for 1.2 s, in place | 120 |
| Error on a field | One 6 px shake and the message | 240 |

**Rules**
- Animate `transform` and `opacity` only; they run off the main thread. Today opening a tab animates `max-width`, which re-lays-out the strip every frame. [G1] [G2]
- Remove `filter: blur()` from entrances and `backdrop-filter` from menus, the palette and dialogs. Use a solid surface and a dimmed backdrop: it is cheaper and reads better.
- Nothing loops except progress. No motion in the terminal itself beyond the cursor.
- Every animation can be interrupted: a second click never waits.
- "Reduced" keeps fades only; "Off" is instant and everything still works.

### 3.5 Staying light: budgets

| Budget | Target | Today |
|---|---|---|
| JavaScript at start | ≤ 200 KB gzip, rest on demand | Under 200 KB, checked in CI (was 343 KB in one file) |
| CSS | ≤ 25 KB gzip | 27 KB; CI stops at 30 |
| Interface fonts at start | 2 files | Subsets load on demand; fine |
| Feedback after a click | ≤ 100 ms | Palette 13 ms, pages 9–33 ms (release build, 24 December 2026) |
| New window usable | ≤ 300 ms | 256–300 ms when dragged out; about 490 ms from the keyboard, which has no warning |
| Animation | 60 fps with a log streaming | 144 fps, no frame over 8 ms, on a 144 Hz screen |

How: load Settings, Files, Replay, Run on hosts, Onboarding and Import with `import()`; no new UI library; icons stay per-file imports. Add the first two budgets to CI so they can't slip.

## 4. Components

One source for each; no page styles its own copy.

| Component | Now | New design |
|---|---|---|
| **Button** | Primary, and "ghost" that looks like text | *Primary* (filled, one per view), *Secondary* (surface, 3:1 edge), *Quiet* (text plus icon, visible fill on hover), *Danger*. Loading keeps its width and shows a spinner; disabled explains why in a tooltip. Labels are verb + noun: "Back up now" [P1] |
| **Icon button** | 20–28 px, tooltip | 28 px, tooltip with shortcut after 500 ms, filled icon when on |
| **Text field** | Border 1.8:1, label in capitals | Sentence-case label above, 3:1 edge, 2 px focus ring, hint below, error replaces the hint and names the fix. Check when leaving the field, not while typing [C2] |
| **Password field** | Good strength meter | Keep; add caps-lock warning |
| **Select** | Custom menu | Same look as Menu; type to jump; search box from 10 items |
| **Switch** | Missing: settings use checkboxes | Add. Switch = takes effect now; checkbox = part of a form or a selection [M3] |
| **Checkbox** | 16 px | 16 px drawn, 24 px target, "some selected" state |
| **Segmented control** | Fine | Keep for 2–4 choices; sliding highlight |
| **Slider** | Value inside the label, "Size (14px)" | Value on the right, editable, double-click resets |
| **Menu** | Good base, blurred | Solid. Groups, icons, shortcuts on the right, danger last. Same items on right-click everywhere |
| **Dialog** | Modal plus blurred page | Dim only. Title says the action, the button repeats it ("Delete 3 hosts"). Focus in, Esc out, focus returns [GH2] |
| **Side panel** | Drawers of many widths | One width: 400, resizable 360–560, remembered. Never covers the terminal unless the window is under 900 px |
| **Tooltip** | Browser `title` in places | One component; `title` removed |
| **Toast** | Centre bottom, stacks | Bottom right, at most 3, two lines, one action ("Undo", "Show"). Errors stay until closed; others leave after 5 s and pause on hover [C3] |
| **Banner** | Mixed strips | One inline banner: info, warning, danger; sits above what it is about |
| **Badge / tag** | Lowercase chips | Neutral tag; environment badge with icon and word: Dev, Staging, Production |
| **Status dot** | Colour only | Shape plus word on hover and to screen readers: ● online, ○ offline, ◌ checking |
| **Key hint (Kbd)** | Good | Keep; one style |
| **List row** | Different per page | One row: leading icon, title, subtitle, tags, actions on hover *and* focus. Click selects, Enter or double-click opens |
| **Table** | Files only | Sortable headers, resizable columns, sticky header, no wrapped cells |
| **Empty state** | A line of grey text | Icon, what this is, one line of help, one button [C4] |
| **Skeleton** | Files only | Any list that takes over 300 ms; never for menus or dialogs [C5] |
| **Progress** | Transfer pill | Bar with amount, speed and time left; ring in tight places |
| **Inline rename** | Good | Keep; F2 everywhere |
| **Colour swatches, avatar** | Good | Keep |

## 5. App shell and tab flows

### 5.1 Layout

```
┌──────────────────────────────────────────────────────────────────────────┐
│ ◠  ▤ Hosts │ ● web-01 ✕ │ ● db-primary PROD ✕ │ + ⌄         ⌕   —  ▢  ✕ │ 44
├────────────┬─────────────────────────────────────────────┬───────────────┤
│ ⌕ Search   │                                             │ Details       │
│            │                                             │ (400, one     │
│ ▤ Hosts    │           page or terminal                  │  width for    │
│ ▭ Files    │                                             │  everything)  │
│ ⇄ Tunnels 2│                                             │               │
│ ‹› Snippets│                                             │               │
│ ◷ History  │                                             │               │
│ ⚿ Keys     │                                             │               │
│            │                                             │               │
│ ◉ Personal │                                             │               │
│ ⚙ Settings │                                             │               │
├────────────┴─────────────────────────────────────────────┴───────────────┤
│ ● Connected  dev@10.0.3.4  12 ms   ⇄ 2 tunnels   ↑ 3 files 40%    120×32 │ 28
└──────────────────────────────────────────────────────────────────────────┘
```

- **Sidebar:** 208 px with labels; the button at the bottom or `Ctrl+B` collapses it to 56 px icons with tooltips. Auto-hide stays as an option. The current page is always marked (today Hosts never is, #22). Counts show running tunnels. Material allows 3–7 destinations in a rail; there are six. [G3]
- **Pages, not drawers.** Hosts, Files, Tunnels, Snippets, History and Keys each fill the content area. Clicking one opens it in the current tab if that tab is a page, else in a new one. The side panel is only for *details of the selected thing* and for a small Snippets or Files companion beside a terminal.
- **Title bar 44 px:** tabs, a drag area that is always at least 80 px wide, window buttons with Windows 11 snap layouts on hover of Maximize. [M4]
- **Status bar earns its place:** state, address, latency, tunnels, transfers, size, encoding. Each part is a button. The version moves to About.
- **Small windows:** under 1100 px the sidebar collapses; under 900 the panel overlays; the minimum stays 720×460.

### 5.2 Tabs

| Part | New behaviour |
|---|---|
| Look | The active tab joins the page below it (same surface). Others are quiet. State is an icon: ● connected, spinner connecting, ⚠ failed, ○ ended; today every tab wears the same green line |
| Title | From the program (OSC 0/2) → folder → host. Rename with double-click or F2; a rename sticks |
| Close | Shown on the active tab and on hover, 24×24. Middle-click works as now |
| Too many | Tabs shrink to 120 px, then the strip scrolls; ‹ › buttons and a ⌄ list with search appear. The active tab is always fully visible (#21) |
| New tab | **+** opens Hosts with the search focused: type and press Enter to connect, as Termius does. ⌄ beside it lists local shells and recent hosts [TM1] |
| Hover card | Full title, address, folder, time connected |
| Groups | Later: colour and name, collapsible, like Chrome |
| Menu | New tab, Duplicate, Rename, Split ▸, Move to ▸ (new window, each open window), Reconnect, Close, Close others, Close to the right, Reopen closed |
| Closing work | Asks only if something is running: "Close web-01? *vim* is still running." with "Don't ask again" (#4) |

### 5.3 Detach, attach and split: how it should feel

**What Chrome and Edge do** (Microsoft copied it for Windows 11's own tab control): the window appears *as soon as the tab leaves the strip*, moves with the pointer, can be snapped to a screen edge in the same drag, and joins another window the moment it is over that window's strip. [M5] [M6]

**What Hopsh does now**

| Step | Now | Problem |
|---|---|---|
| Pull a tab down | Split zones appear | Detaching isn't what happens, and nothing says so |
| Detach | Leave the window, or hit a 200×44 pill near the bottom edge | In a maximised window the pill is the only way |
| While outside the window | Nothing follows the pointer: the chip can't be drawn outside the page | You don't know it is working |
| Release | A window is created then, 1000×680 whatever the old size | A wait, then a surprise |
| Attach | Drag by the *tab*, not the title bar; the target strip lights up | The title bar is where everyone grabs |
| Land | Always last in the strip | You aim between two tabs and miss |
| Main tab into a quick terminal | Refused silently | Looks broken |

**New flow**

1. **Press and move 6 px:** the tab lifts (shadow, scale 1.02) and follows the pointer. Neighbours make room.
2. **Inside the strip:** reorder. A gap shows the landing place.
3. **Leave the strip by 24 px:** the tab becomes a small **live preview card**, drawn by a native, click-through, always-on-top window. It follows the pointer anywhere, on any monitor, at no cost to the page.
4. **Over a terminal:** five zones. The outer quarter of each side shows where the split will be, with its label ("Split right"). **The middle means "New window"** and shows a window outline. So a maximised window needs no special target, and *every* release does something sensible.
5. **Over another Hopsh strip:** that strip opens a gap at the pointer; release drops the tab exactly there.
6. **Anywhere else:** a new window under the pointer, the size of the one it left, with the tab where you hold it. Screen edges snap as for any window.
7. **Esc**, or Alt+Tab, returns the tab to where it was, animated.
8. **A window with one tab:** dragging its tab *or its title bar* moves the window; over another strip it offers to join.
9. **After landing:** a 5-second toast "Moved to a new window · Undo". `Ctrl+Shift+M` and the tab menu do the same without a mouse.

**Making it instant.** The wait comes from starting a web view on release. Keep **one** hidden, ready window and refill it after use. Microsoft advises one shared WebView2 environment and warns against spare instances, so exactly one, created 5 s after start, dropped on battery saver or low memory, and *measured*: if it costs more than 60 MB, create it when a drag starts instead. [M7] Let Windows run the move once the window exists (`start_dragging`), which is what gives snap for free.

**Splits**

| Action | New behaviour |
|---|---|
| Make one | Drag to an edge, `Ctrl+Shift+D` / `E`, or the split button's ⌄: *same host*, *another host…*, *local shell*. Today it can only repeat the same target |
| Folder | The new pane starts where the old one is (#3) |
| Resize | Drag the gutter; double-click makes equal; `Ctrl+Shift+Alt+arrows`; snaps at ½ and ⅓ |
| Pane header | With 2+ panes, a 28 px bar: state, title, zoom, menu, close. Drag it to move the pane; today a pane can only be moved from a menu |
| Swap, move | Drop a pane header on another pane's middle to swap |
| Zoom | `Ctrl+Shift+Enter`; a "1 of 3" chip says others are hidden |
| Focus | The focused pane keeps full colour and an accent edge; others dim by 10% (setting) |

## 6. Screen by screen

Every page has the same frame: **title and one primary button** on top, a **toolbar** with search and filters, the **content**, and the **details panel** when something is selected. Each screen below must have all five states designed: loading, empty, normal, error, no results.

### 6.1 Hosts (home)

**Now:** search, four same-weight text buttons, a second box for quick connect, then lists with capitals for headings. Two inputs compete, and "Connect" is the brightest thing on a page where you mostly pick from the list.

**New**
- **One box:** "Search or connect: name, tag, or user@host". Matches filter the list; typing an address shows "Connect to dev@10.0.3.4 ↵" as the first result. Quick connect as a separate row goes.
- **Primary button:** New host. A ⌄ on it holds *Import…*, *Export…*, *New group*. *Local terminal* moves to the tab strip's ⌄.
- **Filters** as chips under the box: Favourites, Production, Online, each tag. They combine.
- **Row (44 px):** status shape · name · address · environment · tags (2, then "+3") · latency · last used. On hover or focus: Connect, Files, ⋯.
- **Click selects and opens the details panel**, double-click or Enter connects (a setting keeps one-click connect). The panel shows address, route, key, notes, tunnels, last sessions, and buttons Connect, Files, Edit.
- **Groups** collapse, keep your capitals, and accept dragged hosts. **Views:** list or grid, and sort by name, last used, latency.
- **Empty:** "No hosts yet. Add your first server, or bring them from another app." Buttons *Add host*, *Import*.
- **No result:** "No hosts match 'zzz'." Buttons *Clear search*, *Add as host*.
- **Several selected:** a bar at the bottom: Connect all, Run a command, Move, Tag, Delete. Delete offers Undo.
- **Motion:** rows don't animate on load; a new row fades in; the highlight glides.

### 6.2 Host editor

**Now:** one long drawer with every field, including ProxyCommand and TOTP, before you can save.

**New:** the details panel in edit mode, in this order: **Basics** (address, user, name, sign-in) and four closed sections: **Route** (jump host, proxy, ProxyCommand), **Security** (key, certificate, one-time codes, agent forwarding), **Look** (group, tags, environment, theme for this host), **Advanced** (start command, folder, keep-alive, encoding). Closed sections show what is set: "Route: via bastion-1".
- Paste `ssh -p 2222 -J bastion dev@10.0.3.4` into the address and every field fills in.
- **Test connection** next to Save, with the result in place.
- Errors appear under the field when you leave it. Closing with changes asks once.

### 6.3 Import and export

**Now:** three sources in a drawer, and a red error if one is missing. **New:** a three-step dialog. *Choose* (OpenSSH, PuTTY, MobaXterm, SecureCRT, Termius or any CSV, with "Found 12 sessions on this computer"), *Review* (table with tick boxes; duplicates marked, with Skip, Replace or Keep both), *Done* ("Added 12 hosts · Undo").

### 6.4 Connecting

This is already the best-designed part. Keep the route line and make every stop helpful.

| State | New design |
|---|---|
| Connecting | Card after 300 ms only. "Checking who the server is…", not a bare "Connecting". Cancel or Esc |
| First time | "Is this your server?" The fingerprint in groups of four, Copy, and "How do I check?" Primary: *Trust and connect* |
| **Key changed** | Its own red screen, not the same card. "This server's identity has changed." Old and new side by side, likely reasons (reinstalled, or someone in between). Safe button is primary: *Don't connect*. Replacing the key needs a typed confirmation on production |
| Password | Field focused, caps-lock warning, "Save to vault" |
| Wrong password | Same card: shake, "That password didn't work", field ready again, plus "Use a key instead" |
| Failed | The reason in the title, one next step, *Retry* and *Edit*. Technical details still one click away, with Copy |
| Lost | The terminal stays readable; a banner says "Connection lost. Retrying in 4 s (2 of 10)" with *Retry now*, *Stop* |
| Ended | One quiet line at the bottom: "Session ended · exit 0 · 12 min". Enter reconnects |
| Production | Red-tinted tab and a *Production* chip in the pane header that stays; today the badge fades after 3 s |

### 6.5 Terminal pane

- **Blocks** (with shell integration): hairline, exit mark in the margin, pinned command, hover actions: copy command, copy output, run again, ask to save. VS Code and Warp both do this. [VS1] [WA1]
- **Turn integration on for you:** local shells get it automatically; for SSH, one line after the first connect: "Get exit codes and folders here? *Turn on*". Today it means pasting a script.
- **Scrolled up?** A "↓ 240 new lines" button.
- **Right-click** opens a menu by default (Copy, Paste, Find, Split, Clear…); paste-on-right-click stays as a setting.
- **Scrollbar marks** for search results, prompts and errors.
- **Selection bar:** after selecting, a small Copy · Search · Save as snippet; off by default.
- **Waiting for the shell:** after 2 s with no output, say "Waiting for the server's shell…" in place of an empty black pane.

### 6.6 Search in the terminal

Highlighting is fixed (F1–F3). Next: marks on the scrollbar, "in this command only", recent searches with ↑, search across all panes, and faint letters `Aa W .*` raised from 4.2 to 4.5:1 with proper tooltips.

### 6.7 Files

**Now:** a 520 px drawer with eight small unlabelled icons, a "Mode" column of `rw-r--r--`, wrapped dates, no range select, plus a separate full-screen "Dual pane". Two designs for one job.

**New: one page, two views.** *Browse* (server only) and *Transfer* (this computer ⇄ server), switched on top. The small companion panel beside a terminal shows the same list, shorter.

```
 Files    ● web-01 ⌄                              [Browse | Transfer]   ⬆ Upload ⌄
 ‹ › ↑  / var / www / shop            ⌕ Filter       ☆   New ⌄   View ⌄
 ┌ This computer ─────────────────┐   ┌ web-01 ─────────────────────────────┐
 │ ▭ dist              Today 13:47│   │ ▭ releases          Yesterday       │
 │ ▤ app.zip   4.2 MB  Today 13:40│ ⇄ │ ▤ .env      1.1 KB  12 Dec   Private│
 └────────────────────────────────┘   └─────────────────────────────────────┘
 ↑ app.zip   ████████░░░ 72%   3.1 MB/s   8 s left                    ⏸  ✕
```

| Area | Design |
|---|---|
| Choosing a host | Never automatic. Follows the active terminal, else a picker with recent hosts |
| Path | Breadcrumbs you can click and drop on; click the empty part to type; history with ‹ › and Alt+arrows; bookmarks under ☆ |
| Toolbar | Words, not only icons: *Upload*, *New*, *View*. Actions for selected files appear when files are selected |
| List | File-type icons, name, size, date ("Today 13:47", never wraps), access in words ("Everyone can read", "Private") with the raw mode on hover. Columns resize and sort; folders first |
| Selecting | Click, Ctrl, Shift, Ctrl+A, drag a box, arrows, type to jump. Space previews |
| Right-click | Open, Edit, Preview, Download, Download to…, Rename, Move to…, Copy path, Permissions, Delete |
| Drag | Rows onto folders and breadcrumbs to move; between panes to copy; out to Explorer; in from Explorer. The target lights up and says "Upload 3 files to /var/www" |
| Conflicts | One question with both files' size and date: Replace, Keep both, Skip, and "Do this for the other 11" |
| Transfers | A strip at the bottom, opens to a list. Speed, time left, pause, retry failed. Done ones leave after 5 s; the last 50 stay in the list |
| Editing | The row shows "Editing · saved 13:52". On a server change: *See changes*, *Upload mine*, *Keep server's* |
| Delete | "Delete 3 items from web-01? This can't be undone." On production, type the host's name |
| Permissions | A grid of Owner, Group, Others by Read, Write, Run, with the number beside it; "Apply inside this folder too" |
| Empty, error | "This folder is empty. Drop files here." / "You don't have permission to open /root." with *Go back* |
| Later | Folder compare and sync with a preview of changes, checksum check, server-to-server copy |

### 6.8 Tunnels

**New:** a page of cards that read as sentences: "**localhost:5432** on this computer → **db:5432** through *bastion*". Switch on the right, live traffic, connection count, Copy address, Open in browser. The form asks "What do you want to do?": *Reach something on the server's network*, *Share something of mine*, *Browse through the server*, with a small diagram that fills in as you type. Port in use says which program has it and offers a free one. Presets: PostgreSQL, MySQL, Redis, web.

### 6.9 Snippets

List on the left, editor on the right. Variables `{{name}}` become fields with defaults and remembered values. *Run in…* picks this pane, all panes, or chosen hosts. Folders and tags. Secrets move to their own tab. In a terminal, typing `;;` opens the snippet picker.

### 6.10 History

Tabs stay: Commands, Connections, Recordings. Group by day; each command shows exit mark, host, folder, time taken. Actions: *Run again*, *Copy*, *Save as snippet*. `Ctrl+R` can open this search instead of the shell's (setting, off by default). **Replay** becomes a player: play, speed, skip pauses, a timeline with command marks, export to GIF or text.

### 6.11 Keys

Two tabs: *Your keys* and *Trusted servers*. A key shows name, type, fingerprint, and "Used by 4 hosts". Primary: *Create key*, with one recommended choice (Ed25519) and the rest under Advanced. *Copy public key* and *Install on a host…* sit on the row. Trusted servers can be searched and removed, with the date trusted.

### 6.12 Run on hosts and broadcast

- **Run on hosts:** hosts on the left, a proper command editor, results as a table: host, state, time, last line; rows open to full output. "8 of 10 gave the same answer" groups equal results. Production in the list asks first.
- **Broadcast:** the banner stays as long as it is on, names the count, and each pane gets a switch to leave it. Production is excluded until you add it.

### 6.13 Command palette

Solid panel, 640 px. Opens with *Open tabs*, *Recent hosts*, *Suggested*, not an alphabet of commands: today the first eleven rows are commands even though hosts are what people look for. Sections with headings, an icon that fits each command (now every command has the same lightning bolt), shortcut on the right. `→` or Tab opens actions for a host: Connect, Files, Edit, Copy address. No result offers "Connect to …" and "Search history". `Ctrl+K` works outside a terminal, `Ctrl+Shift+P` everywhere.

### 6.14 Settings

**Now:** eleven sections on one endless page in a small dialog over a blurred app. **New:** a full page in a tab. Sections on the left, *one section at a time*, content at most 720 px wide, settings as rows: name and one line of help on the left, control on the right, change applies at once. Microsoft's guidance is the same: full page, cards, immediate effect, About at the bottom. [M8]

| Section | Changes |
|---|---|
| Appearance | "Match system", theme cards with real terminal text, contrast, density, motion with a live sample |
| Terminal | Live preview that stays in view; font list includes installed fonts; minimum contrast; cursor; right-click; paste warning |
| Keyboard | Grouped by task, search by pressing keys, clashes shown in red with both names, *Reset all* |
| Workspaces | Saved layouts as small pictures |
| Files & transfers | Download folder, editor for remote files, speed, how many at once |
| History & recording | Plain "What Hopsh remembers" with *Clear* |
| Profiles | As cards, same as the picker |
| Sync | Steps instead of four boxes; then status, devices, "Last synced 2 min ago" |
| Security | Lock, clipboard, remembered device, *Change password*, audit log |
| Backups | List with date and size; *Restore* explains what will be replaced |
| About & updates | Version, what's new, licence, *Report a problem* with a log you can read first |

### 6.15 First run

Seven steps today. Apple's advice is short and optional. [A3] **New: three.** 1. *Create your vault*: password with strength, "Remember on this computer", the recovery key on the same screen with Save and Copy. 2. *Pick a look*: live. 3. *Bring your servers*: import found hosts, add one, or skip. Profile naming moves to Settings. "Just give me a terminal" on the first screen starts a local shell with no vault; one is made when you first save something.

### 6.16 Unlock

Centred and calm, good today. Add Windows Hello, a caps-lock warning, "3 sessions still running", and a way to open a local terminal while locked.

### 6.17 Profiles

Bigger cards in each profile's own colours, last used, host count. "Always open this one". Switching with live sessions names them and offers *Open in a new window* instead.

### 6.18 Quick terminal

Build what the text promises: slides from the top of the screen the pointer is on, at 50% height (draggable edge), hides when it loses focus (setting), remembers its tabs. Animate the window's *content*, not its size. 160 ms.

### 6.19 Full screen, updates, audit log

- **Full screen:** the top bar appears at the edge after 150 ms; "Press F11 to exit" for 3 s the first time.
- **Update:** a dot on Settings and one quiet toast, "Hopsh 0.2 is ready · Restart · What's new". Never over a terminal you are typing in.
- **Audit log:** a table under Settings → Security, sentences instead of codes: "Copied the password of db-primary".

## 7. Features to add

**Expected of any terminal, missing now** (release 0.1 or 0.2)

| Feature | Release |
|---|---|
| Keep the folder in new tabs and splits; tab titles from programs; ask before closing running work; drop a file to type its path; safe right-click; proper links (#1–#7, #12) | 0.1 |
| Minimum contrast; match system theme; installed fonts | 0.1 |
| `Ctrl+Shift+A` select all; keyboard selection (mark mode); block selection with Alt | 0.2 |
| Restore tabs with their text after a restart (Windows Terminal lets you choose with or without it) [T3] | 0.2 |
| Profile per shell: start folder, start command, theme, icon | 0.2 |
| Kitty keyboard protocol, so Shift+Enter and Ctrl+Enter reach apps; Windows Terminal added it in 1.25 [T3] | 0.2 |
| Pictures in the terminal (Sixel, iTerm2) through xterm's image add-on | 0.3 |
| Screen reader mode | 0.2 |
| "Open Hopsh here" in Explorer; `hopsh` command with `hopsh ssh web-01` | 0.2 |

**Expected of an SSH tool**

| Feature | Release |
|---|---|
| Windows Hello unlock | 0.2 |
| Hardware keys (`ed25519-sk`), common since OpenSSH 8.2 [S1] | 0.2 |
| Any SSH agent by path: 1Password, Pageant, gpg | 0.2 |
| Read `~/.ssh/config` live, not only import it | 0.2 |
| Reconnect into `tmux` or `screen` so work survives a drop | 0.3 |
| Port knocking, wake-on-LAN, start commands | 0.3 |

**What could make Hopsh the best** (after the basics)

| Idea | Why |
|---|---|
| **Autocomplete** from history, snippets and folders, also over SSH | Termius and Warp both lead with it [TM2] [WA2] |
| **Quick fixes:** port busy → offer to stop it; `git push` rejected → offer the right command. Rules on this computer, no cloud | VS Code does it [VS1] |
| **Server glance:** CPU, memory, disk in the details panel, on request, over the same connection | Saves opening `htop` |
| **Named server workspaces:** "Shop production" opens three hosts, two tunnels and a folder at once | Hopsh has all the parts already |
| **Session timeline:** jump through a recording by command | Recording and blocks both exist |
| **Safe production mode:** colour, slower paste, confirm on `rm -rf`, `DROP`, `shutdown` | No tool does this well |
| Share a session, read-only | Needs a server; decide later |

## 8. Phases

Each phase ends in something you can ship. Size is relative: S, M, L.

| Phase | Contents | Size | Done when |
|---|---|---|---|
| **0. Safe to release** | Issues #1–#10; #12–#22, #26, #28–#33, #35–#38; themes repaired; CI green on three systems; release candidate installed and updated | M | No "Must fix" left; `v0.1.0` published |
| **1. Foundation** | §3 tokens, type, motion; Hopsh Dark, Light, High Contrast; components of §4 with a test page; contrast and size budgets in CI; code split | M | Every theme passes the contrast test; no page changed yet |
| **2. Shell and tabs** | Sidebar, pages instead of drawers, title bar, status bar, tab strip, **new detach, attach and split** | L | Every drag ends in something sensible; new window ≤ 300 ms on a release build |
| **3. Terminal** | Pane header, blocks, right-click menu, scroll marks, session restore, keyboard protocol, connecting states | L | Terminal checks in the e2e suite; flood test still smooth |
| **4. Hosts** | Hosts, editor, import, details panel, palette | M | A new user connects in under a minute without help |
| **5. Files** | One Files page, transfers, conflicts, permissions | L | Every action works by mouse, keyboard and right-click |
| **6. Everything else** | Tunnels, Snippets, History, Replay, Keys, Run on hosts, Broadcast | M | No drawers left |
| **7. First and last impressions** | First run, unlock, profiles, Settings, quick terminal, updates | M | First run is three steps |
| **8. Stand out** | Autocomplete, quick fixes, workspaces, production mode; new theme ports | L | Pick two, finish them |

**Order matters:** 0 before anything; 1 before 2, or every page gets styled twice; 2 before 4–7, because they need the page frame. Phase 2 carries the most risk (windows, focus, live sessions): build it behind a setting and keep the old strip until the new one has a week of daily use.

**In every phase:** screenshots of each screen in dark, light and high contrast; keyboard-only pass; 720×460 pass; reduced motion pass; budgets in §3.5.

## 9. Decisions for you

1. **Default theme:** change from Ember (orange) to a blue "Hopsh Dark"? *Recommended:* yes, it matches the logo. People who picked a theme keep it.
2. **Click on a host:** select, or connect at once as now? *Recommended:* select, with connect-on-click as a setting.
3. **Release now or after the redesign?** *Recommended:* ship 0.1 after phase 0 and redesign in the open; real users will reorder this list.
4. **Vault-free start** ("Just give me a terminal"): *recommended:* yes. It removes the biggest wall for a first try.

## Sources

Read as search results and summaries on 22 December 2026, not page by page; check exact numbers at the source when building. Items without a mark are my own judgement.

- **Apple:** [A1 Materials](https://developer.apple.com/design/human-interface-guidelines/materials) · [A2 Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback) · [A3 Onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding)
- **Microsoft:** [M1 Typography](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/typography) · [M2 Timing and easing](https://learn.microsoft.com/en-us/windows/apps/design/motion/timing-and-easing) · [M3, M8 App settings](https://learn.microsoft.com/en-us/windows/apps/design/app-settings/guidelines-for-app-settings) · [M4 Title bar](https://learn.microsoft.com/en-us/windows/apps/design/basics/titlebar-design) · [M5 Tab view and tear-out](https://learn.microsoft.com/en-us/windows/apps/develop/ui/controls/tab-view) · [M7 WebView2 performance](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/performance) · [F1 Fluent Nav](https://fluent2.microsoft.design/components/web/react/core/nav/usage) · [F2 Fluent icons](https://fluent2.microsoft.design/iconography) · [T3 Windows Terminal 1.25](https://devblogs.microsoft.com/commandline/windows-terminal-preview-1-25-release/) · [VS1 VS Code shell integration](https://code.visualstudio.com/docs/terminal/shell-integration)
- **Google:** [M6 Chromium tab dragging](https://blogs.igalia.com/max/fallback-tab-dragging) (by an engineer who worked on it) · [G1 Animations and performance](https://web.dev/articles/animations-and-performance) · [G2 CSS animations guide](https://web.dev/articles/animations-guide) · [G3 Navigation rail](https://m3.material.io/components/navigation-rail/guidelines)
- **JetBrains:** [J1 Islands theme](https://blog.jetbrains.com/platform/2025/12/meet-the-islands-theme-the-new-default-look-for-jetbrains-ides/) · [J2 Supporting Islands](https://plugins.jetbrains.com/docs/intellij/supporting-islands-theme.html)
- **Linear:** [L1 How we redesigned the UI](https://linear.app/now/how-we-redesigned-the-linear-ui) · [L2 A calmer interface](https://linear.app/now/behind-the-latest-design-refresh)
- **Atlassian:** [AT1 Applying motion](https://atlassian.design/foundations/motion/applying-motion) · [Drag and drop](https://atlassian.design/components/pragmatic-drag-and-drop/design-guidelines) · [C4 Empty states](https://atlassian.design/DESIGN.md)
- **IBM Carbon:** [C1, C2 Forms](https://carbondesignsystem.com/patterns/forms-pattern/) · [C3 Notifications](https://www.carbondesignsystem.com/building-blocks/core/components/notification/guidelines) · [C5 Loading](https://carbondesignsystem.com/patterns/loading-pattern/)
- **GitHub:** [GH1 Colour themes](https://primer.style/product/getting-started/foundations/color-usage/) · [GH2 Dialog accessibility](https://primer.style/product/components/dialog/accessibility/)
- **Shopify:** [P1 Buttons](https://shopify.dev/docs/api/app-home/polaris-web-components/actions/button) · [P2 Page actions](https://polaris.shopify.com/components/page-actions) · **Vercel:** [V1 Typography](https://vercel.com/geist/typography.md) · **Stripe:** [Accessible colour systems](https://stripe.com/blog/accessible-color-systems)
- **W3C (WCAG 2.2):** [W1 Colour, W2 Dragging, W3 Text contrast, W4 Non-text contrast](https://www.w3.org/TR/WCAG22/) · [W5 Target size](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
- **Terminals:** [T1 Ghostty](https://www.mintlify.com/ghostty-org/ghostty/config/appearance) · [T2 Terminal colours are tricky](https://jvns.ca/blog/2024/10/01/terminal-colours/) · [TM1 Termius changelog](https://docs.termius.com/changelog) · [TM2 Termius](https://termius.com/free-ssh-client-for-linux) · [WA1 Warp blocks](https://docs.warp.dev/terminal/blocks/block-basics/) · [WA2 Warp over SSH](https://docs.warp.dev/terminal/warpify/ssh/) · [S1 Hardware keys](https://developers.yubico.com/SSH/Securing_SSH_with_FIDO2.html)
