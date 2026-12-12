# The calm green look: what the video shows, and the plan

The reference is a 31 s recording of a website. Only its feel, colours, type and motion are used. Hopsh's screens, navigation and flows stay as they are.

## Phase 0: what the frames show
- **Frame and sheet:** `#F3F3F0` frame, `#FFFFFF` sheet with about 24 px corners and a 9 px gap. No outline and no shadow. Cards `#F3F3F0`, about 20 px corners, 7 px apart.
- **Type:** Outfit, regular weight. Headings tight. Big numbers with a small muted unit beside their foot.
- **Fill, sampled:** lime `#CCF19E` to `#C1ED94` at the top left, `#8EE2A1` body, `#C6F2CB` light spot in the middle, `#5CC981` at the bottom right. Black text on all of it.
- **Dark panel:** `#121212`, glow about `#1F412E` in the middle, thin green line drawing.
- **List row (0.85 to 1.35 s):** the picture turns black at once; old detail fades in 100 ms; rows slide in about 200 ms; number fades in with the slide; the bar comes last, 100 ms later. About 450 ms in all.
- **Panel (4.8 to 6.5 s):** chip, then the title letter by letter from blurred to sharp (about 600 ms), then the paragraph the same way, then cards 100 ms apart, rising about 8 px.
- **Slide to confirm (7.25 to 8.1 s):** the fill follows the knob; cards start 170 ms apart; the arrow becomes a tick and the words change at the end.
- **Handles (9 to 10.5 s):** the fill, number, label and bar all change together with the pointer.
- **Scrubber (12.9 to 14.2 s):** passed ticks turn dark one by one; the knob is a white ring until the end, then black with a tick.
- **Step panels (19.8 to 21.8 s):** widths change in about 330 ms, ease in and out; the drawing starts when they have settled.
- **Dark panel (23.5 to 26 s):** lines draw clockwise in 700 ms, words turn white behind a green edge in 650 ms while the glow fades in; the button turns lime in about 150 ms.

### Where the frames differ from the notes
- "Too high" stays green and only its label changes. Only "too low" turns grey.
- A vertical handle and the scrubber knob are white with a black ring while moving, and black only when they have arrived. The slide-to-confirm knob is black throughout.
- The green edge takes as long as what it goes with: 0.65 s on the dark panel, 0.85 s with the slider, 1.4 s with the scrubber.
- The ring at the pointer and the slow zoom belong to the recording, not to the design. They are not copied.

## What goes where in Hopsh
| In the video | In Hopsh |
|---|---|
| Frame, sheet, cards | Side menu and window edge, the page, every `.panel` and card |
| Round letter picture, black when selected | Server, profile and terminal pictures |
| Selected row | Side menu, server rows, open terminals, lists |
| Chip and two-tone title | First-run steps, unlock, profile picker, empty pages |
| Letters from blurred to sharp, green edge | The same screens, once each time Hopsh starts |
| Rising fill, counting number, changing label | "Right now" on a server (processor, memory, disk) |
| Fill behind the knob, tick at the end | Connecting, file transfers |
| Slide to confirm | The "Are you sure?" bar for things that can't be undone |
| Handles and scrubber | Settings sliders, replaying a recording |
| Grey card beside green card, small badge | Tunnels (stopped, running), theme cards |
| Ring around the plus | Round icon buttons that open something |
| Black pill, lime on dark | Main buttons |
| Dark panel, glow, line drawing | Dark theme of first run, unlock and empty pages |

## Small layout changes
- The page's corners go from 14 to 24 px, cards to 20, menus to 16, fields to 14.
- Cards beside each other are 8 px apart. Panels have 24 px inside.
- Server pictures are round instead of rounded squares.
- Large page titles are lighter and tighter. Nothing moves to another place.
- A server's processor, memory and disk are three cards that fill, where there were three bars.
- Connecting shows this computer, the server and the line between them (`ConnectPath`). The server fills as real steps finish, and the terminal opens out of it. A changed key and a failure turn it red.
- Bars above file lists are 38 px high. The bar for several chosen servers wraps when it is narrow.
- Dialogs all have 28 px inside and a 22 px title.

## Rules
- The terminal stays plain: no blur, fill or movement behind or on its text.
- Everyday actions finish within 150 to 220 ms and never wait. Long reveals only on first run, unlock, the profile picker and empty pages.
- One set of tokens. A theme only changes values. Everything is checked for contrast, in every theme.
- `#9E9E9E` is too faint to read as small text on white (2.7 to 1). It is kept in spirit for large words only, a little darker (3 to 1); small muted text stays at 5 to 1.
- Reduced motion keeps short fades. Effects stop while the window is hidden.

## Phases
1. **Tokens.** Files: `lib/design/*`, icons. The new theme named Hopsh is the default, light and dark, following Windows. The blue it replaces stays as "Azure". Test: contrast of all themes. Risk: a theme that turns unreadable, caught by the tests.
2. **Controls and surfaces.** Files: `app.css`, `lib/ui/*`, page styles. Test: a picture of every screen in light, dark and each theme.
3. **Hover, press, selection.** Files: `app.css`, `lib/motion.ts`, side menu, rows, tabs. Test: frames of each motion.
4. **Reveals, connecting, loading, empty pages.** Files: first run, unlock, picker, connect card, tunnels, transfers. Risk: getting in the way of typing, so fields take focus at once.
5. **Polish.** Small windows, keyboard, reduced motion, speed, full test, installer.
