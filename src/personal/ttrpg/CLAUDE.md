# Tavrn

A battle map app. Tavrn is its name, wherever people see it, `/tavrn` its address and `ttrpg` its
folder. `TODO.md` is what is left to build, `PLAN.md` the rules and reasons the code does not show:
read the part you are changing first. The `feature` skill is how an item gets built. Say GM, never DM or D&D.

## Look and feel

Every feature, fix or quality-of-life change follows these, without being asked.

- **Simple and readable first.** Fewer things on screen, clear text, nothing decorative that makes
  something harder to read.
- **Indie fantasy, hand-made.** Not generic or AI-looking. No AI art: art is human-made, textures are
  CSS, SVG noise or images baked from noise.
- **Copy is short.** Labels, tooltips and hints say in a few words what a control does. No tooltip
  where the label already says it. No side notes about what a control leaves alone. No em dashes.
- **No undo hints**, like "Ctrl+Z brings it back", in a tooltip or toast.
- **Nested corners.** In Modern, a rounded thing tight inside another: outer radius = inner radius + padding +
  border, the inner one 8px or more.
- **Cut paper.** Tavrn's corners, cards, fields and headings come from the tokens at the top of
  `styles/ttrpg.css`, with their Tavrn values in `styles/tavrn.css`. A radius is
  `calc(12px * var(--ttrpg-round))`, a pill `var(--ttrpg-pill)`, and a circle also says
  `corner-shape: round`. A card or tile takes `--ttrpg-card` and its shadow, a field
  `--ttrpg-well` and `--ttrpg-sunk`. The heading font never takes an outline, also not in a big title.
- **Centred.** Icons, text, badges and controls sit on one middle line in every button, row, chip
  and input.
- **Smooth.** Nothing pops in or snaps shut. Use the shared eases and durations, never a new one.
  That covers panels and everything inside them: switching a tab, or picking a choice that shows
  or hides part of a panel, glides with `Fold`, never a bare `{open && ...}`. A hint whose text
  changes fades in afresh. When a panel or pop-out opens where another is open, the other closes
  first or alongside. Respect `prefers-reduced-motion`.
- **Cards of rows.** Every panel, form and list looks like the settings: a small heading over a
  soft well, one row per setting with a muted icon glyph, its name, a short hint under it where
  the name is not enough, and its control on the right or under it. Icons are plain glyphs in the
  muted ink, never coloured tiles. A mode pick, like Draw or Eraser, sits above the card. Cards do
  not stack: in an opened row they go flat.
- **One solid button.** A panel has one, `ttrpg-segment--confirm`, for what the panel is for, like Roll
  or Save. A picked tab takes `--ttrpg-tab`, never the accent, so it does not compete.
- **Everything fits.** No horizontal scroll, ever. Nothing squeezed, clipped or cut: a row too
  narrow for its control stacks it under the name, and a hover never lifts out of a scrolling
  panel. A list that drops open, like `Dropdown`, floats over the panel and never moves or grows
  it. Check a phone at 375px wide too.
- **Every style and theme.** Check Tavrn and Modern, Dark and Light. What needs signing in or a
  live table is tried with `npm run test:tavrn`, never with the user's own account, see `README.md`.

## Shared pieces

Reuse these instead of writing a new one. A new kind of panel, message, loader or motion goes
into the shared piece, not beside it.

- **Messages:** `notify`, `fail` and `explain` in `services/notify.ts`, for every error, warning
  and confirmation.
- **Toasts:** `ToastHost` and `Toasts` in `components/Feedback.tsx`.
- **Waiting:** `Loading` and `Spinner` in `components/Feedback.tsx`, and `Opening` for a whole page that waits on
  the connection.
- **Panels:** `Popover` in `components/Popover.tsx`, and the single `panel` state in
  `components/MapEditor.tsx`, so one panel per spot is open. A tool's pop-out above the dock,
  like Draw or Reveal, is a `ttrpg-pop__panel` with a heading, small subheads and a
  `ttrpg-pop__hint`, and opening it closes the dock panel through `pickPlayTool`. A press beside
  a panel closes it with `usePressOutside` in `components/useKeys.ts`.
- **Tucked away controls:** `Drawer` in `components/Drawer.tsx`, a button whose pop-out holds the
  rarer ones, like the GM dock's Table and the edit rail's groups.
- **A player's bar:** `TabBar` in `components/TabBar.tsx`, Map, Dice, Chat and Me, on a phone and
  in the Player view in the GM's own window. The map tool picked shows its own choices, and
  Map, which always says Map, brings the tools back. The table screen has none, only the map.
