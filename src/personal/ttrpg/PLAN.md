# TTRPG: plan

TTRPG is a battle map app for running tabletop RPG sessions at the table, at `/ttrpg` on the
portfolio. It is not tied to one game: the rules it needs (5 ft cells, 5 and 10 diagonals) are
shared by the common systems. Think Roll20's map, with less clutter and built for one setup: a big screen lying on the table, and
everyone's phone as their controller.

This file is the spec, with everything built. What is still to do is in [TODO.md](TODO.md). [README.md](README.md) holds the routes and the one-time setup.

---

## 1. The idea in one minute

- A **Game Master (GM)** signs in and builds a **session**: a set of **scenarios**, one battle map
  each (the tavern, the road, the crypt).
- Each scenario gets a background picture, a square or hex grid, props such as trees and rocks,
  **walls** that block sight and movement, and a **spawn point**.
- The GM sets a password and presses **Start**, which plays in a copy (71). The laptop shows the **GM view**, and the big
  screen on the table the **Player view**, in a window of its own (see 12). A button shows a big
  **QR code**.
- Players scan it, type the password, enter a character name and add a picture. Their round
  token appears around the spawn point.
- On their phone, a player **drags a path** from their token. The app counts the feet as they go.
  When they let go, they choose **Move** or **Cancel**. The token walks the path on every screen.
- **Fog of war** is shared. What one player sees, everyone sees, and what has been seen stays
  uncovered (dimmed) after they walk away.

---

## 2. Who uses it, and on what

| Who         | Device                             | Signed in how                 | Can do                                                 |
| ----------- | ---------------------------------- | ----------------------------- | ------------------------------------------------------ |
| Owner (you) | Any                                | Discord                       | Everything a host can, plus approve other GMs as hosts |
| Host (a GM) | Laptop, and a screen for the table | Discord (see 6)               | Edit mode: build sessions. Play mode: run them         |
| Player      | Phone                              | No account (anonymous, see 6) | Join with the password, move own token, measure        |

There is no separate table app. The GM runs the session from the **GM view**, with every number
and control, and shows the players the **Player view** on any screen they can see: the map **as
the players see it**, fog included and nothing they may not see. See 12.

---

## 3. Look and feel

Roll20 is the reference for **what** a battle map does, not for how it looks. Its UI feels dated
and crowded: grey toolbars, tiny icons, panels everywhere. This one should look like it belongs
on your portfolio.

### Your style, carried over

- **Colours:** the portfolio tokens from `src/styles/index.css`. Warm off-black `#1e1d1f` for
  panels, cream `#fcf8ec` for text, purple `#683c9b` as the accent (selection, active tool, own
  token ring), green `#1e5631` for confirm actions such as **Move**. Copied into `ttrpg.css` as
  `--ttrpg-*` variables, not imported, so the portfolio's stylesheet stays out of the app.
- **Fonts:** Onest for the UI, JetBrains Mono for numbers (feet, grid size), both already
  installed.
- **Dark by default.** It is used at a table, often in dim light, and the map is the bright thing
  on screen. Each screen can pick a light theme and its own accent, see 12, item 22.

### The map comes first

- The canvas fills the whole screen, edge to edge. Every panel **floats** over it: rounded,
  slightly translucent off-black with a backdrop blur, a soft shadow, no hard borders.
- In edit mode: one slim tool rail on the left, the scenario list on the right, the properties
  of the selected thing in a small panel that appears only when something is selected.
- In play mode: almost nothing. One small toolbar that fades out after a few seconds without
  the mouse, so the screen shows just the map.
- Big, clear icons (Font Awesome, already installed) with a tooltip and a keyboard shortcut,
  like V select, W walls, P props, M measure, Q QR code.

### On the map

- **Tokens:** round portraits with a coloured ring, a soft drop shadow, and the name in a small
  pill underneath. The own token on a phone gets a slow pulsing ring.
- **Grid:** thin and subtle by default, so it supports the art instead of fighting it.
- **Path drawing:** a smooth line in the accent colour through the cell centres, a dot per step,
  and a floating pill at the finger with the feet, like `25 ft`, turning red past the speed.
- **Walk animation:** the token glides with easing and a small bob per step, never teleports.
- **Fog:** smoky and soft, see 8.

### Phones

- Built for one hand: the controls sit at the bottom, in thumb reach.
- The Move and Cancel choice is a bottom sheet with two big buttons.
- Short haptic tick per cell while drawing a path (`navigator.vibrate`, where the phone supports
  it), and fitting haptics for every other player interaction on a phone.
- The join flow is three short, friendly screens (password, name, picture), not one long form.

### Motion

Short and soft: panels slide and fade in about 150 ms, tokens ease, fog fades in. All of it
turned off for people with `prefers-reduced-motion`.

---

## 4. Where it lives in the repo

It follows the personal-app rules in `CLAUDE.md`, exactly like `src/personal/skylanders/`:
own folder, lazy routes, the backend loaded with a dynamic `import()`, `noindex`, not linked from
the portfolio.

```
convex.json               Points the Convex CLI at src/personal/ttrpg/convex/
src/personal/ttrpg/
  PLAN.md                 This file
  README.md               Routes and the one-time Convex and Discord setup
  types.ts                Scenario, Grid, Wall, Prop, Token, Store
  pages/
    Dashboard.tsx         /ttrpg           Sign in, list of sessions, new session
    Editor.tsx            /ttrpg/edit      The battle map editor, with edit and play mode
    Join.tsx              /ttrpg/join      The phone view, password, character, controls
  map/                    The engine, plain TypeScript, no React in here
    camera.ts             Pan and zoom, screen to world and back
    geometry.ts           Segment crossing, distances
    grid.ts               Square and hex math: cell of a point, neighbours, distance
    path.ts               Turning a finger drag into a path of cells, feet counting
    visibility.ts         Line of sight polygon from walls
    fog.ts                Explored mask, drawing the fog layer
    spawn.ts              Free spots around the spawn point
    render.ts             Draws every layer onto the canvas
    view.ts               Owns the canvas: resizing, gestures, drawing on the next frame
    uvtt.ts               Turns a .dd2vtt file into a scenario
    tools.ts              The edit tools: walls, erase, doors, spawn, grid alignment, props,
                          and the ruler
    props.ts              Prop sizing, hit testing, handles and snapping
    size.ts               Creature sizes: footprints, anchors, squeezing past walls
    walk.ts               The walk animation along a confirmed path
    map.check.ts          Assert-based self check, run with `node`
  components/             Shell (the frame of every page), MapCanvas (mounts map/view.ts),
                          MapEditor (the editor, for the demo and saved sessions), ToolRail,
                          ScenarioList, GridPanel, useHistory (undo and redo), move sheet,
                          and the Convex side: Backend (the provider), Account, SessionList,
                          HostList, SessionEditor
  content/scenarios.ts    The demo map and a blank one, no picture, no network
  convex/                 The backend, deployed with the Convex CLI, see 5
    schema.ts             The tables, and the scenario validator
    auth.ts, auth.config.ts, http.ts   Discord sign in (Convex Auth)
    access.ts             Who may do what: signed in, host, owner, own session
    hosts.ts              Ask to host, approve, decline, remove
    sessions.ts           List, create, rename, delete, load, autosave
    play.ts               Start, continue, close, freeze, switch maps, join, tokens and moves
    copies.ts             Copying maps from one session into another
    pictures.ts           Upload addresses, map pictures, the prop library
    _generated/           Written by `npx convex dev`, committed, not linted
  services/
    config.ts             The Convex address, not secret
    backend.ts            The Convex client and the store for a saved session, only ever
                          dynamically imported
    demo.ts               The store behind ?demo, pictures in the tab, nothing saved
    images.ts             Resize and convert uploads to WebP in the browser
  styles/ttrpg.css
```

### Built like the rest of the project

The Skylanders app and the clean-up passes over the repo settled how things are done here. This
app follows the same patterns rather than inventing new ones:

- **The backend stays out of the bundle.** Everything that touches Convex (`services/backend.ts`
  and the components that use its hooks) is only reached through a module-level `loadAccount()`
  or `loadSession()` with a dynamic `import()` in the pages, like `loadDb()` on the Skylanders
  page. The demo and the prerender never load it.
- **A demo mode.** `?demo` gives the editor `services/demo.ts` instead of the Convex store, both
  implementing `Store` from `types.ts`, like `skylanders/services/demo.ts`. It doubled as the
  way to build phases 1, 3, 5 and 6 before any backend existed, and lets anyone try the app
  without an account.
- **React Compiler rules** from `CLAUDE.md`: no `useCallback`, `useMemo` or `memo`, derived values
  computed during render, effects only for the outside world (the canvas, autosave, pointer
  events, timers), browser state through `useSyncExternalStore` like
  `shared/hooks/useMediaQuery.ts`. No `?.`, `??` or ternaries inside `try/catch`.
- **Prerender safe.** `window`, `document` and the canvas are only touched in effects and
  handlers. The `map/` engine is plain TypeScript, so it never runs during the prerender.
- **React 19 form actions** (`useActionState`) for forms, like the new session form and later
  the password and character forms, like `skylanders/components/PasswordForm.tsx`, with the
  password field left uncontrolled so password managers keep working.
- **Scoped styles.** One `styles/ttrpg.css`, everything under `.ttrpg`, tokens as `--ttrpg-*`,
  imported by the pages themselves.
- **House style** for every file: Allman braces, the import groups, comments that say why, no em
  dashes. `npm run format`, `lint`, `typecheck` and `build` clean at the end of each phase.
- **No git writes by Claude.** Each feature is built in its own session and ends with a suggested
  commit message, in the repo's `feat(ttrpg): ...` form, and you commit.

### Routes and GitHub Pages

GitHub Pages only serves files that exist. Every route is prerendered by vite-react-ssg, so
`/ttrpg/join` is a real file, but `/ttrpg/join/abc123` would not be and would land on the 404 page.
So the session id goes in the **query string**, the same trick `?demo` uses on the Skylanders
page:

- `/ttrpg/edit?s=<sessionId>` (edit and play mode)
- `/ttrpg/join?s=<sessionId>` (what the QR code holds)

Three lazy routes in `src/routes.tsx`. The join page is the one phones load, so it should stay the
lightest: no editor code in its chunk.

---

## 5. Backend: Convex, free plan

Convex, the same backend as Void Guild, on the free plan: no credit card, no pausing when unused,
and hard limits instead of a bill (past them, writes fail until the next month). Firebase was
the first plan, but its file storage and server code both need the paid Blaze plan.

| Need                       | Convex piece                                 | Notes                                      |
| -------------------------- | -------------------------------------------- | ------------------------------------------ |
| GM accounts                | Convex Auth, Discord provider                | Runs on Convex itself, no second server    |
| Sessions, maps, tokens     | Tables, with live queries for play (phase 4) | 0.5 GB on the free plan                    |
| Background and prop images | File storage                                 | 1 GB, WebP, maps 3072 px and props 1024 px |
| Player pictures            | Inside the token document (phase 4)          | 256 px WebP, about 20 KB                   |
| Passwords, who sees what   | Queries and mutations, checked on the server | `convex/access.ts`                         |

The free plan also gives 1 million function calls and 1 GB of database reads a month. A move is
**one write** when the player confirms it, not a stream of positions, and every screen animates
the walk itself from the path in that write. A whole evening is a few hundred writes.

The functions deploy separately from the site: GitHub Pages serves the pages, `npx convex
deploy` sends `convex/` to Convex when it changes, see README.md.

---

## 6. Accounts and access

### Hosts (GMs)

A **host** is anyone who may make and run sessions. The point is to share the app with fellow
GMs, so becoming one should not need the Convex dashboard.

- A GM signs in on `/ttrpg` with **Discord** (Convex Auth; the client secrets are
  environment variables of the deployment, never in the repo).
- Not a host yet? The dashboard shows **Ask to host**, which adds a row to `hostRequests`.
- **You (the owner)** see the open requests on your dashboard and press **Approve** or
  **Decline**. Approve adds a row to `hosts`. You can also remove a host later.
- The owner is the user id in the deployment's `OWNER_ID` environment variable, so nobody else
  can approve anyone.
- A host sees and edits only their own sessions; someone else's session id reads as missing.

### Players (phase 4)

- No account, no sign-up. The join page signs them in with Convex Auth's **anonymous** provider,
  which keeps them the same user on that phone, so a reload keeps their character.
- **The password is checked on the server.** Joining is a mutation that compares the password
  with the session's, which only the owner can read, and only then makes the player's token.
  Wrong passwords are counted per session: after ten in a minute it takes no tries until the
  minute is over, so guessing is too slow to matter.
- **The server keeps monsters to what players may see.** Players get the map being played,
  walls and all, since the map picture shows the whole level anyway, but only the monsters a
  player can see right now and the GM has not hidden. The dev tools show no monster the table
  does not, see `convex/sight.ts`.

### Access checks

Every query and mutation starts with one of the helpers in `convex/access.ts`:

| Helper           | Lets through                   |
| ---------------- | ------------------------------ |
| `requireUser`    | Anyone signed in               |
| `requireAccount` | Signed in with Discord         |
| `requireHost`    | The owner and approved hosts   |
| `requireOwner`   | Only `OWNER_ID`                |
| `requireSession` | A host, for a session they own |

The live queries the pages follow (`play.status`, `play.scenario`, `play.tokens`) return null
rather than fail for someone who may not see them, so a page shows a message, never a crash.

What the server checks beyond who is asking:

- **Moves.** A player walks only their own token, on the map being played, while the session
  is live and not frozen, starting at the token and never through a wall that blocks movement
  (`pathBlocked` in `map/path.ts`, the rule the view draws by). Speed is not enforced: going too
  far is the GM's call. Every move stays on the map.
- **Uploads.** Anything sent to an upload address is checked when it is registered: only
  pictures, up to 15 MB, or 512 KB for a player's token. Anything else is deleted. A token's old
  picture is deleted when it gets a new one.
- **Sizes.** Session names up to 60 characters, character names 30, passwords 50, ring colours
  `#rrggbb`, 100 maps per session, 12 players per table.

---

## 7. Data model

```
users, authAccounts, ...                Convex Auth's own tables: name, image, email
hosts                 userId, approvedAt          its existence is the permission
hostRequests          userId, requestedAt

sessions
  ownerId, name
  order: [scenarioId, ...]                  the scenarios in the editor's order
  updatedAt
  live, frozen, activeScenarioId, password  phase 4

scenarios             sessionId, scenario     one document per scenario
  scenario: {
    id, name
    width, height                           world space, the background's pixels when it has one
    background: url | null                  null is a plain floor
    grid: {
      type: 'square' | 'hex' | 'none'
      hexOrientation: 'pointy' | 'flat'
      size                                  one cell in world pixels
      offsetX, offsetY                      to line up with a grid already drawn on the image
      feetPerCell: 5
      color, opacity, visible
    }
    spawn: { x, y }
    props:   [ { id, src, x, y, width, height, rotation } ]
    walls:   [ { id, x1, y1, x2, y2, blocksSight, blocksMove, door?: { open } } ]
  }

pictures              ownerId, storageId, name, src, width, height    the prop library
sounds                ownerId, storageId, name                        the GM's quick sounds

tokens (phase 4)
  sessionId, userId                         players: their anonymous user
  kind: 'player' | 'npc'
  name, avatar (data URL), color
  scenarioId
  x, y                                      where it stands now (world pixels)
  path: [ {x, y}, ... ]                     the last walk, so every screen can animate it
  movedAt                                   a new value means "animate this path"
  speed, size, hidden

fog (phase 4)         scenario's explored mask, base64, see 8
```

