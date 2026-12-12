# Hopsh: complete revamp in the new professional look

Based on the `hopsh-pro.html` mockup you liked. It replaces the earlier plan. No app code changes until you say start.

## Main decisions
- **Every feature stays.** Only duplicate controls go. This replaces the earlier idea of removing Profiles, Recording, Workspaces and Server health.
- **No saved data is lost.** Servers, keys, history, settings, shortcuts and backups keep working.
- **The backend stays**, apart from bug fixes and the small additions a screen needs.
- **Work happens on a branch, `new-look`,** and is tested in a separate copy of Hopsh. Your installed Hopsh is never touched.
- **All 35 current themes go.** New ones replace them.

## 1. Design rules
- **Surfaces:** quiet grey-blue frame, one white page on it, thin lines, soft shadows. No gradients, no glow, no boxes inside boxes.
- **Colour:** neutral everywhere. Accent only for what is selected, focused or switched on, as [OpenAI advises](https://developers.openai.com/apps-sdk/concepts/ui-guidelines). Red only for production, errors and deleting.
- **Text:** Google Sans, and Google Sans Code in terminals. Both are [free to include in apps](https://developers.google.com/fonts/faq). Five sizes only, nothing under 14 px.
- **Icons:** one thin rounded set (Lucide) replaces Phosphor in all 104 files that use it.
- **Buttons:** one black main button per screen; the rest are outlined. Icon-only buttons always have a tooltip with the shortcut.
- **Words:** "server", not "host". Each message says what happened and what to do next.
- **Never colour alone:** status always has a word or shape too.

## 2. Themes
- **One recipe makes a whole theme:** background tint, accent, contrast, and light or dark. Everything else is calculated, the way [Linear is said to do it](https://astro-thedjpetersen-com.pages.dev/thoughts/linear-theme). Hopsh already works partly like this, so I extend it.
- **Six new themes, each in light and dark:** Hopsh (blue, default), Graphite (no colour), Ocean (teal), Forest (green), Plum (purple), Amber (warm). Dark also has a **pure black** option.
- **Follow Windows** is on for new installs. High contrast works with any theme.
- **Make your own:** pick a tint and an accent and see the real app change live. Hopsh corrects colours that would be hard to read. Export and import as a file.
- **Terminal colours** match the theme, or pick a well-known set (Dracula, Nord, Solarized, Gruvbox, Catppuccin, Tokyo Night) for the terminal only.
- **Moving over:** an old light theme becomes Hopsh light, an old dark one Hopsh dark. Your custom theme is kept.
- **Adding a theme later** takes one short entry. Tests check every colour pair in every theme.

## 3. Movement and small interactions
- **Speed:** about 100 ms for switches and hovers, 200 to 300 ms for dialogs, and [the more often you see it, the shorter it is](https://nngroup.com/articles/animation-duration). Typing, switching servers and scrolling never wait for an animation.
- **Connecting:** a ring fills around the server's icon with the real step beside it, then becomes the terminal's header.
- **Moving between things:** the selected pill slides in the side menu; dialogs grow from the button that opened them; rows close up smoothly after a delete, with Undo.
- **Feedback:** buttons press in slightly, Copy turns into a tick, a wrong password shakes once, a sent file's ring closes into a tick.
- **Loading:** quiet placeholder rows only after 200 ms, so fast things never flicker.
- "Less motion" in Windows or in Hopsh turns movement into short fades.

## 4. The frame
- **Side menu:** New connection, Search, Home, Files, Tunnels, Commands, History, Keys; then **Open** (your terminals); then Settings, Lock and the profile picture. It folds to icons, and folds by itself in narrow windows.
- **Open terminals live in the side menu**, which copes better with many than a row of tabs. Tabs along the top stay as a setting. Drag to reorder, split, group, or pull out into a window, with everything today's tab menu does.
- **No status bar.** Address, encoding and state move to the terminal header and its details panel.
- **Search** (`Ctrl+Shift+P` everywhere, `Ctrl+K` outside terminals): servers, open terminals, commands, settings and actions in one box.
- **Title bar:** part of the page, with Windows snap layouts kept. Below 900 px panels slide over; the smallest window (720×460) must fully work.

## 5. Every screen
**Home**
- Greeting, one big box (find a server, or type an address or a full `ssh` command), then your servers in a clean table: name, last command, stage, status.
- Group headings, favourites first, sort and filter in one menu. Select many for connect, move, edit, export, delete. Right-click has every action.
- Servers from `~/.ssh/config` are their own group. Empty state: Add a server, Import, or just open a terminal.

**Server details:** a panel on the right with address, route, key, notes, tags, live processor, memory and disk, wake, ping, and quick actions.

**New and edit connection:** address, name, stage, sign-in. "More options" holds port, connect through, proxy, folder, start command, keep-alive, encoding, colours, agent, port knocking, wake-on-LAN, Telnet and Serial. Test, Save, Save and connect. Errors show at the field.

**Import:** choose, review, done. Finds PuTTY, SSH config and others by itself, marks duplicates, Undo afterwards.

**Connecting and trust:** the ring, then password, code, new server key and changed server key as calm cards. A changed key is a clear red stop with old and new side by side. Failures give the real reason and let you retype the password.

**Terminal**
- Fills the page in the theme's own colours. Each finished command shows its result, time taken, and Copy and Run again on hover.
- **Command box** at the bottom, with suggestions from history, saved commands and folders. It appears only when the server's shell reports its prompt.
- It steps aside for vim, htop, password questions and unknown shells, and you can always type straight in the terminal. One switch turns it off.
- Tab accepts Hopsh's suggestion; with none, your text goes to the real shell so its own completion works.
- Also redrawn: find bar, split panes and their headers, selection buttons, right-click menu, links, paste and danger questions, quick fixes, jump to latest, keyboard selection, reconnecting, ended, drop a file, typing in all panes.

**Files:** one server as a table, or two sides for moving. Path you can click or type, preview, permissions, rename, compare, edit on this computer. Transfers sit in one small card bottom right that opens into the full list; finished ones clear themselves, failed ones offer Try again. Existing files are asked about once: Replace, Keep both, Skip.

**Tunnels:** a table with name, from, to and a switch, plus errors with a fix on the row. New tunnel asks what you want to do first, then only what it needs, with a live drawing of the route.

**Commands:** list and editor, blanks to fill in, secrets, folders. Run here, in all panes, or on many servers, with results side by side, equal answers grouped and differences marked.

**History:** by day, with commands, connections and recordings. Search, Run again, Save. The replay player keeps its timeline and GIF export.

**Keys:** your keys and trusted servers. Create, import, install on a server, certificates, security keys.

**Settings:** a full page with its own list and search; changes apply at once.
- General: start-up, tray, language, Explorer and command line, workspaces, quick terminal.
- Appearance: themes as live previews, own theme, contrast, spacing, motion, menu or top tabs.
- Terminal: font, size, cursor, command box, copy and paste, shells, scrollback, all beside a live sample.
- Files, Keyboard (press a key to change it, clashes shown), History.
- Security: password, Windows Hello, auto-lock, activity log.
- Backup and sync, Profiles, About and updates.

**First start, Unlock and profiles:** three calm steps, or "Just give me a terminal". Unlock shows one field, Windows Hello and what is still running. The profile picker and switcher match.

**Other windows:** pulled-out terminal, quick terminal, full screen, update notice, tray menu, app icon and installer pictures.

## 6. Phases (small one-line commits, no co-author, nothing pushed)
0. **Baseline:** branch, start the test copy, run every test, photograph every screen as it is now, list all bugs found. Extend the mockup with the screens not drawn yet.
1. **Foundation:** new theme maths and themes, fonts, icons, spacing, shadows, motion, moving old settings over.
2. **Parts:** buttons, fields, menus, selects, switches, dialogs, panels, tables, messages, tooltips, plus a hidden page showing every part in every state.
3. **Frame:** side menu, open terminals, title bar, search, narrow windows.
4. **Home:** table, details, new and edit connection, import.
5. **Connecting and terminal look:** ring, cards, header, finished commands, find, splits, all states.
6. **Command box**, on its own so it can be switched off or taken back safely.
7. **Files and transfers.**
8. **Tunnels, Commands, run on many servers.**
9. **History, replay, Keys.**
10. **Settings and the theme maker.**
11. **First start, Unlock, profiles, other windows, icon.**
12. **Clean-up:** delete old styles, themes, icons and unused code; update the docs and screenshots.
13. **Bug hunt:** use the whole app like a person would, fix everything found, repeat until a full pass finds nothing.
14. **Release check:** release build, speed, installer. I put the `.exe` in Downloads for you to try.

## 7. Testing (every phase must pass before the next)
- **Screenshots I look at myself:** every screen in light and dark; wide, normal and smallest window; empty, full, loading and error; long names and 188 servers. All six themes on the main screens.
- **Real use:** real mouse and keyboard in the running app, against a local test SSH server. Never against your real servers.
- **Every feature** in today's end-to-end suite, updated to the new screens, plus the gaps it has: first start, profiles, settings search.
- **Terminal safety:** vim, htop, tmux, Claude Code, big output, Hindi and emoji, bash, zsh, fish, PowerShell and cmd, resizing and reconnecting.
- **Reading and keyboard:** text contrast at least 4.5:1, everything reachable by keyboard, 125% and 150% Windows scaling.
- **Speed:** start-up, typing delay, scrolling and memory no worse than today; startup code stays under 200 KB.
- **Each phase:** type check, lint, unit tests, Rust tests. A bug gets a test, then its fix.
- **What I can't promise:** "zero bugs" can't be proven. The bar is no known bugs left, with anything I couldn't test listed honestly.

## 8. Needs you at the end
- Touch Windows Hello and a security key once, and try a real server.
- Push, publish the first release, and sign the installer.
- Translation: German stays marked as partial; new text is English first.
