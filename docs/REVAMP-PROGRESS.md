# Revamp progress

What is built from [REVAMP-PLAN.md](REVAMP-PLAN.md) and [RELEASE-ISSUES.md](RELEASE-ISSUES.md). `[x]` done and checked, `[~]` partly, `[ ]` not started.

## Phase 0: safe to release
- [x] F1–F3 search highlighting; #1–#7, #12–#18, #21, #22, #26, #28, #29, #31, #32, #35–#38
- [x] #8 formatting, one command per CI step, explained advisory exceptions (needs a push to see CI green)
- [ ] #9 release, #10 signing: need the owner

## Phase 1: foundation
- [x] Hopsh Dark and Light, high contrast, colour-blind, 12 ports, match system; shared controls; motion

## Phase 2: shell and tabs
- [x] Sidebar, pages, status bar, tab strip, tab menu, pane headers, swap and move
- [x] Detach: a real window follows the pointer; attach shows a gap; Undo; one-tab windows join by title bar
- [x] Snap layouts on Maximize
- [x] A card on each tab with its title, folder and time connected; address and text encoding in the status bar
- [x] Panel overlays the terminal under 900 px (#23)

## Phase 3: terminal
- [x] Right-click menu, keyboard selection, jump to latest, marks for matches and failures, kitty keys
- [x] Search: one command, other terminals, recent searches (memory only), readable toggles
- [x] Host key, reconnect, ended and failed states; Production in the status bar; "Waiting for the shell"
- [x] Shell integration offered on SSH hosts (bash, zsh, PowerShell), typed out of sight
- [x] Installed fonts, pictures (Sixel, iTerm2), selection bar, screen reader mode
- [x] Shell profiles, text after a restart (encrypted), "Open in Hopsh", `hopsh ssh web-01`
- Pictures from *local* Windows shells are dropped by Windows' console layer; over SSH they show

## Phase 4: hosts
- [x] One box to search or connect, filters, details panel, sorting, drag into groups, bulk bar
- [x] Editor: basics and four closed sections, paste an ssh command, Test, per-host colours, start command, keep-alive, encoding, agent
- [x] Import in three steps with review, duplicates and Undo (#19)
- [x] Command palette: tabs, recent hosts, suggestions, host actions

## Phase 5: files
- [x] One page, Browse or Transfer view: range and box selection, keyboard, type to jump, right-click menu, history, saved folders (#17, #30)
- [x] Names that are taken are asked about once, before anything moves, with both files' size and date
- [x] Preview, permissions as checkboxes, delete that asks for the name on production, move with Undo
- [x] Editing on this computer: see what changed on both sides before choosing; each copy of Hopsh keeps its own files (#39)
- [x] Transfers continue only from their own bytes, and a cancelled upload leaves nothing behind
- [x] A dead SFTP session reopens; one slow server no longer holds up the others
- [x] Compare the two folders of the Transfer view and copy what is new or newer; copies keep the time of their original
- [x] Columns that can be dragged wider or narrower
- [x] Drag files and folders from a server straight into Explorer (tried with a real mouse)

## Phase 6: everything else
- [x] Tunnels: cards that read as sentences, a form that asks what you want to do, who has a busy port, back by itself after a drop, Undo
- [x] Snippets: list and editor side by side, coloured blanks, remembered values, run in this pane, all panes or hosts, secrets apart, `;;` picker in the terminal
- [x] Command marks stay on their command after a split or resize on Windows servers
- [x] History by day with filters, optional Ctrl+R search over every host, player with command marks and GIF export
- [x] Keys: your keys and trusted servers apart, create with a name only, install on a server from the key, trusted servers searchable
- [x] Run on hosts: hosts by group, command editor, table that opens to full output, equal answers together with the differences marked, try the failed ones again
- [x] Broadcast: banner with the count, each pane joins or leaves, production left out until added by hand

## Phase 7: first and last impressions
- [x] Settings as a full page, one section at a time, search over all of them, About with a problem report you read first
- [x] First run in three steps, or "Just give me a terminal" with no vault until something is saved
- [x] Unlock with Windows Hello, sessions still running, a local terminal while locked (the Hello prompt itself needs a person to try)
- [x] Audit log in sentences under Security
- [x] Profiles open in a window of their own (a second copy of Hopsh with a lock per profile)
- [x] Quick terminal: drops down on the screen the pointer is on, keeps its height and tabs, can hide when another app is clicked
- [x] Full screen edge delay and first-time hint, update dot and quiet toast

## Phase 8: stand out
- [x] Suggestions while typing, from history, snippets and folders
- [x] Quick fixes: the right command is offered after a known mistake, typed but never run
- [x] Production: a dangerous command asks first, and the focus is on "Don't run"
- [x] Named workspaces that also start tunnels and open a folder on a server
- [x] Server glance: processor, memory and disks in a host's details
- [x] Session timeline: jump through a recording by command
- [x] Hosts of `~/.ssh/config` read live, with jump hosts and key passphrases
- [x] Security keys (`id_ed25519_sk`) through Windows' own window (the touch itself needs a person with a key)
- [x] Port knocking, wake-on-LAN, and work that survives a drop with `tmux` or `screen`
- [x] Start with under half the JavaScript it had: pages, icons and the terminal load when needed (#41)
- [x] Release build checked: security rules, pictures, every page, and the speed targets of §3.5
- Sharing a session needs a server; left for later, as planned