A scenario is one document, so the autosave writes only the scenarios that changed, and undo
and redo stay a stack of earlier copies in the editor. A document holds 1 MB and an array 8192
items, so a map with a few thousand walls fits.

Pictures are stored once and referenced by their address, which never expires.

Fog lives in its own document, so the frequent fog writes never rewrite the scenario.

---

## 8. Fog of war

Three states:

| State       | What players see                                                         |
| ----------- | ------------------------------------------------------------------------ |
| Never seen  | Shadow: a deep, smoky dark, never flat black (see "The look" below)      |
| Seen before | The map, dimmed and slightly desaturated. NPC tokens there are not shown |
| Seen now    | Everything, NPC tokens included (unless hidden)                          |

**Seen now** is computed on every screen, every frame, from the current positions of all player
tokens: for each one, a line of sight polygon cast against the walls that block sight (the
classic angular sweep, see Red Blob Games' "2D visibility"). Sight has **no range limit**, it goes
until a wall; battle maps are small enough for that. The union of those polygons is what is lit. Because it is computed locally from positions, the fog
**slides open as a token walks**, on every screen, with no extra writes.

**Seen before** is the explored mask: a low resolution bitmap, a few samples per grid cell. A
60 by 40 cell map at 2 samples per cell is 9,600 bits, about 1.2 KB. When a walk ends, the
moving player's phone marks every sample that was lit along the path and merges it into the mask
in a transaction, so two players moving at once both count.

### The look

The fog should feel like shadow and haze, not like a black sheet with holes cut in it.

- **Smoky, not black.** The unseen area is a very dark blue-grey, with a fog texture on top: a
  tiling noise image generated once in the browser, drawn twice at different scales, both
  drifting slowly in different directions. That gives a subtle, living smoke.
- **Soft edges.** The lit and explored shapes are drawn into the fog mask with a blur
  (`ctx.filter = 'blur(...)'`), so the edge between seen and unseen fades over roughly half a
  cell instead of a hard line. The smoke also shows faintly over the explored area, so it reads
  as "remembered", not "lit".
- **Distance haze.** Sight is unlimited, but the far part of what a token sees fades a little:
  the lit area is cut out with a radial gradient around each player token, fully clear nearby
  and slightly hazy towards the far edges. Feels like looking into the distance, without
  hiding anything.
- **Reveal animation.** Newly lit areas fade in over a few hundred milliseconds instead of
  popping.

Drawing: the fog is painted on an offscreen canvas (smoke, then the explored area cut to dim,
then the lit polygons cut out with `destination-out`, all blurred) and laid over the map. It is
drawn at a lower resolution than the screen and scaled up, which makes the blur cheap and keeps
it smooth on the 4K screen.

**Fallback:** `ctx.filter` works in Chrome, Firefox and Safari 18+. On an older phone the edges
are just sharper, nothing breaks.

GM tools for fog: **Peek** (see through it for a moment), **Reveal area** (drag a box), and
**Reset fog** for a scenario.

---

## 9. The editor

A full screen canvas with a toolbar on the left and the scenario list on the right.

### Scenarios

Add, rename, duplicate, reorder, delete. Each one is its own battle map.

### Import from Dungeondraft or Dungeon Alchemist

The main way in. Both export **Universal VTT** files (`.dd2vtt`, plain JSON), and one file holds
everything a scenario needs:

| In the file                                                        | Becomes                                         |
| ------------------------------------------------------------------ | ----------------------------------------------- |
| `image` (base64 PNG)                                               | The background, converted to WebP and uploaded  |
| `resolution.pixels_per_grid`, `map_origin`, `map_size`             | A square grid lined up with the picture exactly |
| `line_of_sight`, `objects_line_of_sight` (polylines in grid units) | Walls, scaled to pixels                         |
| `portals` (position, bounds, closed)                               | Doors, see below                                |
| `lights`                                                           | Ignored for now                                 |

Drop the file on the editor (or pick it), and a new scenario appears with picture, grid and
walls done. Everything can still be edited by hand afterwards. The import is a pure function
from the JSON to a scenario, so `map.check.ts` tests it against a small sample file.

### Doors

Since the import brings doors along anyway, they are in the first version. A door is a wall with
a `door` flag. Closed, it blocks sight and movement; open, neither. Drawn as a small door icon on
the wall. The GM clicks it to open or close, in edit and in play mode. Players cannot open doors
themselves; they ask the GM, like at a real table.

### Background

**Picture** in the scenario list (or drop a picture on the editor) makes a new map from a
plain picture, for maps that do not come from Dungeondraft. Pictures, imported ones too, are
converted to WebP in the browser (at most 3072 px on the long side for a map, 1024 px for a
prop) before they go to Convex file storage, so a 20 MB PNG becomes about a megabyte.

### Grid

- Type: none, square, hex (pointy or flat).
- **Align to the picture:** many battle map images have a grid drawn on them. Line it up with
  the cell size and offset fields.
- Colour, opacity, show or hide (a hidden grid still drives snapping and movement).
- Feet per cell, 5 by default.

### Props

- **No built-in set, and no AI-made art.** The free CC0 packs are pixel art or too small for a
  4K screen, and the good painted packs (Forgotten Adventures, 2-Minute Tabletop) may be used
  but not shared in a public repo. So every GM uploads the human-made art they own into their
  own library, kept in Convex file storage for all their sessions, never in the repo.
- Drag a picture from the library onto the map, or pick it and click the map to place it. It
  lands one cell along its longest side, however big the picture; scaling it up is one drag.
- Select to move, scale from the corner handle, turn from the top handle, delete with Del.
- Snaps to the grid (cells, half-cell sizes, 15 degree turns); Alt places freely.

### Walls (the collider layer)

- Click, click, click to draw a chain of wall segments, double click or Esc to finish.
- Snaps to grid corners by default, free with Alt.
- Per wall: blocks sight, blocks movement (a window blocks movement but not sight).
- An eraser, and a toggle to hide the wall layer while dressing the map.
- **Preview fog:** drop a test token and see what it would see.

### Spawn point

Click to place. Players appear here when they join or when the scenario changes.

### Saving

Autosave a second after the last change, sending only the scenarios that changed, with a small
"Saving" or "Saved" in the corner. Closing the tab before it saved asks first. Undo and redo with
Ctrl+Z and Ctrl+Y.

---

## 10. Movement

### Drawing a path (phone, or mouse)

1. Press on your own token and drag.
2. As the finger enters a new cell, it is added to the path. Skipping cells (a fast flick) fills
   the gap with a straight line of cells. Going back onto the previous cell removes the last
   step, so you can undo by retracing.
3. A step that crosses a wall that blocks movement is refused, the path stays at the last good
   cell.
4. A label at the finger shows the running total, like **25 ft**, and turns red past the token's
   speed. It warns, it does not block; the GM rules on dashing.
5. Let go: a bottom sheet with **Move 25 ft** and **Cancel**. Ending on an occupied cell is not
   allowed.

### Creature sizes

Every token, player or monster, has a size, with the footprint the common systems use:

| Size                | Square grid | Hex grid                     |
| ------------------- | ----------- | ---------------------------- |
| Tiny, Small, Medium | 1 cell      | 1 hex                        |
| Large               | 2 by 2      | 3 hexes (a triangle)         |
| Huge                | 3 by 3      | 7 hexes (a hex and its ring) |
| Gargantuan          | 4 by 4      | 19 hexes (two rings)         |

- The picture is drawn over the whole footprint.
- A path moves the whole footprint. Each step checks every cell of it, so a Large ogre cannot
  squeeze through a one-cell gap or slide its corner through a wall.
- Occupied cells, spawn placement and the end of a path all use the full footprint.
- Sight is cast from the centre of the footprint.
- Players pick their size when they join (Medium by default) and change it under Me; the GM sets it on monsters and can
  change anyone's.

Tiny creatures share a cell in the rules; here they take one cell like Small, to keep it simple.

### Freeze

Anyone moves whenever they like, until combat. The GM then presses **Freeze**: `frozen` goes true
on the session, the rules refuse every player move, and phones show a clear "Movement paused by
the GM" banner, with path drawing disabled. The GM can still move every token, and unfreezes
when it is someone's turn or the fight is over. Turns themselves are called out at the table.

### Counting feet

- **Hex:** every step is one cell, 5 ft.
- **Square:** straight steps 5 ft. Diagonals alternate **5, 10, 5, 10**, counted over the
  whole path: the 1st, 3rd, 5th diagonal cost 5 ft, the 2nd, 4th, 6th cost 10 ft, with
  straight steps in between not resetting the count. So two diagonals and a straight step are
  20 ft. The grid panel can make every diagonal 5 ft instead, per scenario.
- **No grid:** the path is a free line, length converted to feet with `feetPerCell / size`.

### The walk

Move writes `{ x, y, path, movedAt }` to the token. Every screen sees the new `movedAt` and
animates the token along `path` at a steady pace. Fog follows along (see 8). At the end, the
mover's phone updates the explored mask.

### GM movement

In play mode the GM drags any token freely (NPCs, or a player who fell through a trap),
no confirmation, no counting.

### Measuring

A ruler tool for everyone: drag from A to B, see the distance in feet, snapped to cells on a grid
and counted with the same 5, 10 diagonal rule. Its pop-out, like Reveal's, also offers a
**circle** for an area of effect: drag from where a spell lands out to how far it reaches, from a
grid corner in whole cells. Both show on every screen while they are dragged, in the player's ring
colour or the GM's, see 12.

From or to a token off the ground, the ruler counts the height between the two ends as a third
direction on the grid: the longer of the two in feet, plus every second cell of the shorter with
the 5, 10 diagonals, nothing more with equal diagonals or on a hex grid. 20 ft across to a token
30 ft up is 40 ft. Without a grid it is a straight line through the air. See `withRise` in
`map/path.ts`.

---

## 11. Playing a session

### Starting (GM)

1. In the editor, **Start**, with a password. It copies the session, see Played sessions (71).
2. The copy goes `live` and the editor opens it in play mode on the active scenario. The Player view, for the players to look at, opens from its link, see 12.
3. Play mode asks the browser to stay awake (Screen Wake Lock API) and goes full screen
   (Fullscreen API), so the screen does not dim mid-fight.
4. **Back to edit mode** at any time to fix something mid-session (a forgotten wall). Players
   stay connected; changes show up on their phones when saved.

### Play mode

The editor tools disappear. A thin toolbar that hides itself after a few seconds without the
mouse:

- Scenario switcher (players follow, see below)
- **QR code**: a full screen overlay with a huge QR code and the short link written under it.
  The password is not in it; the GM says it out loud.
- **Freeze** player movement (see 10)
- Peek, Reveal area, Reset fog
- Open and close doors by clicking them
- Add NPC or monster token: just a name and a picture, shown round with a border like the
  players, hidden or not. Drag it, delete it. No HP or stats.
- Ruler
- **Close the table**: `live` goes false and the players go offline, their tokens stay, and phones
  wait for the GM to continue, see Played sessions (71)

The canvas renders at the screen's real pixel density, so a 4K screen is sharp.

### Joining (player)

1. Scan the QR code, `/ttrpg/join?s=<id>` opens.
2. Type the password.
3. Character name, and a picture: take a photo or pick one. It is cropped to a centred square
   and shrunk to 256 px in the browser, then shown round. A colour for the ring is picked
   automatically and can be changed.
4. The token appears at the spawn point. If that cell is taken, the nearest free cells around it
   are tried in rings, without passing through walls, with room for the token's full size.
5. The phone shows the map centred on their token, with pinch to zoom and two finger pan.

Come back on the same phone and you skip straight to step 5. A phone that forgot you, after a
closed browser or cleared data, lists the characters at the table after the password: pick yours
to take it back rather than leave it behind and make a second (`play.rejoin`).

### Switching scenario

The GM picks another scenario (the next level). Every screen follows, and **each player goes back
where they stood on it**, or to its spawn point the first time. A spot taken since, walled in or off
the map counts as the first time, and a summon new to the map comes beside its owner. The server
places everyone in one write (`arrivalSpots` in `map/spawn.ts`, the spots kept in `tokens.stood`), so
two phones never race for the same cell, and a new grid carries the kept spots along. NPC tokens
belong to their scenario and stay where they were. The demo's test players do the same.

---

## 12. Next, after the first version

The first version is built. This is what comes after it, agreed after the first sessions on dev.
Like the rest of the app, the server only sends a screen what it may show: numbers a player may
not see never reach their phone, the same rule as hidden monsters in 6.

### 1. GM view and Player view

Play mode splits in two: one view to run the session from, and one to show the players without
giving anything away.

- The top bar reads **Edit | GM view | Player view**.
- **Player view** is the session as the players may see it: fog as they see it, damage states
  without numbers, no hidden monsters, no initiative order, no stat blocks. A plain click shows it
  in the editor's tab; being a link, Ctrl+click or a middle click opens it in a window of its own,
  the same view without the top bar, to put full screen on whatever screen the players look at.
  The GM still opens doors, moves tokens and measures from it.
- **GM view** is play mode with everything. The fog is dimmed, so the GM sees through it and still
  sees what the players see. Every number, Perception, stat blocks, the initiative order and
  hidden monsters. Peek goes, the dimmed fog replaces it.
- **QR code:** gone from the top bar. The Players popover always has a **Show the QR code** button
  under the list, not only while nobody has joined, so a late player can still scan in.
- **Built.** The Player view's own window is the join page with `?table` (`pages/Join.tsx`), shown
  to the session's host only: no token of its own, kept awake, a full screen button and the ruler,
  both fading out when the mouse rests. It gets what players get (`asPlayer` on `play.tokens`,
  `play.drafts` and `play.marks`) and saves what the party saw, so the fog is remembered while the
  GM view is in Edit. Doors clicked there go to the editor, which saves the map
  (`services/tableChannel.ts`); tokens move through `play.move` like from the GM view. The demo
  shows the Player view in its own tab only. The GM view's fog is at half strength.

### 2. Health and stats

- Every token has **HP**, **temp HP** and **AC**: players, summons and monsters. Damage takes temp
  HP first.
- Joining asks a player for their HP, AC and passive **Perception** too.
- The GM view shows every number. A player sees their own and their summons'; of everyone else
  only the damage state, as an overlay on the token:

| State    | When                |
| -------- | ------------------- |
| Unhurt   | Full HP             |
| Hurt     | Below full          |
| Bloodied | 50% or less         |
| Critical | 25% or less         |
| Down     | 0, a player is down |

A player at 0 is down and stays on the map, and in 5e makes death saves.

- **Built.** The rules live in `map/health.ts`, shared by the server and every screen;
  `play.tokens` sends a screen without the numbers only each token's `state`. On the map, red
  rises from the bottom of a hurt token's picture, and a downed one is darkened with a skull. A
  screen with the numbers shows a plate under the token in play: AC behind a shield, HP, temp HP
  as a blue +4 and a bar of the HP left. The GM sets any token's numbers from the heart button in the Players and Monsters lists, a player their own from
  their phone's settings (`play.setStats`, `components/StatsForm.tsx`). A monster added without HP
  has no numbers and shows no damage.
- **Death saves, built.** A card of pips heads a downed player's conditions: in 5e and Other
  successes and failures, 1 to 3 each, Stable or Dead at 3; in Pathfinder 2e Dying, up to 5 for
  a player with Diehard, the GM calling death as Doomed moves it, and Wounded. Once up, it lists
  only the ones still on, to take off. The GM or that player sets them like any condition and
  they show as badges on the token (`save` in `content/conditions.ts`). Healing above 0 clears
  the 5e saves and Dying (`conditionsAt` in `map/health.ts`). The GM's Table settings have
  **Death saves: Players see them**; off, `play.tokens` leaves them out for every player and a
  phone cannot set them (`play.setSecretSaves`). The eraser by the Conditions heading takes off
  every condition but the death saves.

### 3. Attack and heal

- A player or the GM selects one or more targets, picks **Attack** or **Heal** and enters the
  amount. The server applies it: a player never sees a monster's HP, only its state change.
- Players can attack and heal anyone they can see: monsters, NPCs, other players and themselves.
- Every screen plays a short animation, drawn in code: a slash or flash on the target for an
  attack, a soft green glow for a heal.
- A monster brought to 0 plays a death animation instead and disappears from the map.
- Freeze locks every player's moves and attacks.
- **Built.** An **Attack** button in the GM view's dock and next to the ruler on phones and in both
  Player views starts picking: a press on a token rings it in red, a second press lets it go, and
  a sheet at the bottom (`components/HitSheet.tsx`) takes the amount with **Damage** or **Heal**
  for all of them at once. `play.hit` applies it with `hitOn` in `map/health.ts`: damage takes
  temp HP first, healing stops at max and never adds temp HP. A player only reaches tokens they
  can see, to hurt or heal. The last hit is one row per session in `hits`, like pings, and
  `play.lastHit` leaves out targets the players could not see, so a hit on a hidden monster gives
  nothing away. Off a live map the demo applies hits locally the same way.

### 4. Damage effects

- Badly hurt tokens get a bleeding overlay, and leave a small trail of blood drops as they walk.
- A killed monster leaves a pool of blood on the ground. Decoration only, nothing to pick up.
  Only blood is drawn: the token leaves the map, as a mini comes off a real one, see Bodies (39)
  under Dropped. No loot either, nothing drawn would match every map's art.
- Decals stay until the GM clears them. A new game starts without any.
- Both are optional: the GM turns blood on the ground and blood on tokens off apart, for the table.
- **Built.**
    - **On tokens:** a bloodied token has two drips running down its picture, a critical one three,
      over the red that rises as it gets hurt.
    - **Trails:** a bloodied token walking leaves uneven drops with specks around them, a critical
      one closer together and bigger. A downed body moved by the GM leaves a smear: live on the
      GM's screen, and from where it lay to where it was put down on every other, which only sees
      it arrive. They fade after half a minute. Every screen draws them itself from the token's
      state, so they cost no writes, and a monster out of the players' sight leaves none on their
      screens.
    - **Pools:** a monster killed by `play.hit` leaves a row in `decals`, a pool of blood shaped by
      its id. A player going down leaves one too, wider so it shows around their token, which
      stays once they are healed (`downed` from `hitOn` in `map/health.ts`). A new pool spreads out
      fast and settles, like spilt liquid. Players only get the pools of monsters they saw die.
    - **Clearing:** the broom in the GM view's dock fades out the pools of the map being played
      (`play.clearDecals`).
    - **Settings:** the GM's gear has two tabs, **Editor** for this screen and **Table** for every
      screen. Table has **Blood**: On the ground (trails and pools) and On tokens (the red and the
      drips), saved on the session (`play.setBlood`) so every screen follows.
    - The demo keeps its pools and switches in the tab.

### 5. Conditions

- A fixed list per game system (11): the 5e conditions with exhaustion's levels, or the
  Pathfinder 2e ones with their values, like Frightened 2. Other uses the 5e list.
- Shown as small round badges on the token's edge, Font Awesome icons, the name on hover or tap.
  Everyone sees them on any token they can see, monsters too, as at the table. Invisible hides the
  token itself from the other players (59).
- The GM sets them on anyone. A player only on themselves and their summons.
- No durations: a condition stays until it is taken off. Counting rounds down was dropped, see
  Dropped.
- **Built.** The lists are in `content/conditions.ts`, shared with the server, which keeps what
  it is sent to the session's list (`cleanConditions`, `play.setConditions`, `tokens.conditions`).
  Players and Monsters have a Conditions button per row, next to the numbers; a phone has Your
  conditions in its settings. Each press saves. Badges fill the token's right side from the upper
  right down, then the left in the mirrored slots, leaving the bottom free for the HP, smaller
  once there are over six, a value in a small accent dot. The mouse resting on one, or a finger
  pressing it, names it in a pill. A token keeps what it has when the system changes, even what
  the new list does not have, until it is changed. The test players take them too.

### 6. Initiative

Built into play mode neatly, it should look and feel good.

1. The GM presses **Start initiative**. Every phone gets a pop-up to enter its roll; the GM enters
   the rolls of the monsters taking part, hidden ones too.
2. The order sorts itself and the turns begin.
3. Only whoever's turn it is moves and attacks, player or monster. Summons act on their owner's
   turn and are not in the order themselves.
4. The phone says **Your turn**. The Player view shows whose turn it is with a highlight on the
   token; a hidden monster's turn only reads as an enemy turn, without giving the token away.
5. The order itself is only on the GM view.
6. A turn ends with **End turn** on the phone or **Next** on the GM view, so the GM does not have
   to. A downed player keeps their turn.
7. A player who joins mid-fight, or has no roll by Begin, sits the fight out and moves freely.
   The GM can still type their roll to bring them in; their phone no longer asks for one.
8. **End initiative** goes back to free movement. Freeze still works on top of it.
9. In a Pathfinder session (see 11) the roll pop-up reminds the player that initiative is usually
   their Perception, as it is easy to forget.
10. **Up next**, a session setting: the phone of whoever comes after the current turn says so, as a
    heads-up to plan their turn.
11. **Ties** follow the system: players first in D&D 5e, monsters first in Pathfinder 2e, as its
    rules say. The GM can swap any two neighbours in the order.
12. The GM's initiative panel lists every player and every monster on the map, hidden ones too,
    each with a roll field; the GM can type any roll, a player's too. A monster left empty sits
    the fight out until it gets one.
13. The GM presses **Begin** once the rolls are in. A roll the GM types later is slotted into the
    order.
14. Turns only hold back players: the GM moves and hits anything at any time, for corrections and
    reactions.

- **Built.** The rules live in `map/initiative.ts`, shared by the server, the GM view and the demo:
  the order is a list, so swaps stay, and a token that is gone keeps its place until the next turn.
  The fight is cleared by a map switch, and waits while the table is closed. The GM view
  sends it whole (`play.setInitiative`) from the **Initiative** panel in the dock, with **Next**
  beside it once the turns run; a phone sends only its own roll (`play.rollInitiative`) and its
  End turn (`play.endTurn`). `play.status` gives the GM the fight and everyone else only what
  concerns them (`fightFor`). `move`, `hit` and `draw` hold back every player while the rolls come
  in, then those in the order whose turn it is not; a player without a roll sits out. The roll pop-up is `components/RollSheet.tsx`, for group
  checks (17) too. Whose turn it is shows as a turning ring on the map (87) and in a toast; Up next is
  in the gear's Table tab. In the demo the GM types the test players' rolls.
- **Built, rolling from the stats.** `initiativeBonus` in `map/presets.ts` reads what a token adds
  to initiative: what a player filled in as their character's Initiative, in any system, as a feat
  can have them roll another skill (on the character form when joining or on the account page,
  and in the token's numbers, `tokens.initiative` and `characters.initiative`, optional); else
  from its preset's stat block (`initiativeOf`), an Initiative line or else the DEX modifier, or
  Perception in Pathfinder 2e, where a token's passive Perception works too. The GM's
  panel splits the tokens not in yet into players and monsters, each with a button that throws its
  bonus and one that opens the dice to roll by hand, and one that throws for each monster in turn,
  its own d20 and bonus, each landing before the next (`dice.roll` now gives the dice too).
  Closing the dice then rolls the rest in the GM's tab without the show, and the panel turns back
  once the fight has them. A token in the order can be taken out again, back to no roll. Rows
  glide to their new places as rolls come in, and the panel's height eases with them (`glide` in
  `components/morph.ts`). The panel morphs into the
  dice and back like the phone's pop-up (`components/morph.ts`), and the GM's throws start
  hidden. A player's pop-up has a button that throws d20 and the
  bonus in the dice, beside Roll dice. Without a bonus a button is greyed out, with a tip saying
  so.

### 7. Monster presets

- A stat block template in Markdown: everything a usual stat block has (stats, saves, skills,
  senses, actions, reactions, legendary actions). What else it needs shows in testing.
- The GM writes a preset in the app or uploads a `.md` file, and edits it later. Presets live in
  the GM's library, for all their sessions, like the props.
- The GM view shows a preset as a neat stat block. Placing one fills in the monster's HP, AC, size
  and speed from it.
- **Goes down at 0**, a switch on the preset and on the Monsters form: at 0 HP the monster or NPC
  is down like a player (skull, lying in a pool of blood, healable) instead of dying and leaving
  the map. Off by default, so monsters still die. For an NPC the party wants to save, or a foe to
  question.
- Every monster comes from a preset: the library is the **Monsters** tool (M) in Edit, tiles with
  the preset's picture in its ring. A tile is dragged onto any map, whether the session runs or
  not, and the monster starts hidden. Clicking a tile edits it.
- The GM view's Monsters list shows the open map's monsters before the session starts too, and
  changes each one's name, ring, Goes down at 0, numbers and conditions.
- **Built.** Presets are the `presets` table (`convex/presets.ts`), Markdown as the SRD and
  Homebrewery write it, with a ring colour and a picture that the monsters placed from it share.
  `content/statBlocks.ts` holds a template per system, reads the name from the `#` heading and AC,
  HP, speed, size and passive Perception from the labelled lines (10 and the modifier in
  Pathfinder), and splits the rest into blocks for `components/StatBlock.tsx`, text only. The
  library is `components/PresetLibrary.tsx`; a tile opens `components/PresetDialog.tsx`, the
  Markdown beside its stat block, and `.md` files upload as a preset each. A drop on the map calls
  `play.placeMonster`, which numbers a second of the same name; `play.monsters` gives the host
  every map's monsters. A monster keeps its `presetId`, sent to the host only, and its row opens
  the stat block in the top left. Goes down at 0 is `tokens.downs`, used by `hitOn`, kept off
  players' screens with the numbers. Deleting a preset leaves its monsters, with their initial.
  How a preset becomes a monster is `monsterFrom` in `map/presets.ts`, shared with the demo, which
  keeps its presets and monsters in the tab and sends nothing anywhere (`demoMonsters` in
  `MapEditor.tsx`); the Monsters panels take either through `MonsterControls`.

### 8. Summons and companions

- A player makes them from the settings on their phone: a name, a picture, HP and AC.
- They turn them on and off, or delete them.
- Not in the initiative order, see 6.
- **Built** (`convex/summons.ts`, `components/SummonList.tsx`). A summon is a player token with
  `summonOf` set to its owner's token, so it sees through the fog and is seen like a player. It
  walks on its owner's paths and turn, and Freeze stops it. It stays out of initiative and group
  checks, and does not count towards the table's players. At most four. Off, it waits on the tray,
  off the map; at 0 HP it goes there too, until its player summons it again at full HP. The
  player changes its name, max HP and AC as they level up. Signed in with Discord, each is kept with the character as a
  companion, which owns its picture, and comes along, off, to the next table. Leaving or being
  removed takes a player's summons; the GM removing one only takes it off the table.

### 9. Polygon reveal

- Reveal's box becomes a polygon; the circle stays.
- Click the corners. A key held keeps a line at 0, 45 or 90 degrees, like Shift in Photoshop, for
  clean boxes.
- Corners snap to walls and grid corners, and clicking the first corner closes the shape.
- **Built.** Reveal's pop-out picks **Polygon** or Circle. `revealTool` in `map/tools.ts` takes
  clicks: corners snap like walls (`cornerPoint`), Shift straightens each side with `straighten`,
  and clicking the first corner uncovers or hides the shape. Esc or a right click drops it.

### 10. Smaller things

- **Reorder scenarios, built** (`components/ScenarioList.tsx`): the map dropdown is now a list,
  click to open, drag a map onto another to take its place, or Alt+Up and Alt+Down. A move goes
  through undo like any edit, and the autosave keeps it in `sessions.order`.
- **Players on a map, built** (`components/ScenarioList.tsx`): while the session is live, each map in
  the list has a button that moves the players there, lit on the map they are on. A click on the map
  itself only opens it to edit. Going from Edit to the GM view or Player view opens the map the
  players are on, rather than taking them to the one being edited.
- **Haptics, built** (`services/haptics.ts`, a no-op without `navigator.vibrate`, as on iOS
  Safari): a tick per cell gained or taken back while a path is drawn (`extendRoute` in
  `map/view.ts`), and in `components/PlayerView.tsx` a double buzz for the initiative or group
  check pop-up, a triple one for Your turn, a long one when the own token or one of its summons is
  hit, and a soft pulse when one is healed.
- **Ruler for everyone, built.** One Ruler button with a Line or Circle pop-out
  (`components/RulerPicker.tsx`): in the GM view's dock, and bottom left on phones and in both
  Player views. While a ruler is dragged it goes to every screen, like a live path: one row per
  person in `marks` (`play.mark`, `play.marks`), at most every 150 ms, gone when let go or after a
  minute without a change. A ruler drawn in the Player view's own window stays on it, as that
  window runs as the host and would get it back as the GM's. The cone joined the pop-out the
  same way, see 16.
- **Select tool in Edit, built** (B, `components/SelectPanel.tsx`): click a token, Shift+click to
  add or take one off, drag a box on empty ground, Ctrl+A for all, Esc for none, each picked one
  ringed (`setSelection` in `map/view.ts`). Dragging a picked token moves them all, onto the grid
  or onto the tray; the panel hides, shows or trays the picked monsters at once. Removing stays the
  eraser's, and damage and healing the GM view's Attack, which already picks several.
- **The demo map's credit** shows on the public demo only, which its licence asks for; sessions
  are played in private and show the map alone.

### 11. Game system

- Each session has a system, a table setting in the gear: **D&D 5e**, **Pathfinder 2e** or
  **Other**.
- It only changes the few things the games do differently: the conditions (5), the cone's shape
  (16) and the initiative hint (6). The rest of the app stays the same for every system.
- **Built**, before 5, which needs it. `sessions.system`, missing for 5e, set in the gear's
  Table tab (`sessions.setSystem`), not in the new session form. `play.status` hands it to the
  editor; the names are in `content/systems.ts`. Nothing reads it yet, the conditions are first.

### 12. Props the GM can move

- A prop can be marked **Movable** in Edit, like a cart. In the GM view the GM drags movable props
  only, so a click on a barrel never moves it by accident.
- A move is saved to the map like an edit in Edit: it stays there next session, and undo works.
  Every screen sees it once it is saved.
- **Built, with hidden props.** A right click on a prop, with the Props tool in Edit or in the GM
  view, opens its menu (`PropMenu` in `components/TokenMenu.tsx`): laid out like a token's, with
  **Movable** and **Hide**, set on the prop (`movable`, `hidden` in `types.ts`), and **Remove**,
  which undo brings back. The GM view's doors tool also drags movable props, a token or door
  under the pointer first, snapped unless Alt is held (`movablePropTool` in `map/tools.ts`), and
  the move goes through undo and the autosave like a door. A hidden prop,
  like loot the GM prepared, shows faded on the GM's screens (`map/render.ts`); `play.scenario`
  leaves it out for the players, and the editor's Player view leaves it out when drawing
  (`map/view.ts`).

### 13. The GM's right-click menu

- In the GM view and Edit, never on phones: a right click on a token opens a small menu with what
  the GM does to it most. Hide or show, its numbers, its size, remove. Conditions (5) join it later.
- It replaces digging through the Players and Monsters lists for one token. Those lists stay.
- **Built.** `components/TokenMenu.tsx` is the token's row as the lists show it opened, at the
  pointer, flipped to stay on screen: Attack (starts picking with it picked), Hide, Stats (the
  stat block in the top left, kept after the menu closes) and Remove, then Numbers, Conditions,
  Size and Details. Size moves the token onto the grid for its new footprint (`resizedAt` in
  `map/size.ts`, `play.setSize`). A right click with a tool mid drag or targets being picked
  still cancels those first (`onTokenMenu` in `map/view.ts`); Esc, a press beside it, a right
  click on empty ground or zooming the map closes it. Remove takes a test player off this screen.
  In Edit it opens with the Move and Monsters tools, whose right click has nothing to cancel,
  without Attack, and the stat block keeps clear of the rail and the Monsters panel. The Players
  list has the same Size tab, and the join form asks for it, Medium first
  (`components/SizePicker.tsx`, `size` on `play.join`).

### 14. Monster staging

- Monsters are placed in **Edit**, while preparing the map, and saved with it: on the map, or on a
  **tray** beside the map, off the grid, that only the GM view shows.
- They start hidden. The GM drags one from the tray onto the map, or shows one already on it, when
  it is needed. The right-click menu (13) hides one again.
- Monster presets (7) are what the tray is filled from.
- **Built.** A monster on the tray is a token with `tray` set
  (`components/Tray.tsx`): tiles like the presets', bottom left with the Move and Monsters tools.
  A preset dropped on it lands there (`placeMonster` without a point); a monster dragged off the
  map and let go over it, or **To tray** in its right-click menu, goes onto it, hidden
  (`play.stage`). Dragged from the tray onto the map it lines up with the grid, still hidden, and
  the GM shows it from the GM view when it is needed. A click on a tile opens its menu. A preset
  or tray tile dragged over the map shows the monster where it will land, lifted and hidden, over
  the cells it will take, instead of the browser's copy of the tile (`components/carry.ts`,
  `setGhost` in `map/view.ts`). `tokensOn` in
  `convex/sight.ts` leaves tray monsters out, so sight, turns, hits and the players' screens never
  see them. A monster killed is deleted from the game, and the prepared session still has it.

