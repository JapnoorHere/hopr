# Hopsh: colour, themes and life

The layout stays. What was too serious: black buttons, washed-out blues, every server in the same beige, and little that answers the pointer. The old Hopsh had one vivid colour on warm surfaces. Bring that back, without gradients or a gamey look.

## 1. Tone
- Main buttons, the selected page and switches take the theme's vivid colour instead of black, white or pastel.
- Hopsh stays blue, but brighter. Light pages get a faint tint of paper instead of plain white in the warmer themes.
- Each server gets its own colour from its name, unless its group already gives it one.

## 2. Themes, each in light and dark
- From the old Hopsh: Ember (orange on warm charcoal), Moss (lime on deep green), Tide (teal on deep sea).
- Ours: Hopsh (blue), Plum (violet), Blush (pink), Graphite (the quiet black and white one).
- Loved by developers, with their published colours: Rosé Pine, Catppuccin, Tokyo Night, Kanagawa, Gruvbox, Everforest, Nord.
- Each colours the whole app and the terminal. Looks saved in an older Hopsh move to the matching theme.
- Every theme is tested for readable text, also with more contrast, black, and colour-blind colours.

## 3. Interaction
- Changing the theme spreads across the window from where you clicked.
- Menu icons, action buttons, server rows and theme cards respond to the pointer and to a press; short and calm.
- The arrow of the search box lights up as soon as there is something to open.
- Everything respects the Motion setting.

## 4. Choosing a theme
- Settings > Appearance: two groups (Hopsh, Well known), bigger previews in the real colours.
- The first start shows the same themes; the command palette lists them too.

## 5. Checks
- Screenshots of every theme in light and dark, of the main pages, and at the smallest window.
- All unit tests, the full app test, size limits, new pictures for the README, a new installer.

## 6. Fine details
- Highlights of neighbours never touch: a gap between menu items, open terminals, lists, menus and settings.
- A measuring script goes through every page and reports touching highlights, uneven gaps, icons off centre, clipped text and targets that are too small. Fix what it finds, then look at each page by eye.

## 7. Switching profiles
- Cause of the blank screen: a switch reloads the page, and the new page is empty until all code is there.
- The page that arrives draws the same "Opening" screen first thing: the profile's picture and name in its own colours. It fades only when the profile is ready to use, never on a half-built page.
- One switch at a time: a second click or number key does nothing. If a switch fails halfway, Hopsh shows the profile that is really open.
- Test: the picker at start and from the menu, mouse, number and arrow keys, with terminals open, locked and remembered vaults, new, edited and deleted profiles, small windows. Photograph every 50 ms of a switch: no blank frame.

## 8. Quick terminal
- It opens as a small window in the middle of the screen the pointer is on (900 x 540), and remembers the size it is given. Dropping down from the top edge stays as a choice in Settings.
- The same side menu as Hopsh: new terminal (and which shell), the open terminals, then Open Hopsh and Settings. It folds to pictures, by itself in a narrow window.
- The terminal sits on the same sheet as in Hopsh, with its name, splitting and the window's buttons on top.
- It follows the choices made for Hopsh: menu on the right, or tabs on top. Full screen keeps the tabs in the bar that comes down.
- Test: both ways to open, size remembered, several terminals, folded, narrow, locked, Settings, full screen, light and dark.