- **Edit and the GM view on a phone:** `ToolRail` and `PlayDock` are a bar at the bottom, a `ttrpg-rail`, and
  what it opens a sheet above it in the same column. A new tool panel is a `ttrpg-properties` and a new GM
  panel a `ttrpg-dock-panel`, which makes it one. A few tiles on the bar are a `Strip` in `Drawer.tsx`.
  Its solid button goes in a `ttrpg-pinned`, which keeps it in sight while the rest scrolls.
- **Dragging by touch:** `useTouchDrag` in `components/useTouchDrag.ts` lets a finger drag every
  `draggable` tile in the editor, so a new library only handles the browser's own drag events.
- **Placing by touch:** a map tool with `precise`, `taps` or `pin` in `map/tools.ts` gets the magnifier over
  the finger, and `ShapeBar` in `components/ShapeBar.tsx` holds its buttons on the map.
- **Settings:** `SettingGroup`, `SettingRow` and `SwitchRow` in `components/SettingGroup.tsx`,
  named cards of rows, each with an icon and a short hint under its name rather than a tooltip.
  Every form and panel uses them, `field` for a text box and `Slider` in `FogPanel.tsx` for a
  slider. A list is a `ttrpg-rows`, which takes the same card look. With `folds` a group folds by its
  title and stays as it was left, as on a player's Me page and under This screen.
- **What may break:** `Failsafe` in `components/Failsafe.tsx`, so it does not take the page with it.
- **Home page cards:** `Card` in `components/Card.tsx`, whose title folds it, with a short note
  beside the title for when it is folded. It stays as it was left. The owner's tools sit together
  in one Admin card.
- **A few lines of text:** `ttrpg-group__text`, a text area straight in a settings card, as in
  `components/Report.tsx`.
- **Picking from a list:** `Dropdown` in `components/Dropdown.tsx`, never a native select, whose
  list cannot take the app's look.
- **Numbers:** `StatBox` in `components/StatBox.tsx`, a number as a box on a sheet, in
  `ttrpg-stat-boxes`, for a character's and a token's numbers. Every whole number is typed in a
  `NumberField`, which has a minus and a plus on a touch screen. A bonus is `signed`, to read as +3.
- **Tabs and folding parts:** `Fold` in `components/Fold.tsx`, one per tab or per part that comes
  and goes. Tabs that must keep one height crossfade in `ttrpg-panes`, as `RowEditor` does.
- **A form in place of a row or button:** `Swap` in `components/Swap.tsx`.
- **Rows that come and go:** `ttrpg-glides` on each `li`, in a list that stays on the page when empty.
  Rows that come with their list stand still, so show the list only once its rows are loaded.
- **Leaving:** `useLeaving` and its `popsIn` list in `components/Shell.tsx`.
- **Asking first:** `confirmAction` in `services/confirm.ts`, shown by `ConfirmHost` in
  `components/Confirm.tsx`.
- **A token in a panel or list:** `TokenFace` and `TokenName`, with a paw for a companion, in
  `components/TokenPicture.tsx`, with `PicturePicker`, `StickOutRow` and `usePicture` to pick its picture
  and `PicturePlacer`, the pop-up that places it.
- **Colours:** `RingPicker` in `components/RingPicker.tsx`.
- **Folding rows:** `RowEditor` in `components/RowEditor.tsx` with `useOpenRow` in
  `components/useOpenRow.ts`.
- **Motion:** `--ttrpg-quick`, `--ttrpg-swift`, `--ttrpg-slow`, `--ttrpg-ease`, `--ttrpg-ease-both`,
  `--ttrpg-lift`, `--ttrpg-pop` and the shared keyframes in `styles/ttrpg.css`.
- **Remembering:** `useStored` in `components/useStored.ts`, for state the browser keeps, like a
  folded card or paused music.
- **Picking targets:** `useTargets` in `components/useTargets.ts`, for the GM and players alike.
- **Table settings:** a new one goes in `TableSettings` in `types.ts`, its validator in
  `convex/schema.ts`, its default in `content/tableSettings.ts` and its row in `components/TableRules.tsx`.
- **Lazy modules:** `useModule` in `components/useModule.ts`.

## Code

- Senior engineer standard: one shared piece over duplicates, and a pattern only where it removes
  code or confusion. Simplicity and readability win over pattern count.
- The repo's `CLAUDE.md` and the `house-style` skill apply too.