### 15. Session drawings

- A **Draw** tool next to the Ruler, for the GM and for players: freehand lines in their ring
  colour or the GM's, for a trap someone found, a plan, an arrow.
- Every screen sees every drawing, live, like a ruler.
- An **eraser** in the same pop-out: a player erases only their own drawings, the GM any of them.
- Never saved with the map: closing the table clears them all.
- **Built.** A `drawings` table with the `drawings` query and the `drawLine` and `eraseDrawings`
  mutations in `convex/play.ts`; `end` clears them. The screen makes up a key for each
  line and sends its points as it grows, like a ruler (`shareLine` in `map/view.ts`). Pen and
  Eraser are `drawTool` and `rubOutTool` in `map/tools.ts`, with the limits and hit testing in
  `map/drawings.ts`, picked from `components/DrawPicker.tsx` beside the ruler. While drawing, the
  pop-out also picks a colour (the ring swatches, starting on the ring or GM colour) and a
  thickness. The Eraser shows in red the lines it would take, under a resting mouse or gathered by
  a drag, and erases them on letting go. A line keeps 600 points and a person 20 lines, past which
  their oldest goes. The demo keeps them in the tab.

### 16. Cone ruler

- **Cone** joins Line and Circle in the ruler's pop-out, dragged from where it starts out to how far
  it reaches.
- Its shape follows the session's system (11): in 5e a cone as wide as it is long, in Pathfinder 2e
  the quarter circle of cells the rules use. Other draws the 5e one.
- **Built.** A `cone` mark (`coneTool` and `drawMark` in `map/tools.ts`), shared live like the
  others. It starts where the circle does, on the nearer grid corner or cell middle, and reaches in
  whole cells; Alt places it freely. The map view gets the system from `MapCanvas`
  (`setSystem` in `map/view.ts`). In Pathfinder 2e it points straight or diagonally on a grid.
  Every cone has a rounded end. Only the outline shows, not the cells it covers.

### 17. Group checks

- The GM writes what to roll and why, like "Reflex save, the floor gives way", and sends it to
  everyone.
- Every phone gets a pop-up with that text and one field for a number, the same pop-up as the
  initiative roll (6), so they are built together.
- The GM view lists who rolled what, and who is still missing. Only the GM sees the numbers. The GM
  closes the check when it is done.
- **Built.** **Check** in the GM view's dock (`components/CheckPanel.tsx`): the GM writes what to
  roll, picks who rolls (everyone on the map at first) and sends it (`play.setCheck`), kept in
  `sessions.check`. Each asked phone gets a `RollSheet` with that text and sends its number once (`play.rollCheck`); an initiative roll
  asked at the same time comes first. `play.status` gives the GM the whole check and a phone only
  the text and whether it rolled. Closing the table clears it.
- **Built, rolling with the dice.** The `RollSheet` for initiative and checks has **Roll dice**,
  which morphs into the dice (24), flat on one d20 with nothing added, without the log.
  `dice.roll` gives the total, which fills the field to send, and once the roll shows its total in
  the tray, flat or 3D, the sheet morphs back. The roll lands in the log like any other. On a
  player's own phone their rolls show in their accent rather than their ring colour. The demo has
  no phones, so no pop-up there.

### 18. Music

- The GM keeps a list of **YouTube links** with a name each, in their library for all sessions,
  like the props. Only the link is stored, never the audio.
- A music button in the GM view's dock opens the list: play one, switch to another, loop and
  volume, with the YouTube player embedded in the panel.
- It plays from the GM's laptop, in the editor's tab, so it keeps playing in Edit too.
- **Built.** The `music` table (`convex/music.ts`) keeps a name and the video id each link names,
  checked on the server by `videoId` in `content/music.ts`, with the `make` limit. **Music** in the
  GM view's dock opens `components/MusicPanel.tsx`: the player, then the links or the form to add
  one. Rename, remove, play one, pause, stop, loop, mute and volume; switching back to a link carries on where
  it was left. The IFrame API loads on the first opening, and the panel then stays in the editor, unseen
  while closed or in Edit, so the music plays on. The demo keeps its links in the tab.

### 19. Player accounts

- Optional: a player can sign in with Discord on the join page. The session password is still
  asked; signing in only keeps their characters and makes them the same player on any phone.
- **Built.** The join page offers it on the password step, so Discord sending the browser back
  loses nothing typed. Joining signed in saves the character (`convex/characters.ts`), and next
  time a tap on it fills the form; what they join as is saved again. The character owns its
  picture, so deleting a session never deletes it. `/ttrpg` lists them to delete
  (`components/CharacterList.tsx`). A signed-in player's character is never on the rejoin list
  and cannot be taken over (`takeable` in `convex/play.ts`); they sign in again instead.

### 20. Style pass

- The **Numbers** tab (`StatsForm`), in the token menu and the Players and Monsters lists, looks
  out of style next to the other tabs: restyle it to match.
- The green confirm buttons look out of style too.
- **Built.** `StatsForm` is now rows of a name with its field beside it, the `ttrpg-settings` look
  the Details tab already had. The `--ttrpg-confirm` green is gone: `.ttrpg-segment--confirm` and
  `.ttrpg-button--confirm` share one rule in `styles/ttrpg.css`, a see-through accent with an
  accent edge that fills in when hovered, so a yes stays apart from a choice that is on. Every
  field, in the panels, the lists, the character and join forms and the session list, shares one
  rule too: 40px high, rounded, words in the app's font and numbers in mono, 16px on a phone so
  it does not zoom in. The character form (home page and join) and the summon forms put their
  numbers in the same rows as the Numbers tab.

### 21. Animations

- Everything that pops in also pops out smoothly.
- A companion getting on or off its rider moves smoother.
- **Built.** One watcher in `components/Shell.tsx` (`useLeaving`) puts back whatever pops in as
  React takes it off: panels, pop-outs, sheets, the token menu, toasts, the tray, tooltips,
  dialogs, the QR code, the tool panels, the save badge and the phone's corner. Marked
  `ttrpg-leaving`, it plays its own way in backwards, inert, then goes. Folding sections unfold. No
  component keeps a closing state, so the Move sheet lost its own. A companion getting on or off
  its rider glides between its space and the rider's ring and resizes on the way, 300 ms, from
  where it last showed (`easeMounts` in `map/view.ts`). Reduced motion does both at once.

### 22. Theme

- A light theme next to the dark one.
- A setting to change the accent colour, purple now.
- **Built.** A Look section (`components/LookSettings.tsx`) on the home page and in the gear, on
  the host's Editor tab and on the phone: Dark or Light, the ring colour swatches with any colour
  from the last one for the accent. It is each person's own, kept in their browser by
  `components/useLook.ts` and never sent anywhere. `components/Shell.tsx` puts it on the app's
  root as `data-theme` and `--ttrpg-accent`. The light theme swaps the base colours in
  `styles/ttrpg.css`, and every shade mixed from them follows. The map draws its paths, handles
  and spawn point in the picked accent, lifted as before (`paintAccent` in `map/colours.ts`); the
  map itself, the fog and the art stay as they are. The colour around a map is the map's own
  (`outside` on the scenario), picked by the GM under its background in the map panel, greys and
  creams or any colour, and every screen and phone draws it.

### 23. Abuse limits

- Anyone signed in with Discord could make characters over and over, or spam other mutations,
  eating the free plan's quota. Check the join flow and add rate limits to character creation and
  the busiest mutations.
- **Built.** `convex/limits.ts` counts tries per player in a `limits` table, a window at a time,
  like the password counter: joining, characters, companions and summons 30 per 10 minutes,
  uploads 60 (the `/avatar` route answers 429 before storing), moves and attacks 60 a minute, and
  paths, rulers and lines 600 a minute. Paths and rulers past it are dropped quietly; the rest say
  "Too many tries". Pings and wrong passwords keep their own. Someone signing in anonymously again
  starts over, as a mutation cannot see who is behind an account.

### 24. Dice

- A dice roller on the phones and in the GM view, for tables that do not roll at the table.
- **Built.** A dice button on the phones, the table screen and the GM view's dock and Player view
  opens `components/DicePanel.tsx`: d4 to d100 as Material Design Icons dice (`content/diceIcons.ts`,
  credited in its comment), how many, what to add, and in D&D 5e advantage or disadvantage on one
  d20. The server rolls (`dice.roll`, 30 a minute) and keeps the last 20 per session in the `rolls`
  table, which `dice.list` gives everyone at the table, newest first; the demo rolls in the tab.
  The newest is thrown into the tray as real 3D dice landing on those numbers
  (`services/diceBox.ts`, three.js and physics, loaded only then, smaller the more dice), or with
  3D off, kept per screen, flat icons that each tumble their own random way. The tray starts empty
  on opening and on a switch of look. The GM can roll hidden, kept out of the players' list and off
  the table screen.
  Closing the table clears it.

### Build order

1 first, since it splits what the GM sees from what the players see, which everything after it
relies on. Then 2, which 3, 4, 5 and 8 need. 6 needs 3 for attacks per turn. 7, 9 and 10 stand on their
own and fit in anywhere.

11 goes before 16 and the initiative hint in 6. 13 and 14 go together, as 14 hides and shows from
13's menu, and 7 fills 14's tray. 17 is built with 6, which shares its pop-up. 12, 15 and 18 stand
on their own.

### Built since

Everything here is built too, each with a **Built.** note. What is left is in [TODO.md](TODO.md).

#### Rules

**25. Attacks only in initiative.** Out of initiative a player only heals, anyone they can see, and
damages only themselves and their own summons, for a trap or a potion gone wrong; anyone else
needs a fight to be on, and then their turn, as now. `play.hit` checks it, and the phone's sheet
hides Damage when no target may take it. The GM still hits anything at any time (6, item 14).

- **Built.** `mayHurt` in `map/health.ts` holds the rule, for the server and every screen: anyone
  while `sessions.initiative` is set, else only the own token and tokens whose `summonOf` it is.
  `play.hit` skips the rest of an attack quietly, like targets out of sight. `HitSheet` takes it as
  `hurts`: with no picked target that may take damage it hides Damage, says why, and Enter heals.
  The phone and the table screen's Player view pass the player's own token, none on the table
  screen, so there only a fight brings Damage back; the editor's Player view does the same, and
  the demo leaves out of a hit what the rule leaves out. The GM view passes nothing.

**26. Room at the spawn point.** Arriving tokens are placed by single cells now (`spawnCells` in
`map/spawn.ts`), so a Large one at the demo's spawn in the house can land half in a wall or on
someone. Spawning checks the whole footprint: the nearest spot where it fits, reached without
crossing a wall. Where none is reached, it is placed anyway at the spawn point, stuck in the wall
rather than refused, with a warning: the player's phone says the GM has to move them, and the GM
view marks the token. The Spawn tool in Edit warns too when a Large token would not fit around the
point.

- **Built.** `spawnSpots` in `map/spawn.ts`, shared by the server, the demo's test players and a
  summon called beside its owner, walks out from the spawn cell without crossing a wall and takes
  an anchor where the token's whole footprint is on the map, free, and has no wall between its own
  cells; of those within a footprint's width of the first, the one centred nearest the point. Each
  arriving token takes its room before the next looks. With none, it lands on the spawn point's
  anchor. A size change runs the same walk from where the token stands (`resizedSpot`, for
  `play.setSize`, a rejoin and the demo), so one growing beside a wall steps clear of it, or out
  of a room too small, and grows where it stands only when nothing fits. Unlike a spawn it never
  walks past another token, only its own companions, who may share its space. Stuck is not stored:
  `stuckAt` works it out from where a token stands, a wall between two cells it covers, so a
  spawn, a resize, a drag and a drop all count without each having to set it. The phone shows a
  toast saying the GM has to move them, or their summon; the GM view a toast naming who to
  Alt-drag out, and the map a red dashed ring round the token. `roomAt` tells the Spawn tool to
  warn, as a toast, when a Large token alone has no room.

**42. Grid changes carry the tokens and the spawn point.** Tokens, walls, props and the spawn point
are stored in world pixels (`wrapOffset` in `map/grid.ts`), so changing the cell size, offset or
type in the grid panel moves the lines and nothing else: the spawn point stays put, and tokens end
up between cells or no longer match their footprint, some following and some not. Walls and props
belong to the picture and stay where they are, since lining the grid up with the picture is what
the panel is for. Everything that stands on cells moves to the new grid: every token on that map,
on every screen and in the demo, monsters not yet shown included, to the cell under its centre,
footprint whole and out of walls (`spawnSpots` in `map/spawn.ts`); the spawn point to its cell's
centre. One drag of a field is one step to undo, tokens included. Find first which tokens did not
follow and why.

- **Built.** None followed: nothing moved a token on a grid change, and the ones that seemed to
  were those whose centre still fell near a new cell's centre, close to the grid's origin or on a
  whole-cell change. `carried` in `map/grid.ts` takes a point to the same spot in its cell on the
  new grid, as if the picture were scaled and shifted with the lines, exactly, so carrying in steps
  lands where carrying at once does; the Grid panel holds the offset under a cell (`clampOffset`)
  rather than wrapping it round, which looked the same but carried the tokens back a cell; a new kind of grid carries nothing. `regridSpots` in
  `map/spawn.ts` then puts each token on the cell there with its whole footprint, never looking for
  room elsewhere, so it does not hop about mid-drag; one carried across a wall shows as stuck; `regridSpawn` carries the spawn point
  onto its cell's centre, in the same undo step as the grid. `sameCells` tells a new grid from new
  lines. The editor carries this tab's
  tokens (the demo's players and monsters, and a session's test players) whenever the open map's
  grid changes, so undo and redo carry them back. A saved session's tokens, every one on that map,
  players and monsters, shown or not, played or not, move in `sessions.save` (`regrid` in
  `convex/play.ts`), carried from the grid saved before, in one transaction rather than a move per
  token; undo saves again and brings them back. Until the save the editor shows them where it
  will put them (`regridded` in `MapEditor.tsx`), so they ride the lines while a field is dragged
  rather than only grow and jump a second later. Tray monsters are off the map and stay.

#### At the table

**27. Chat and handouts.** A chat button on the phones, in the GM view's dock and in the Player
view: one table chat for everyone, plus whispers between a player and the GM. The GM can send a
picture or a short text as a **handout**, a letter, a clue, a map, to everyone or one player: it
shows in the chat, opens full screen with a tap, and the phone keeps a list of its handouts. The
last 50 messages per session, like the dice log, rate limited in `convex/limits.ts`, gone with
their pictures when the session is deleted. An unread dot on the button and a short buzz on a phone. Rolls stay
in the dice log.

- **Built.** A chat button beside the dice on the phones, the table screen and the GM view's dock
  and Player view opens `components/ChatPanel.tsx`: bubbles, this screen's own on the right, in
  the sender's colour on every screen, a player's ring or the GM colour, and
  one line to write on, with the sender's name over a run of theirs, You for this screen's own. A
  whisper is hushed, the sender's colour faded into the panel and in italics, under "You → Brom",
  each name in its own colour. A small select over the line whispers: a player to the GM or another
  player, the GM to one player. The GM sees every whisper, the players' to each other too unless
  the table setting Whispers keeps those between them (`privateWhispers` on the session), and
  deletes any message by right-clicking it (`remove` in `convex/chat.ts`). A player sends a
  picture too, with a line or alone, through the picture button by the line: shrunk to 1600 px,
  uploaded to `chat.uploadUrl`, ten every ten minutes (`picture` in `convex/limits.ts`), and kept
  with the chat's 50 messages, not on the Handouts tab. The GM's quill swaps the line for a New handout card: Picture or Letter, then
  only that one's field (a picture with a caption, or a letter), and Send to whoever is picked.
  The picture is shrunk to 2048 px and uploaded. In the chat a handout shows its
  picture or a letter's label, and opens full screen in a `<dialog>`. A Chat and Handouts switch
  over the log shows every handout on its own, newest first, with who it is for. A player who joins
  again on a new sign-in still sees their own lines on the right, known by their character. The GM
  colour is a table setting (`gmColor` on the session, `gmColorOf` in `convex/play.ts`), picked
  like a ring and the app's purple until then: the GM's chat, pings, rulers and default pen, the
  same on every screen. Each screen's own accent stays for its buttons and panels.
  `convex/chat.ts` keeps the last 50 messages and, apart from them, the last 30 handouts in the
  `messages` table, deleting a dropped handout's picture, and filters whispers and one player's
  handouts on the server: a player gets only those they sent or got, the table screen and the Player view only
  what is for everyone. Sends are 30 a minute (`chat` in `convex/limits.ts`). `useUnread` puts a
  dot on the button for what came in while the panel was closed and buzzes a phone. Deleting the
  session clears it, pictures too. The demo chats in the tab.

**28. Mist.** Areas of mist the GM puts on the map, drawn like Reveal's polygon or circle, with a
colour and a density: grey haze, green poison, purple arcane. It drifts like the fog's smoke and
shows on every screen, over the fog. Whether thick mist blocks sight shows in testing. Saved with
the map, removed with the eraser. With mist next to it, the fog itself is named **Fog of war**
everywhere in the UI, so the two never get mixed up.

- **Built.** **Mist** on the edit rail (I) opens a panel: Polygon or Circle, a colour from six
  swatches (haze, poison, arcane, frost, embers, blood, `mistColors` in `map/fog.ts`) or any
  other with the ring picker's eyedropper, and a density slider from 20 to 100%, the fog panel's
  `Slider`. The tool
  draws with Reveal's own `revealTool` and `revealCircleTool`, whose `Reveal` now also gets the
  scenario, and adds a `Mist` to `mists` on the scenario (`types.ts`, the scenario validator in
  `convex/schema.ts`), so it saves with the map and undo takes it back. A circle stops at walls,
  like a light. `drawMists` in `map/fog.ts` paints the shapes once, blurred, on a small canvas,
  and every frame lays the fog's own drifting smoke (`fillSmoke`, shared with `drawFog`) cut to
  them in their colour over a thinner even haze, drawn over the fog of war on every screen. The
  eraser takes a mist clicked with nothing else under it, once confirmed, or with its middle in
  the box. Mist
  **does not block sight**: thick mist hides the map by its look, and blocking sight would mean
  sight polygons and fog writes that clip at a soft edge; worth it only if the table asks. The UI
  already says Fog of war everywhere, nothing left that says just "fog".

**29. Fog of war off.** A switch per map, in the map panel: off, the players see the whole map,
for a town in daylight. Hidden monsters stay hidden.

- **Built.** `fogOff` on the scenario (`types.ts`, the scenario validator in `convex/schema.ts`),
  switched under **Fog of war** in the map panel and saved with the map, so undo takes it back.
  Off, `refreshSight` in `convex/sight.ts` marks every monster on the map in sight, so the
  players' tokens query sends all but the hidden ones; a save of the played map runs it, as a door
  does. Every screen's view (`map/view.ts`) draws no fog, counts every monster not hidden as seen,
  lets players walk anywhere, and neither lights nor remembers anything, so switching it back on
  shows what was explored before. The fog is called **Fog of war** in the UI now too: the dock's
  button and panel, Reset, the start dialog, the account page and the server's messages.

**31. Tray in the GM view.** The tray (14) shows in the GM view too, so the GM drags in a monster
staged in Edit mid-fight, hidden until shown.

- **Built.** The GM view shows the tray in the same corner as Edit while it holds a monster, or
  while one is dragged or walked on the map, empty or not, and takes a tile dropped on the map like
  Edit does, hidden. It does not fade when the mouse rests, as a drag from it moves no mouse and
  would lose its tile. The map tells the page which token is carried (`onCarry` in `map/view.ts`),
  and the tray lights up while a monster is over it, as it does for a preset. Let go there, a
  dragged monster goes onto it as before, and in the GM view, where a monster walks a path, so does
  one whose path ends there (`onPathEnd` takes it, so no Move waits). A tile that leaves the tray
  fades out where it stood before the rest glide into place, and a new one fades in, see
  `components/Tray.tsx`.

**32. Hit log and undo.** The GM view lists the fight's hits (who, how much, damage or heal), and
the GM can undo the last one, for a mistyped number.

- **Built.** A **Hits** section in the GM's Initiative panel, under the order, as the panel is
  where the fight is run: no new kind of panel, and out of a fight there is no log. One line per
  hit, a multi-target one too, newest on top: the amount in a red pill with `faBurst` or a green
  one with `faHeart`, as on `HitSheet`, the targets with their swatches and a skull on one it
  killed, and "by GM" or the player's name. `play.hit` logs every hit while a fight is on, players'
  too, in `hitLog` (`convex/hitLog.ts`), with each target's numbers before and after, a killed
  monster as it stood, a summon sent off and the pool it left; the last 20, like the dice log, and
  cleared with the fight by End initiative, a map switch and deleting the
  session. **Undo** sits inline on the newest line, rather than behind a confirm, as it is for a
  number just mistyped and costs nothing to redo; pressed again it takes back the one before, and
  so on, newest first, never an older one alone, which could undo what a later hit built on. It takes back exactly what the hit did,
  on the server, GM only (`hitLog.undo`): the numbers, see `undoneOn` in `map/health.ts`; a
  killed monster back where it fell and in its place in the order, without a picture of its own,
  which went with it; a summon off its tray; the blood. A token untouched since gets back exactly
  what it had, conditions too; one healed, hit or edited since gets back only the hit's own change,
  kept to 0 and its max, so what came after stays; one removed since stays gone; moving does not
  matter. The next line's Undo, now under the pointer, stays off until the undone line has folded
  away, and the server refuses a hit already taken back, so a double press takes back one. A new line unfolds on top. An undone one first fades and slides
  out where it stands, then its space closes, and No hits yet shares the list's place, so the
  last one undone eases into it rather than the panel jumping (`useLeaving` in `Shell.tsx`), none with reduced motion; the lines there when the
  panel opens rise with it. Players see nothing new: the HP and the animation already tell them.
  The demo logs and undoes in the tab the same way.
- **Built, the panel restyled.** It looked out of place beside the Monsters panel. A roll is just
  its number, larger, a field only while it is typed in: then the row's height less an even 8px
  inset, the turn's highlight rounding by its 8px corners plus the inset. Whose turn it is has its
  roll in bold, in the accent on the light theme. A name is in its token's colour, a quarter mixed
  with the ink so it reads on either theme, in place of the swatch. Under it its HP, temp HP and AC
  as chips, `StatChips` made brief, without Passive Perception, in a panel a little wider than the
  rest (24rem) so they fit on one line. Swapping and taking out are plain icons inset like the roll,
  shown on the row under the pointer and always on a touch screen, an arrow that cannot move hidden
  rather than greyed. A hit's amount is its icon and number in red or green, in the rolls' column,
  its targets and who hit named in their colours, the GM in the GM colour, Undo a small quiet button, and older hits step back, so the
  newest stands out.

**33. GM notes.** Pins on the map with a text, on the GM view only, saved with the map: what is in
the chest, what the statue says.

- **Built.** **Notes** on the edit rail (N): a press on the ground opens a card to write a title
  and a text, and Save, or Ctrl+Enter, pins it; a press on a token still drags it. Notes are only
  pinned in Edit. A pin is a small round one with a note icon in the accent colour. A mouse over it
  peeks at its card, with Keep open, Edit and Delete. A press on the pin, or Keep open, keeps the
  card open, which the pin button shows pressed, without the card popping in again. It stays while
  the map is panned, until a press on the pin again, Keep open or Esc closes it. A drag moves it. The eraser takes one with a press, and Delete
  does too, both after a confirm, one step to undo; the eraser's box leaves notes alone, as a box
  could sweep up one unseen. In the GM view the pins are a **Notes layer**, switched on and off by
  the Notes icon in the dock, beside the fog of war, as there is no layer list, and kept per screen
  with the screen settings (`useScreenSettings.ts`). The editor always shows every note. A note opened in the GM view of a live session turns its pin
  paler, fading, for the rest of that game: `notesRead` in its table state (`readNote` in
  `convex/play.ts`), so a reload or a second GM screen agrees. Opened in Edit, before going live or
  in the demo, a note is not read. The notes are `notes` on the scenario, so they save and undo with
  the map, and **never reach a player**: `play.scenario`, the only query that gives a scenario to
  anyone but its host, takes them off, and the Player view does not draw them. The pins are
  buttons over the canvas (`components/NotePins.tsx`), placed by the camera `MapCanvas.tsx` writes
  into CSS each frame, so hover, focus and the card's pop come from the page rather than the
  renderer.

**34. Concentration and height.** Concentration as a condition in 5e, and a height on a token, like
30 ft up for a flying one, shown as a small badge and counted by the ruler.

- **Built.** **Concentration** is in the 5e list, and so in Other's, with a bullseye badge; it goes
  on and off like any condition. **Elevation** is `elevation` on the token, in feet, left out on the
  ground, and a field in Numbers under Initiative (`components/StatsForm.tsx`), so whoever sets a
  token's numbers sets it: the GM on any token, a player on their own and their summons'. It saves
  with them (`play.setStats`, `cleanStats`), but every screen gets it, like the conditions. The
  token wears it on a small plate set into the top of its ring, in the ring colour, an up arrow
  and `30 ft` (`drawElevation` in `map/render.ts`). The ruler takes the height of the token
  under the press and under the pointer, and shares the difference as the mark's `rise`, so every
  screen counts the same feet, even where a hidden monster is not drawn; the rule is under Measuring
  in 10. Movement. The demo keeps it on its tokens like the numbers.

#### Rulers and effects

**36. Spell effects.** After a ruler area is drawn, pick an element (fire, frost, lightning, acid,
radiant) and it plays there on every screen, drawn in code, a few seconds long.

- **Built.** A Line, Circle or Cone let go stays on the screen that drew it, with a row of five
  elements at its far end (`components/SpellPicker.tsx`), until the next press, another tool or a
  pick. A pick plays the effect in that shape on every screen for three seconds, a line one cell
  wide (`drawSpell` in `map/spells.ts`):
    - **Fire** bursts white-hot and billows outwards in ragged, crackling flames that fill the
      shape, then burns down to a deep red.
    - **Frost** lands in a blast of cold, a flash and a ring rushing out with the ice
      right under them, then cracks run through it, deep ones first and hairlines between them, cold
      mist curling over it the whole time.
    - **Lightning** strikes forking bolts, each on its own beat, shooting out and dimming, with
      crackle flickering over the area, arcs crawling along the edge and the area lighting up on a
      strike.
    - **Acid** is a thin, see-through film of liquid running together into pools with a bright lip,
      with glints, bubbles that swell and burst and a fizzing edge.
    - **Radiant** lands in a blinding golden flash and two rings of light rushing out, then blazes
      with rays round a pulsing heart, motes rising and a halo spilling past the edge.
- Each spreads out from where the shape starts, then fades. It is one WebGL2 fragment shader, the
  renderer's first, painting a canvas off screen as big as the shape on screen, at most 1024 pixels,
  which the map's 2D canvas draws like a picture. Radiant is soft and drawn at half that, a quarter
  of the cost, fire and acid at three quarters; frost's cracks and the bolts are kept at least a
  pixel wide, so a big area stays smooth. Bolts have round ends, and every effect fades out before
  the edge of its picture, so none is cut off in a straight line. Its noise is seeded by the cast's
  time, so every screen plays the same one; a 20 ft area costs 2 to 5 ms a frame at 4K. Reduced
  motion, or no WebGL2, shows a glow over the shape alone, fading in and out. The shader is made in
  the background as the map opens (`prepareSpells`), so the first cast does not freeze the page.
- Anyone who may measure may cast, the GM and the players at the table. The last cast is one row
  per session in `casts` (`play.cast`, `play.spell`), played like a ping, at most 20 a minute
  per person (`cast` in `convex/limits.ts`). The demo plays it on its own screen.

#### Looks

**37. Styles.** Next to Dark and Light in Look (22): Modern, today's look, and Fantasy, Medieval
and Forest, each its own fonts, panel textures, borders and colours under a `data-style` on the
app's root in `styles/ttrpg.css`. Fonts free to use and imported by the app's pages. Optional, and
one style first to see if it is worth the rest.

- **Built.** Medieval only. Style in Look, Modern or Medieval, kept per screen by
  `components/useLook.ts` and put on the app's root as `data-style` by `components/Shell.tsx`. In
  `styles/ttrpg.css` it is one block of custom properties: parchment and iron-gall ink colours for
  Dark and Light, Alegreya for words and Cinzel for headings in wax-seal red, an iron double rule
  round panels and dialogs, and grain and stains from SVG noise. The fonts load only when it is
  picked. The ring accent, the map, the fog and the tokens are untouched. Fantasy and Forest wait
  until Medieval has been tried.

**43. The GM attacks as a monster.** A GM hit is logged as the GM now. It should come from the
monster that attacks, with its name and colour in the hit log: the one whose turn it is in a
fight, and outside a fight the GM picks one first.

- **Built.** In the GM view the attacker is the token whose turn it is, a monster or a player, so
  the GM can enter a player's hit too. Taps pick the targets first, then the attacker: an Attacker
  list in the hit sheet, players and monsters apart, or GM to hit as the GM, or its crosshairs,
  after which the next token tapped attacks, for many alike monsters. The attacker is ringed in the
  accent, and is never one of the targets. `play.hit` takes an `attackerId` from the GM only, a token on the map being played, and
  logs its name and ring colour. The Player view preview and players hit as before.

**44. Distance when attacking.** While picking targets, each shows how far it is from the attacker
in feet, so it is clear at a glance who is in reach. For the GM the attacker is the monster from 43.

- **Built.** While picking, each target and the token under the mouse show their feet from the
  attacker in a pill above the ring: a player's own token, or the GM's monster. `tokenFeet` in
  `map/tools.ts` measures as the ruler does, grid diagonals and height included. A label only.

**45. One way to show messages.** One call from anywhere shows a short toast, the way Discord
says "You are being rate limited". Every error and warning goes through it, Convex errors such as
rate limits included, which now often show nothing. Toasts exist (`useMessage`, `Toast` in
`components/Feedback.tsx`), but each screen keeps its own.

- **Built.** `notify` in `services/notify.ts`, a module rather than a context so a promise's
  catch or a service can call it, with `fail` as a ready catch handler. One toast column in the
  Shell, a popover so it shows over dialogs too, where each screen's standing toasts are portalled.
  Convex errors nobody caught, such as rate limits, show there too. The inline form errors and
  every `onError` and `onDone` prop are gone.

**46. Small polish.** Simplicity and readability above all, here and in 45 and 48: fewer things
on screen, clear text, nothing decorative that makes something harder to read.

- Proper loading states everywhere the app waits.
- The QR code button at the top of the Players list.
- Nicer accent swatches and colour pickers.
- A pass over every tooltip and hint text: much shorter and simpler, a few words saying what the
  control does, dropped where the label already says it.
- A vertical centering pass: icons, text, badges and controls sit on the same middle line in
  every button, row, chip and input.

- **Built.** `Loading` is the one wait, now also in the characters card and the QR code. The QR
  button tops the Players list. Rings are small enamel beads with an empty socket for any colour,
  and the last two native colour fields use `RingPicker`. Tooltips and hints cut to a few words.
  Centering measured in the demo in both styles: all within a pixel, nothing to move.

**48. Smooth transitions everywhere.** A full pass over every transition on every screen: the
main menu, the GM's Edit and Play views, the player's screen, joining and making a character,
and every panel, popover, sheet, toast and tab, plus switching maps and views and tokens appearing
and leaving. Every combination counts: when something opens while another panel is open, the
other closes smoothly first or alongside, never two fighting for the same spot or one snapping
shut. Nothing jumps or pops in without easing. The feel is indie fantasy, hand-made rather than generic or AI-looking: a few
deliberate eases and timings shared by all, no stock bounce or slide on everything.

- **Built.** Three timings and two eases in `styles/ttrpg.css`, used by the CSS, the Tray and
  the map. Screens rise in a beat apart, the rail, dock, map list, token menu and spells leave the
  way they came, tabs crossfade, another map fades in, the dice total is stamped down rather than
  bounced. Reduced motion zeroes the lift, so things only fade. One open panel per slot was there
  already; the last one leaves as the next comes in.

**49. A calmer layout.** The panels and the motion are right; the button bars and plain pages are
not yet. In the GM view above all, then Edit and the Player view, the bars hold too many buttons
side by side and read as cluttered: group them, put what is used every turn first, tuck the rest
behind fewer, clearer controls. Character creation and the settings are plain lists of options
now: lay them out clean and readable, grouped, with the indie fantasy feel. A fresh styling pass
over all of it against `CLAUDE.md`'s look and feel, in Modern and Medieval, Dark and Light.
Nothing does less than before; it is only arranged and styled better.

- **Built.** The GM dock keeps what a turn needs in front, Ruler, Draw, Reveal, Attack,
  Initiative, Next, Dice, Chat and Music, and tucks the rest into two drawers: Fight for Check,
  Monsters and Freeze, Table for the map, Fog, Notes and Clear blood. Close the table sits in the Players
  pop-out. Full screen is an icon in the bottom right corner of every play screen, as on the
  table screen, and the monster tray moved to the bottom left, by the edit tools. The edit rail
  is three drawers, Pick, Build and Place, showing the tool in use, plus Grid, Undo and Redo, and every key still picks any tool. A player's screen and the
  GM's Player view have a tab bar, Map, Dice, Chat and Me, with the map's tools above it. A new
  character is made in three steps, Look, Numbers and Companions, the numbers as boxes like a
  sheet. Size and other picks are a styled dropdown. The settings are named cards of rows with
  switches, the keys folded away under Keys. Shared pieces: `Drawer`, `TabBar`, `SettingGroup`,
  `StatBox`, `Dropdown` and `usePressOutside`, see `CLAUDE.md`.

**50. Feedback and bug reports.** Anyone at the table, GM or player, can send a short note from
the app: a bug or an idea, a few lines of text. The page, the screen size, the style and who sent
it come along by themselves. They show up in the Admin card on the home page, newest first, where
the admin can mark one done or delete it. Rate limited, so a stuck button can't flood it.

- **Built.** A Feedback card at the bottom of the gear's settings, for the GM in a saved session
  and for a player under Me, not in the demo: Bug or Idea, a note, Send. The page, window size,
  style and theme, and a player's token name go along. `convex/feedback.ts` keeps them, up to
  1000 letters, 5 per 10 minutes per user through `limits.ts`. The Admin card lists Bugs and Ideas
  apart, newest first, with who and when, the screen, size and look as tags, and a link to the
  session's row on the Convex dashboard. It marks one done or deletes it, and says how many wait
  beside its title.
  Reading, marking and deleting check `requireOwner` on the server.

#### Under the hood

**47. Faster loading.** Find out why opening a session sometimes takes very long, and fix it. Load
styles and heavy parts only when needed, like the Medieval fonts already do: the other styles,
the 3D dice and the music.

- **Built.** The wait was a chain: the GM's editor asked who is signed in, then loaded the
  session, then started the live queries, each a server round trip after the last. Now the load
  and the live queries start alongside the sign-in check. On a fresh open of a session or the
  join link, the Convex part downloads alongside the page, see `preloadSession` in
  `src/routes.tsx`, so the connection opens while the editor downloads. The dice (142 kB gzip),
  YouTube and the Medieval fonts already load only when used; Medieval's colours are under 1 kB
  and stay, as loading them later would flash Modern first. A session's first load stays about
  305 kB of script and 26 kB of styles, gzip, now fetched in fewer steps. The rest was the map
  picture, see 40.

**40. Smaller pictures.** Shrink map and prop uploads further, to cut file egress, the bulk of it
rather than the queries.

- **Built.** Maps shrink to 3072 px instead of 4096, props to 1024 px instead of 2048, both at
  WebP quality 0.8 instead of 0.85. A 4K table screen shows a whole map at most 2160 px tall, so
  it stays sharp. Measured with the demo map's bytes per pixel: a typical map goes from about
  1.5 MB to 0.7 MB, a prop from about 570 kB to 120 kB, less with transparency. Convex already
  serves stored files with a 30 day private cache and fixed addresses, so the browser does not
  download a picture again. Pictures uploaded before stay as they are.

**41. Checks before real sessions**, with the Convex and security skills, no new features:

- Tests for the rules in `convex/play.ts` (turns, sight, hits, moves), the wrong player refused
  included (`convex-test`, `convex-verify`). Only `map/map.check.ts` tests anything now.
- An access review of every mutation a player can call (`convex-authz`, `convex-reviewer`,
  `security-audit`).
- What eats the free plan's quota on the dev deployment (`convex-advisor`, `convex-cost`).
- What can go or be simpler, `MapEditor.tsx` above all (`ponytail-audit`).
- A backup and a restore tried once (`convex-backup`).

- **Built.** `npm test` runs `map.check.ts` and `convex/play.test.ts`, 41 convex-test cases on
  turns, sight, hits, moves, the GM attacking as a monster, chat, dice and joining, each with the
  wrong caller refused: another player, a stranger, another host. Every public function was read
  for access; no hole let a player act for another token or read hidden tokens, GM notes or fog
  they should not. A player's chat picture is now capped at 8 MB instead of 15. The fight's part
  of `status` reads only the token whose turn it is, so a move no longer reruns it on every
  screen. In `MapEditor.tsx` the demo's monsters and test players share one stats and size
  handler, which also matches the server's. A snapshot of dev was restored into a throwaway local
  deployment: all 786 documents and 4 files came back with their ids. The fight, the group check
  and the notes read moved off the session into `tableState`, so a turn ending, an initiative
  roll or a note opened reruns only `status`, not every query of every screen. A GM ruler, area
  or spell that starts or ends on a monster the players cannot see is marked secret and only
  reaches GM screens. Feedback and uploads, the two rates open to someone not at a table, also
  count every anonymous player together, so a new anonymous sign-in no longer starts them over.
  A player's chat picture goes through the `/chat-picture` route in `http.ts`, checked for the
  table, type and size before it is stored, instead of an upload address that took any size.
  A summon is called, sent off or summoned again only when its player may move, by the same
  `requireTurn` as a move. A line being drawn goes every 400 ms instead of 150, since each send
  makes every screen read every line again. A player who joined a table keeps their own count for
  feedback and uploads, so a script filling the anonymous pool cannot lock them out. Every hourly
  sign-in refresh adds a refresh token that @convex-dev/auth only deletes on sign-out, so a daily
  cron in `crons.ts` deletes the expired and spent ones and the sign-ins that ran out. Pictures are
  kept as storage ids, and the browser loads them through the `/picture` route on whichever
  deployment it talks to, see `pictureSrc`; dev's few addresses were rewritten once. The demo and
  the test players off the live map run on `useLocalTable.ts`, a table in the tab that answers as
  `Live` does with the server's rules from `map/*.ts` and `content/*.ts`, so `MapEditor.tsx` calls
  one interface either way and lost about 350 lines and 25 states.

#### Next

**52. Rest.** A Rest button: the GM's rests every player, a player's rests themselves, back to
full HP and without conditions, in one press.

- **Built.** Rest sits in the dock's Table drawer for every player at once, and on a phone's Me
  tab, under Your token, for that player alone. Both ask first. `play.rest` gives full HP, no
  temp HP and no conditions, see `restedOn` in `map/health.ts`.

**53. A map's own music.** Each map can keep a track that plays in the background while that map
is open, unless the GM is playing something else. Switching maps switches it.

- **Built.** Music under This map in Edit picks one of the GM's links, or None. Live, the map
  being played has its track on, on loop, and a map without one is quiet. A track the GM plays by
  hand stays on over map switches, and the map's comes back when it is paused, stopped or ends.
  Pausing the map's own lasts until the GM presses play or the map gets another track, kept per map
  in the GM's browser, so also after leaving the session. `trackToPlay` in `content/music.ts` picks what plays. The track's id is saved
  with the scenario, only if it is the GM's own, and never sent to players. YouTube loads once a
  live map has a track. Where the browser blocks sound, a toast says so and the next click starts
  it. The Music panel's player is for the GM's own picks, which stay in it while on hold; the
  map's track has a small row under it with play, restart, mute and volume, the last two saved
  with the map. It carries on where it was when a map comes back, and starts over with the
  session. In the demo it plays in the GM and Player views.

**54. Auras.** A ring around a token that moves with it, like a paladin's 10 ft aura or a spell's
range, drawn like the ruler's circle.

- **Built.** One aura per token in its ring colour, None, 5, 10, 15, 30 or a typed number of feet,
  in `AuraPicker`: with the size under Space in a token's menu and the Players rows, its own tab in the Monsters
  rows, and under Me for a player's token, with its size in Your space, and companions. It counts from the token's edge, as in 5e and
  Pathfinder 2e: around one cell it is the ruler's circle, a Large or bigger one reaches as many cells
  past its own (`auraReach` in `map/size.ts`). Drawn under the tokens and the fog, so it never shows
  where the token does not. A label only: no damage or conditions come from it.

**55. The player's numbers first.** On the phone's Me tab, HP, max HP and temp HP are the easiest
thing to reach and change. The rarer numbers come after, and Leave table and Change picture move
out of the way.

- **Built.** Your numbers come first on the Me tab, then conditions and summons, with Change
  picture and Leave table in Your token after them, beside Rest. Tapping a number selects it, so typing
  replaces it.

**56. Health names the GM by default.** When the GM uses Health outside a fight, the attacker is
the GM unless another token is picked, instead of asking to pick one first.

- **Built.** In a fight the sheet's From list starts on the token whose turn it is, outside one on
  GM, and the crosshair still picks another token. The hit log names whoever it came from.

**57. Healing yourself.** A player healing their own token gets a target ring that sits right on
it, not the attack crosshair drawn over their own ring.

- **Built.** A player's own token, picked as a target, gets the same red sight as any other,
  without the attacker's ring drawn over it.

**58. Health.** The Attack button also heals, so it is called Health.

- **Built.** Health, with a heart, in the GM dock, the phones, the Player view and a token's menu.
  The sheet's hints and the server's messages say damage or heal.

**59. Invisible hides the token.** A token with the Invisible condition, a player's or a monster's,
is not shown to the other players. Its own player and the GM still see it, faded. Taking the
condition off shows it again. The same rule as a hidden monster: the other phones never get it.

- **Built.** One rule, `shownTo` in `convex/sight.ts`, decides what a player gets of a token: the
  token, its turn (an enemy turn to the others), its drawn path, rulers from or to it, and hits on
  it. `shows` in `map/view.ts` does the same for the editor's Player view and the demo. The GM's
  Hide stays its own switch. An invisible player's sight still clears the fog, as seen before, and
  the others can still whisper to them (`chat.people`).

#### Extra polish

**60. Weather per map.** Rain, snow, ash, sand or fireflies drifting over the map, or none, picked with
the map's other settings like its music, and shown on every screen. Light on phones, and still
for who asks for less motion.

- **Built.** Weather under This map in Edit, beside Music: None, Rain, Snow, Ash, Sand or
  Fireflies, with an Intensity slider under it that shows live and undoes as one step. Both are saved
  with the scenario and sent to every screen, Edit too. `map/weather.ts` draws it with a shader on a
  canvas of its own over the map, so the map never redraws for it. It costs the
  same at any intensity, and draws at most 1.2 million pixels, so a big screen is no heavier. It falls
  the same everywhere, so it says nothing about the fog. On a map switch it waits under the title and
  comes up slowly after the map. Left out with reduced motion or without WebGL2.

**61. Map switch moment.** When the table goes to another map, every screen fades over with the
map's name for a moment, like a new chapter.

- **Built.** `TitleMoment` fades over the old map, shows the new one's name and eases slowly
  into it, about 3 seconds in all, or longer while its picture loads. `momentFor` in `content/moments.ts` says when:
  never on opening, a reload or joining, nor for a map the GM only opens in Edit. It shows the name
  the GM gave the map, which players already received with it, and never another map's.

**62. Fight start moment.** When the GM starts initiative, "Roll initiative!" shows big on every
screen for a moment, before the phones' roll pop-up.

- **Built.** The same `TitleMoment`, as a torn red banner, flat and cut by hand, that slashes across the map, with a die
  rolling in and the words slamming down on it. Presses go through it, so the GM's initiative panel
  works at once. The phones' pop-up and the "Rolling for initiative" pill come as it fades. Once per fight, and not for
  who joins or reloads during it.

**63. Fight music.** Start initiative offers a track from the GM's music list, or none. It plays
as the GM's own pick, and the map's music comes back when the fight ends.

- **Built.** Fight music above Start initiative, once the GM has a link: None, or one of them. It
  starts with the fight as the pick in the Music panel, and goes when the fight ends, so the map's own
  comes back. Music the GM changes by hand wins: another pick plays on after the fight, and one
  stopped stays off. A pick from before the fight does not come back. `pickForFight` in
  `content/music.ts` decides. It plays in the tab that started the fight, so a reload drops it.

**64. Quick sounds.** Short sounds of the GM's own, like a door, thunder or a roar, played over the
music from the GM's tab.

- **Built.** Quick sounds is a tab in the Music panel: upload, play with a press, delete, and one
  volume for them all. They are kept for all the GM's sessions, named after their file, and load
  when pressed. Only a GM can add them, MP3, M4A, OGG or WAV, up to 10 seconds, 2 MB each and 24
  in all. `convex/sounds.ts` checks who, type, size and count, on the same upload path and rate
  limit as pictures; the browser checks the length. In the demo they stay in the tab. Built-in
  sounds were tried and left out.

**65. Call everyone here.** The GM points at a spot and every phone and the table screen moves
there. A ping only flashes where it is, so whoever looks elsewhere misses it.

- **Built.** The ping's long press, held a second longer on the GM's own screen while a glow fills up.
  Letting go early pings instead. Every phone and Player view then glides there at its own zoom, and
  the spot flashes twice once it is there. The GM view stays put. One mid drag goes once let go. It is
  a ping with `call`, which the server takes from the GM alone and never drops for coming right after
  a ping.

**66. Player notes.** A private notepad per character on the phone, kept between sessions.

- **Built.** Your notes in the Me tab, for a player signed in with Discord on a saved character, up to
  5000 letters. It saves 1.5 seconds after the last letter. Until the server has it the text is kept in
  the browser (`useNotes.ts`), so a lost connection or a closed page loses nothing. Written on two
  devices at once, both texts are kept. The notes are a table of their own that only the two calls in
  `convex/notes.ts` open, both for the character's own player alone. They go with the character.

**67. Loot.** A Loot tab beside Chat and Handouts: the party's gold, then a list of things, each
the party's or one character's. Anyone adds a line. A player takes a thing from the party or puts
it back, and the chat says so, so the GM always knows. The GM can change every line. It stays with
the played session.

- **Built.** The Loot tab (`LootList.tsx`), in the demo too. Anyone adds or spends gold, adds a line for
  the party or themselves, takes from the party and puts their own back. Changing, giving and removing
  is the GM's. Every change is a quiet line in the chat. The rules are in `content/loot.ts`, for the
  server and the demo alike. At most 100 lines of 100 letters, and 30 changes a minute each.
- **When a token leaves**, by leaving or a kick: a saved character keeps its things under
  its name and has them again when it joins. An anonymous one cannot be known again, so its things go
  back to the party. The GM can always move what belongs to someone away.
- **Since then:** a thing can have a value in gold, or none. The list is in two parts: Stash, which
  anyone takes from, and Carried, what each character has. Party gold is the coins plus what the stash
  is worth, so it drops when a thing is taken. Only coins can be spent. A value without a name adds coins.
  Amounts are in GP with two decimals, silver and copper: 12.34 GP is 12 gold, 3 silver and 4 copper.

**68. Feedback in the main menu.** A folded Feedback card just above Look, with the form the gear
already has (`ReportGroup` in `components/Report.tsx`), for anyone signed in, players too. Today a
bug or an idea can only be sent from inside a map or a session.

- **Built.** The Feedback card, with `ReportForm` split from `ReportGroup`, which keeps its heading
  in the gear.

**69. A nicer move.** The line of a token being moved (`drawRoute` in `map/render.ts`) and the panel
that asks Move or Cancel (`components/MoveSheet.tsx`) get a better look. They work well and stay
as they work now. The look fits the app's current style. No mockups.

- **Built.** The line is a flat dashed trail in the token's colour, round at the corners, to an X
  where it ends. Past the token's speed it turns into red dots (`speedReach` in `map/path.ts`). The
  ruler shares it. The panel is a settings card: the token's name as its heading, the feet large
  with what is left under them, and a bar of the speed used in a slider's groove. Beads, outlines
  and a big number were tried and looked generic.
- **Since then:** a walking token sweeps round its turns in a curve (`rounded` in `map/walk.ts`)
  instead of snapping to each new direction. The trail is only a little lighter than its token
  (`brighten` in `map/colours.ts`), and the ruler's circle and cone have the same dashes. A
  ruler is in the colour of whoever draws it, on their own screen too.

**70. Only the map on the table screen.** The Player view opened with Ctrl+click (`onTable` in
`components/PlayerView.tsx`) loses its bottom bar, and with it the dice, chat, ruler, drawing and
Health there: the GM has them in the GM view. Moving tokens, opening doors, pings and the full screen
corner stay. The phones and the Player view inside the GM's own window keep their bar.

- **Built.** The table screen has no bar, and no longer loads the rolls or the chat. With no Dice,
  Chat or Hit / Heal button there, no panel but Move or Cancel can open on it.

**71. Played sessions.** Playing never changes a prepared session, so it can be run again with other
people, and a game can stop and go on later.

- Start on a prepared session copies it, with its maps, monsters and settings, into a new one under
  **Played sessions**, named after it with the date. The table plays in the copy. Start again makes a
  fresh copy.
- Closing the table: players go offline, and everything stays, their tokens, HP,
  conditions, places, monsters, fog, loot and chat. Only Delete removes it.
- Continue opens the same table again with the same QR code, and players find their token where they
  left it: with Discord on any phone, without an account in the same browser.
- Closing a table no player ever joined deletes it, after asking if the GM changed something in it.
- Later changes to the prepared session do not reach games already started. The maps in a played
  session can still be edited.
- Copies share the map pictures, so a picture goes only when no session shows it anymore.
- **Built.** `start` copies in one mutation (`copyMaps` in `convex/copies.ts`), so a failure leaves no
  half a game, and the editor saves first and goes on in the copy. Maps and notes get new ids.
  `resume` continues, `end` closes. Besides what is listed above, the fight, the hit log and the notes
  read stay; rolls, a group check, rulers, paths being drawn, pings, spells and drawings go. While the
  table is closed the server gives a player nothing. Continue lets in again whoever was removed. Start
  no longer asks about fog, as a copy has none explored. The password is asked at every Start, and
  shows under Players. A picture's file goes with its last row (`dropShared` in `convex/usage.ts`),
  so the storage meter counts it once.

**72. Add maps from any session.** An Add maps button in every session, prepared or played, shows the
GM's sessions with their maps. The GM ticks the ones to bring in. Comes after 71.

- Adding a map always makes a copy, with its monsters, fog, music, weather and notes. Changing the copy
  never touches the original, nor the other way round.
- In a played session the same players go on there with their HP, conditions, gold and loot.
- Only what was prepared comes along: no players, and nothing they left behind.
- No separate list of template maps. A GM who wants one keeps a session for it.
- **Built.** **Add maps** under the list of maps (`components/AddMaps.tsx`), with `copyMaps` from 71.
  The editor saves first, then puts the copies at the end of the list and opens the first. A monster
  from a played session comes at full health, as players left its wounds. The session itself is not in
  the list, as Duplicate copies a map within it. At most 100 maps and 150 monsters in a session.

**73. Folding settings.** Every section on a player's Me page and under This screen in the GM's settings
folds shut and open by its title, and stays as it was left in that browser. The GM's Table tab stays
as it is. With `Fold` and `useStored`, like the home page cards.

- **Built.** `folds` on `SettingGroup`, with the title button shared with `Card` (`FoldTitle`). Sections
  start open, but Keys and Gestures start shut, as before.

**74. See the main menu as someone else.** The owner picks whose main menu shows: their own with Admin,
a host's, or that of someone who is no host yet. Only what shows changes, the owner's rights and data
stay. Only the owner has it, the way back is always in sight, and a reload shows their own again.

- **Built.** Admin, Host and Not a host under the owner's name at the top (`components/Account.tsx`).
  The server ignores Ask to host from the owner.

**75. Tidy character cards.** Change and Delete on a saved character are two loose buttons under its
name, out of line and out of style. They become the small pencil and bin on the right of the name, as
companions and sessions already have. The same card shows when joining (`components/CharacterList.tsx`),
where Join as stays the one big button. Check the whole card for alignment, a player's companions on
the phone (`components/SummonList.tsx`) too, as they share its styles.

- **Built.** The same small pencil and bin everywhere, and Join as or Summon again as one wide button.

**76. Bug: the music panel takes the session down.** Opening Music in a live session shows the Reload
screen (`Failsafe` in `components/Backend.tsx`), and reloading keeps failing. Cause not found yet. Seen
while 71 and 72 were changing the backend on dev, so first see if it still happens with those done.
Find the real error in the browser console, as `Failsafe` blames the server for any render or effect
error, then fix its cause. A broken music panel should never take the whole session with it.

- **Built.** One crash found and fixed: after a hot reload the new YouTube player was used before it
  was ready (`setVolume is not a function`). That does not explain why reloading kept failing, so the
  first report may have had another cause, like the backend changing. `Failsafe` now says whether the
  server or the page broke, the music panel has its own with Try again, and a failed list of music or
  sounds no longer stops the session.

**77. Show that a page is opening.** A press on a session shows at once that it is opening, until it is
there. Today the main menu just stays as it was while the router downloads the editor's code
(`lazy` in `src/routes.tsx`), and only then "Opening the session" shows. The same for every other way
to another page: a new session, the demo map, joining and back to the menu. A second press does
nothing.

- **Built.** `Shell` covers the page with what is opening, like Opening the session, while the router
  downloads the next one, and ignores presses until then. The words stay put until the map shows. A
  player's join page starts with Connecting instead of asking for a scan.

**78. Nicer spell effects.** A pass over the elements of the ruler, in `map/spells.ts`:

- **Frost:** good, but its corners and cracks look square and stiff. They should branch and grow.
- **Acid:** too thick. Thinner and more liquid.
- **Fire:** has the force, but is too smooth. It should crackle, with sparks and ragged flames.
- **Lightning and radiant:** already good, a small touch at most.

- **Built.** Frost has bent, splintering cracks that spread with the ice instead of square ones,
  acid is a thin film of liquid instead of a cloud, and fire has two layers of ragged flames, with
  no gaps, and flares, see 36. Lightning's glow no longer ends in faint straight lines on a big
  area. On a laptop's built-in graphics a 900 pixel circle takes 2 ms a frame for acid, 3 ms for
  fire and 4 to 5 ms for frost, 1 to 2 ms more than before.

**80. Tidy new map buttons.** Blank, Import, Picture and Add maps under the map names in Edit
(`ttrpg-scenarios__new` in `components/ScenarioList.tsx`) are four loose buttons, out of line. They
become one **New map** button that folds open into a card of four rows, each with its icon, name and
a short hint: Blank, Import, Picture and From a session.

- **Built.** New map folds open into a card of rows, and shuts once a map is on its way. From a session
  opens Add maps and leaves the card open, so the same row can close it again.

**79. More realistic weather.** A pass over all five in `map/weather.ts`. Snow most: its drawn
snowflakes looked like a cartoon, and it stuttered.

- **Built.** Snow is soft clumps that swirl, specks far off and out of focus close by. Ash is charred to
  pale with a few embers, rain is soft thin drops in one slow curve, with small torn splashes, sand has combed dust, and
  fireflies light up and die down without a ring. Drawing took about 2 ms, so the stutter was the 30
  frames a second: a flake close by jumped 4 to 5 pixels each time. It is 60 now (72 on a 144 Hz
  screen), at one pixel per CSS pixel, which is less work in all on a phone than before. The shader is
  made in the background through `programOf` in `map/shader.ts`, shared with the spell effects, and
  the weather fades in once it is ready. The least intensity is 5%. Snow over 50% builds into a storm:
  a hard wind, twice the flakes and a white haze.

**82. Token numbers and blood in the new look.** In `map/render.ts`:

- **AC and HP:** the label the GM sees on a token looks dated next to the rest of the app. Redraw it in
  the new style, still readable at a glance and at any zoom, in every style and theme.
- **Blood:** nicer looking, both on hurt tokens (the red and its drips) and on the ground (trails and
  the pools under a body).

- **Built.** AC and HP sit on a small dark card in the look of the tooltips: AC behind a muted shield, HP
  over a slim bar in the colour of how hurt it is, temp HP as a blue +4. A hurt token reddens from the rim,
  with drops running down once bloodied. Pools have splashes, and trail drops are solid, so a smear has no
  seams.

**83. Doors at a glance.** In the GM view a door only shows under the pointer. Mark every door all the
time with something small and quiet, a line or a door icon on its wall, in `map/render.ts` or
`map/tools.ts`. Open and closed read apart, and the hover stays as it is. Only the GM sees it: never
on a player's screen or the table screen.

- **Built.** A thin line in the door colour on every door (`markDoors` in `map/render.ts`), dark at the
  edge to read on any picture, whole when closed and dashed when open. Over the fog, so doors the players
  have not found show too.

**84. Rest one player.** A Rest button on each player in the GM's Players panel, beside the Rest for
everyone in the Table drawer. It does the same for that one player: full HP, no temp HP and no
conditions (`restedOn` in `map/health.ts`).

- **Built.** A bed button on each player's row, asking first. `rest` in `convex/play.ts` takes the one
  player, and only the host may name someone else.

**85. GM bar on a phone.** At phone width the first row of the GM view's bottom bar stuck out past its
edges.

- **Built.** Under 560px its groups fall away, so every button wraps in one bar, with tighter padding
  (`.ttrpg-dock__group` in `styles/ttrpg.css`).

**86. Hit an area, and half damage.** One way to land a fireball, for the GM and the players alike: from
a circle or a cone drawn with the ruler, with half damage for who saved. The Health button is now
Hit / Heal.

- **Built.** A Hit button beside the elements (`components/SpellPicker.tsx`) opens `HitSheet` with every
  token in the shape that this screen shows picked, friends too, never the attacker. A token is in it when
  the middle of any of its cells is (`markCovers` in `map/tools.ts`), and a cone leaves out the spot it
  comes from.
- While it is drawn, and until Hit, it rings who it would hit (`tokensIn` in `map/view.ts`).
- Each target has a ½ in the sheet. `hit` in `convex/play.ts` takes them as `halved`:
  half the damage, rounded down, so half of 1 is nothing (`hitOn` in `map/health.ts`). Healing ignores
  it. One line in the hit log, with a ½ beside who took half, and one undo.
- A hit reaches 50 tokens, up from 20, so a big area leaves nobody out quietly.

**87. A clearer turn ring.** Whose turn it is should say so at a glance, on any map and next to a token's
own ring.

- **Built.** The dashes of the ruler's circle going round the token, in the colour of its movement line
  (`drawTurn` in `map/render.ts`). They stand still with reduced motion, and a
  player's own soft pulse rests during their turn. Gold arrowheads and fading
  cream arcs were tried first and did not fit the app's look.

### Dropped

- **Rectangle wall tool.** Chains of walls and the `.dd2vtt` import cover rooms.
- **Bodies (39).** Built once and taken out: a killed monster's token left tilted and grey in its
  pool. At the table a dead mini comes off the map.
- **Darkvision and vision ranges.** Too much complexity for what it adds.
- **Condition rounds (30).** Typing rounds when a condition goes on is more work than the table
  tracking "for a minute" itself, and the one condition whose value counts down on its own,
  Pathfinder's Frightened, did not pay for a setting, a toast and the server logic.
- **Line and cube rulers (35).** Built once and taken out: Line, Circle and Cone are enough.

---

## 13. Dependencies

| Need              | Choice                                                                                                   |
| ----------------- | -------------------------------------------------------------------------------------------------------- |
| Drawing           | Plain Canvas 2D. A few hundred props, walls and tokens are nothing for it                                |
| Pan, zoom, drag   | Pointer Events, they cover mouse, touch and pen in one API                                               |
| Grid and hex math | Written here, about 100 lines, after Red Blob Games' hex guide                                           |
| Visibility        | Written here, after Red Blob Games' 2D visibility article                                                |
| Image resizing    | `createImageBitmap` and a canvas, `toBlob('image/webp')`                                                 |
| Photo capture     | `<input type="file" accept="image/*" capture="user">`                                                    |
| Backend           | `convex`, `@convex-dev/auth` and its `@auth/core`, loaded only by the signed-in pages, never by the demo |
| **QR code**       | **`uqr`**, a tiny dependency free generator, loaded only when the QR button is pressed                   |

### Performance and the renderer

Canvas 2D is drawn by the GPU in every current browser. Measured at 4K: a normal frame 5.5 ms, a
frame where a walk rebuilds the fog 13 ms, both inside 60 fps. Two things made it slow before,
and are worth remembering:

- **Big blurs are expensive.** The fog is drawn at 24 pixels per cell, blurred, then stretched;
  at 2048 pixels across the blur alone took about 100 ms.
- **Stretching to 4K costs per stretch.** Fog and smoke are combined on the small canvas so one
  picture is stretched per frame, with the browser's plain smoothing ('high' cost four times
  as much and looks no different on blurred fog).

`?debug` shows frames per second and milliseconds per frame on any device, for checking the
table screen and phones.

**No three.js.** It is a 3D scene graph, and none of it would be used. If a device ever runs
short, the next step is plain WebGL2 with a few shaders and no dependency, in this order:

1. The fog and smoke in one fragment shader, with the explored mask as a texture: almost no
   work per frame on the CPU, which helps phones and their batteries most.
2. Sight on the GPU with shadow geometry (a dark quad stretched away from the light behind each
   wall), for maps with thousands of walls, where the CPU sweep is O(walls²).
3. Batched props, for maps with hundreds of large ones.

Only `map/render.ts` and `map/fog.ts` draw, so that switch leaves everything else alone.

---

## 14. Build order

The proof of concept is the whole plan: all phases, in this order. Each phase ends with
something usable, so the doable-or-not answer shows up early (phase 1 and 3 hold the hardest
parts: the engine and the fog).

### Phase 0: Setup

- A Convex project on the free plan, Convex Auth with Discord, see README.md.
- Folder, three lazy routes, `noindex`, empty pages.
- Check `npm run build`: the TTRPG code is only in its own chunks.

### Phase 1: The map engine

- Camera with pan and zoom, background picture, square and hex grid.
- Grid math, path building, feet counting, spawn rings.
- `map.check.ts` with asserts for the math, run with `node src/personal/ttrpg/map/map.check.ts`.
- **Done when:** a hard coded scenario can be panned and zoomed on a phone and on the 4K screen.
- **Built.** Try it at `/ttrpg/edit?demo`, with a switch between square, pointy hex and flat hex.
  Creature footprints wait for phase 5.

### Phase 2: The editor

- Discord sign in, host check, Ask to host, owner approval list, dashboard with sessions.
- Scenarios, `.dd2vtt` import, background upload, grid and grid alignment, props, walls, doors,
  spawn.
- Autosave, undo and redo.
- **Already built, in `/ttrpg/edit?demo`:** Edit and Play modes; the tool rail (move, walls,
  erase, doors, spawn, grid) with V W E D S G as keys; the grid panel with box alignment; the
  scenario list (new, import, rename, duplicate, delete, switching respawns the tokens); undo and
  redo; the `.dd2vtt` import; doors that the game master opens with a click in Play mode. The
  tools live in `map/tools.ts`, so the self-check clicks them too.
- **Props, built:** no built-in set; game masters upload the human-made art they own (P in the
  rail). Drag a picture onto the map, or pick it and click to place it, one cell big; then move, scale
  from the corner, turn from the top handle, Delete to remove. Snaps to cells, half cells and 15
  degrees unless Alt is held. A whole drag is one step to undo. The maths is in `map/props.ts`.
- **Backend, built on Convex:** sign in with Discord, Ask to host and the owner's
  approval list, the dashboard with sessions (new, open, delete), the editor loading a session
  and autosaving the changed scenarios, maps from a plain picture, and map and prop pictures
  shrunk to WebP and uploaded, with the prop library kept per game master. Tried on the dev
  deployment: signing in, owner approval and a saved session that survives a reload.
- **Since then:** round walls for trees and pillars (Round in the walls panel), erased as one;
  the grid offset kept under one cell, as more only renumbers the cells; and the gear beside the
  modes, with every shortcut and the size of the controls on this screen (`components/Settings.tsx`).
- **Done when:** a session with two scenarios can be built and survives a reload.

### Phase 3: Fog of war

- Line of sight, the lit and explored layers, fog preview in the editor.
- **Done when:** a test token behind a wall cannot see the other room.
- **Built, ahead of phase 2.** In `/ttrpg/edit?demo`, drag either token and the fog opens around
  it; both tokens light the map together, and Reset fog forgets what was seen. Still to come with
  later phases: the reveal fade-in (phase 6) and syncing what was seen (phase 5).

### Phase 4: Going live

- Password, Start and Close the table, play mode, QR overlay.
- Join page: anonymous sign in, password, name and picture, spawn placement.
- Tokens on every screen, live. Scenario switch respawns everyone.
- **Done when:** two phones can join and both appear in play mode on the 4K screen.
- **Part 1, built:** Start (with the password), Close the table and the QR code beside Edit and Play; the
  map switcher in the play dock, which respawns every player on the new map; the join page
  (anonymous sign in, password, then name, ring colour and picture), placed on the server in
  `convex/play.ts` with `map/spawn.ts`; tokens live on every screen, moves written once and
  walked everywhere, Freeze for real. Tried with one browser as a player on dev.
- **Part 2, built:**
    - The phone opens on its own token, about 8 cells across, with a ring in its colour that
      breathes (still, for reduced motion). See `focusOwn` in `map/view.ts`.
    - Monsters and NPCs from the Monsters button in the play dock (`components/Monsters.tsx`): a
      name, size, ring colour, picture, and hidden or not, added in the middle of the GM's screen.
      Hide, show and remove them from the same panel, drag them on the map.
    - Players only receive monsters a player can see and the GM has not hidden. The server keeps
      an `inSight` flag on each monster (`convex/sight.ts`), redone by every write that changes
      sight, with a line test (`inSight` in `map/visibility.ts`) that agrees with the polygons.
    - The explored fog is shared: the GM's table screen saves what was seen 1.5 s after it last
      changed, merged on the server (`fog` table, `play.saveFog`), and every screen and reload
      starts from it. Reset fog raises an epoch, so every screen forgets and a stale save is dropped.

### Phase 5: Movement

- Path drawing with feet, Move and Cancel, the walk animation, fog following, explored mask.
- Creature sizes and footprints, Freeze, GM dragging and NPC tokens, ruler.
- **Done when:** a player walks into a dark room on their phone and it opens up on the TV.
- **Built, ahead of phases 2 and 4, in Play mode of `/ttrpg/edit?demo`:** drag from a player to
  draw a path (5, 10 diagonals, red past their speed), Move or Cancel, the walk with fog
  following it, sizes with real footprints (`map/size.ts`, the demo's Large ogre), monsters
  hidden until a player sees them and dragged freely by the GM, Freeze, and the ruler. A move is
  `{ x, y, path, movedAt }` on the token and every screen plays it (`map/walk.ts`), so phase 4
  only has to put that in Convex, done in phase 4.

### Phase 6: Play mode polish

- Wake lock, full screen, auto hiding toolbar, Peek, Reveal area, Reset fog.
- Then the first real session, and a list of what felt clunky.
- **Built, in Play mode of `/ttrpg/edit?demo`:** the dock (Ruler, Reveal, Peek, Freeze, Reset
  fog, full screen), Peek while the button or Space is held, the screen kept awake, controls
  that fade out after 3 seconds without the mouse, fog changes that blend in over 600 ms, like fog clearing, and
  the `?debug` frame display. See `components/PlayDock.tsx` and `components/useScreen.ts`.
- **Since then:** players see from a small lamp of five points, so light stops crisply at walls
  while shadows past a corner fade (`lampOf` in `map/fog.ts`), and seen before is cut to what
  was lit, so neither shows through a wall. Tokens fade in and out like the fog. The cloud button
  in the dock opens how the fog looks (`components/FogPanel.tsx`): how fast it clears, softness,
  how much of seen rooms shows, far haze and smoke, saved per session (`play.setFogLook`) so
  every screen looks the same.
- **Reveal's pop-out:** uncover or hide, with a box or a circle. The circle is for a thrown torch
  or a light spell: drag from where it lands out to how far it shines, in whole cells, stopped by
  walls. Hiding forgets what was seen there on every screen, by raising the fog's epoch like a
  reset (`forget` in `play.saveFog`); what a player sees right now stays seen.
- **Pings:** hold still on an empty spot for a moment, on the table screen or a phone, and rings
  spread from it on every screen, in the player's colour or the GM's. One row per session in
  `pings`, the last ping, at most two a second; a screen only flashes pings that arrive while it
  is open (`ping` and `sendPing` in `convex/play.ts`).
- **Live paths:** a player's path shows on every other screen while it is drawn and until it is
  walked or dropped, in their ring colour with its feet. One row per token in `drafts`, gone after
  five minutes without a change (`drafts` and `draw` in `convex/play.ts`).

---

## 15. Open questions

Decided:

- **Backend:** Convex on the free plan. No credit card, no pausing, hard limits instead of a bill.
  Firebase's Storage and Cloud Functions need the paid Blaze plan, Supabase pauses free projects
  after a week without use.
- **Image storage:** Convex file storage, 1 GB, pictures as WebP, maps at most 3072 px and props 1024 px.
- **What the players look at:** the Player view, on any screen they can see, while the GM runs
  the session from the GM view, see 12. No separate table app or GM device. In the first version
  the players saw the GM's screen.
- **Scenario switch:** every player goes back where they stood on the new scenario, or to its spawn
  point the first time.
- **Fog:** smoky shadow (never flat black), dimmed for seen before, clear for seen now. Sight is
  unlimited up to walls, with soft blurred edges and a light haze in the distance.
- **Diagonals:** 5, 10, 5, 10 by default, or 5 each as a grid setting.
- **Hosts:** fellow GMs can host. They ask from the dashboard, you approve.
- **Sign in:** Discord only, through Convex Auth. Only GMs sign in, and they all have Discord.
- **NPCs and monsters:** a name and a picture, round with a border. HP, AC and stat blocks come
  in 12.
- **Props:** no built-in set and no AI-made art; game masters upload the art they own.
- **Route:** `/ttrpg`, one general name for every system.

- **Proof of concept:** the full plan, phases 0 to 6.
- **Creature sizes:** from the start, Large 2x2 up to Gargantuan 4x4, with real footprints.
- **Movement:** free for everyone, with a GM Freeze button for combat.
- **Maps:** mostly Dungeondraft and Dungeon Alchemist, so `.dd2vtt` import and doors are in the
  first version.

Still open: nothing that blocks phase 0.
