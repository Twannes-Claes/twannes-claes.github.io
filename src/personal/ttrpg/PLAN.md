# Tavrn: the spec

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

How the app works now, for what the code does not show itself: the rules, the reasons and what was
tried and dropped. Where this and the code disagree, the code is right. [TODO.md](TODO.md) is what
is left to build, [README.md](README.md) the routes and the setup, [CLAUDE.md](CLAUDE.md) the look
and the shared pieces.

A built item adds only the rules it brings, to the part it belongs to. No diary, git keeps that.

## The idea

A battle map app for tabletop sessions at a real table: a big screen on the table, and everyone's
phone as their controller. Like Roll20's map, with less clutter, and its own look rather than
Roll20's.

- A **session** is a set of **scenarios**, one battle map each. The GM prepares one, then plays a
  copy.
- The GM runs it from the **GM view** on a laptop. The players look at the **Player view** on any
  screen, and join from their phone with a QR code and a password.
- Not tied to one game: the rules it needs, 5 ft cells and 5, 10 diagonals, are shared by the common
  systems. The app counts and shows, the table decides: going past a speed warns and never blocks.
- The server never sends a screen what it may not show. Hidden monsters, numbers, notes and whispers
  are left out by the query, not by the page.

## Routes and bundle

- GitHub Pages only serves files that exist, and every route is prerendered, so the session id goes
  in the query string: `/tavrn/edit?s=`, `/tavrn/join?s=`. A path with an id would be a 404.
- Three lazy routes. The join page is the one phones load, so no editor code gets into its chunk.
- Everything that touches Convex is reached through a dynamic `import()`. The demo and the prerender
  never load it.
- `?demo` runs the same editor on `services/demo.ts` and `components/useLocalTable.ts`, a table in
  the tab that answers with the server's own rules from `map/` and `content/`. A rule goes there,
  once, not in `convex/` alone. The test players use it too, only while the
  session is not live.
- The changelog and roadmap are hand-kept Markdown read by `services/notes.ts`, which knows only
  headings, items, text and bold. Both pages are public and load nothing of the account.
  A version counts as released once its heading has a date, and a changelog link previews the newest one.
  The roadmap holds only what is still to be built, without dates or promises.
- `map/` is plain TypeScript without React, so `map.check.ts` can test it, and it never runs during
  the prerender.
- Opening a session was slow because each step waited for the last: signed in, then the session,
  then the live queries. They now start together, and `preloadSession` in `src/routes.tsx` fetches
  the Convex part beside the page. The dice and YouTube load only when used, and `vite.config.ts` drops the
  preloads the prerender adds for them.
- What still hung was the connection, not the server, where `load` and `status` take under 0.1 s: a sign-in
  refresh that failed never tried again, and a socket that never opened held for a minute, see `services/backend.ts`.

## Backend

Convex on the free plan: no credit card, never paused, and hard limits instead of a bill. Firebase
needs its paid plan for files and server code, and Supabase pauses a free project after a week
without use.

- **Writes are few.** A move is one write, when it is confirmed, with its path, and every screen
  plays the walk itself. Paths and rulers being dragged go at most every 150 ms, and lines every 400
  ms, as each send makes every screen read every line again.
- **Reads are kept apart.** The fight, the group check and the notes read are in `tableState`, off
  the session, so a turn ending reruns only `play.status`. The fog has its own document, so saving
  it never rewrites the scenario.
- A scenario is one document, so the autosave sends only the maps that changed, and undo is a stack
  of earlier copies. A document holds 1 MB, which fits a few thousand walls.
- **Pictures** are the bulk of the traffic. The browser shrinks them to WebP: maps 3072 px, as a 4K
  table screen shows a whole map at most 2160 px tall, props 1024, handouts 2048, a player's chat
  picture 1600 and tokens 256. They are kept as storage ids and loaded through the `/picture` route
  of whichever deployment the browser talks to.
- A file goes with the last row that shows it (`dropShared` in `convex/usage.ts`), as copies of a
  session share theirs. One uploaded and never claimed is swept.
- Every hour's sign-in refresh leaves a token that Convex Auth only deletes on sign-out, so a daily
  cron clears the old ones.

## Accounts and access

| Who    | Signed in with                 | May                                                      |
| ------ | ------------------------------ | -------------------------------------------------------- |
| Owner  | Discord, the id in `OWNER_ID`  | Everything a host may, approve hosts, read the feedback  |
| Host   | Discord, approved by the owner | Build and run their own sessions                         |
| Player | Nothing, or Discord            | Join with the password, play their own token and summons |

- Hosts ask from the dashboard, so adding a fellow GM never needs the Convex dashboard. The owner's
  id is an environment variable, so nobody can approve themselves.
- Every query and mutation starts with a helper from `convex/access.ts`. Someone else's session
  reads as missing, so ids do not leak. The live queries return null rather than fail, so a page
  shows a message instead of a crash.
- Players sign in anonymously, which makes them the same user on that phone after a reload.
- **The password** is checked on the server. After ten wrong ones in a minute a session takes no
  tries, the right one included, until the minute is over. It is not in the QR code: the GM says it
  out loud.
- **A move** starts at the token, stays on the map and never crosses a wall that blocks it, by the
  same `pathBlocked` the view draws by.
- **Uploads** are checked for type and size before they are kept. A player's go through routes in
  `http.ts`, checked before anything is stored, as an upload address takes any size.
- **Rates** are in `convex/limits.ts`, well above what a table does, so a script cannot eat the free
  plan. A new anonymous sign-in would start its count over, so the rates open to someone not at a
  table, feedback and uploads, also count every anonymous player together. One who joined a table
  keeps only their own count, so a script cannot lock the players out.
- The owner can view the main menu as a host or as someone who is no host yet. Only what shows
  changes, never the rights or the data, and a reload shows their own again.
- The trailer is a small row in Try it first, on purpose not a big picture at the top. A host has no
  use for it and does not see that card.

### Player accounts

Optional: signed in with Discord, a player's characters are kept, and they are the same player on
any phone. The password is still asked.

- Offered on the password step, so Discord sending the browser back loses nothing typed.
- Joining saves the character. It owns its picture, so deleting a session never takes it.
- Its name, ring colour, picture and size are the same everywhere: changed in the main menu they
  reach its token at every table, and changed in the Me tab they reach the character. The numbers do
  not cross over, so nothing resets the HP at a table. A size the GM gives is for that table only.
- A player without an account changes their token in the same form, for that table.
- A phone that forgot an anonymous player lists the characters at the table after the password, to
  take one back instead of making a second. A signed-in player's is never on that list and cannot be
  taken.

### Player notes

A private notepad per saved character, so only for a player signed in with Discord. Nobody else can
read it, the GM included. Text the server does not have yet is kept in the browser, and notes
written on two devices at once are both kept. They go with the character.

## The editor

### Maps

- **Import** of `.dd2vtt` files is the main way in, as Dungeondraft and Dungeon Alchemist both
  export it: picture, grid, walls and doors at once. The lights in it are ignored.
- **Add maps** brings maps in from any of the GM's sessions, with their monsters, music, weather and
  notes. Always a copy, never linked. Only what was prepared comes along: no players, explored fog
  or anything they left behind, and a monster from a played session comes at full health. There is
  no list of template maps: a GM who wants one keeps a session for it.
- A map can be open in Edit while the players are on another. Going to the GM view or Player view
  opens the one the players are on.
- Autosave a second after the last change. Closing the tab before that asks first. One drag is one
  step to undo.

### Grid changes

Tokens, walls, props and the spawn point are stored in world pixels. Walls and props belong to the
picture and stay when the grid changes, as lining the grid up with it is what the panel is for. What
stands on cells moves along: the spawn point and every token on the map, shown or not.

- `carried` in `map/grid.ts` is exact, so carrying in steps lands where carrying at once does. That
  is why no stored offset is ever wrapped: it would look the same and carry every token back a cell. The
  panel holds a typed one under one cell instead, and only shows it wrapped, as lining the grid up on the
  map can leave it many cells off (`changeGrid`).
- A token never looks for room elsewhere, or it would hop about during a drag. One carried across a
  wall shows as stuck.
- A saved session's tokens move in `sessions.save`, in one transaction, and undo brings them back
  the same way. Until that save the editor shows them where it will put them.
- A new kind of grid carries nothing.

### Walls and doors

- A wall blocks sight, movement or both. Round walls, for trees and
  pillars, are erased as one.
- A door is a wall with a flag: closed it blocks both, open neither. A window is one whose light the GM
  sets for while it is closed, open it always lets light through. Locked, either stays closed, for the GM too, and a player only
  learns it by trying. A player opens and closes one their own token stands next to, whenever they may
  move, never from across the map. On the table screen any player's token next to it will do, and only the GM
  view opens them all. The GM view marks every one over the fog with a small icon, round for a
  door and square for a window, on a thin line in its own colour, with a closed eye on a window that
  lets no light through. Players see only the icon, without a lock, and only
  while their token is near, clearer with every step until it can be opened, unless the GM turns that off: an icon on every door broke the
  mood, and a phone has no hover to show it with. A token this screen shows covers the icon, though
  the icon is over the fog and the token under it.
- A hidden one is a plain wall to players and on the table screen, closed and dark, or light through it
  would give it away. It opens only once the GM reveals it, so a stray click never does. Revealed,
  it stays locked, and a window dark, until the GM changes that.

### Props

- **No built-in set and no AI art.** The free packs are pixel art or too small for a 4K screen, and
  the good painted ones may be used but not shared in a public repo. So every GM uploads the
  human-made art they own to their own library, for all their sessions.
- In the GM view only a prop marked **Movable** drags, so a click on a barrel never moves it. The
  move is an edit, saved with the map and undone like one.
- A **hidden** prop, like prepared loot, is faded for the GM and never sent to the players.

### GM notes

Pins with a text, saved with the map and pinned only in Edit. `play.scenario`, the only query that
gives a scenario to anyone but its host, takes them off.

- The eraser's box leaves notes alone, as it could sweep one up unseen.
- A note opened in a live game turns paler for the rest of that game, on every GM screen. Opened in
  Edit it does not count as read.
- The pins are page buttons over the canvas rather than drawn, so hover, focus and the card come for
  free.

### Mist and weather

- **Mist** is an area with a colour and a density, drawn over the fog of war with the fog's own
  smoke. It does not block sight: it hides by its look. Blocking would mean sight polygons that clip
  at a soft edge, worth it only if the table asks.
- **Weather** is per map and falls the same everywhere, so it gives nothing away about the fog. It
  has a canvas of its own, so the map never redraws for it. It draws at 60 frames a second: at 30, a
  snowflake close by jumped 4 to 5 pixels a frame and stuttered. Reduced motion leaves it out.
- **Sky** is the light over a map, one slider from grey to sunny, drawn under the weather in the same canvas, so any
  two combine at no extra cost. It is only a look, not light and dark to see by, see Lights in TODO.md.

## Fog of war

| State       | What players see                                             |
| ----------- | ------------------------------------------------------------ |
| Never seen  | The colour around the map, opaque, with smoke drifting in it |
| Seen before | The map, dimmed. Monsters there are not shown                |
| Seen now    | Everything but what the GM hides, hazy towards the far edges |

The UI always calls it **Fog of war**, so it is never mixed up with mist.

- **Shared:** what one player sees, everyone sees. Sight runs until a wall, with no range, as battle
  maps are small enough for that.
- **Seen now** is worked out on every screen from where the tokens are, every frame, so it slides
  open along a walk without a write. Players see from a small lamp of five points, so light stops
  sharply at a wall while a shadow past a corner fades.
- **Seen before** is a small bitmap, saved by the host's screens, the GM view and the Player view's
  own window, and merged on the server. It is cut to what was lit, so it never shows through a wall.
  A walk marks it from stops a quarter cell apart along the path, not where a frame catches the
  token, so every screen marks the same and the shared fog adds nothing a moment later.
- **Hiding or resetting** raises the fog's epoch, so every screen forgets and a late save is
  dropped. What a player sees right now stays seen.
- **Monsters** reach a phone only while a player sees them. The server keeps `inSight` on each,
  redone by every write that changes sight, with a line test that agrees with the polygons.
- The walls are sent to players, as the map picture shows the whole level anyway.
- The GM view dims the fog, so the GM sees through it and still sees what the players see.
- **Never seen** takes the map's "Around the map" colour, so the map's edge melts into it and the GM
  sets the fog's colour there. Its smoke is a shade lighter, or darker on a light colour, and thins
  out towards the border in an oval, so it draws no frame. Nothing of the map shows through it, on
  purpose.
- **Seen now** dims towards its own edge, at a wall too, without light crossing it. The fade is a
  quarter of a cell at most, or a thin strip of light through a door blurs away.
- The whole fog gets a pixel of blur, so a hard edge shows no steps once stretched, and a frame in the
  colour around the map hides the stretched canvas's fading outer pixels.
- **Off**, a switch per map, for a town in daylight: every monster not hidden counts as seen, and
  nothing is lit or remembered, so switching it back on shows what was explored before.
- **Reveal** uncovers or hides a polygon or a circle. The circle is for a thrown torch or a light
  spell, so walls stop it.

## Movement

- **A path** is dragged from the own token, a cell at a time. Retracing takes a step back, a fast
  flick is filled in, and a step through a wall is refused. Letting go asks Move or Cancel. Ending
  on a taken cell is not allowed.
- **Speed** only colours the line past it: the GM rules on dashing.
- **Feet:** on squares, diagonals cost 5, 10, 5, 10, counted over the whole path, with straight
  steps not resetting the count. Or 5 each, per map. On hexes every step is 5. Without a grid it is
  the line's length.
- **The GM** walks any token along a path like a player, or drags it freely with Alt, through walls
  and onto anyone. In Edit every drag is free.
- A path being drawn shows on every other screen, in the player's colour with its feet.
- The trail is flat and dashed, up to an X, and red dots past the speed. Beads, outlines and a big
  number looked generic. Whoever draws a ruler has it in their own colour on every screen.

### Creature sizes

Tiny to Medium take 1 cell, Large 2 by 2, Huge 3 by 3 and Gargantuan 4 by 4. On hexes that is 1, 3,
7 and 19. Tiny ones could share a cell in the rules, one each keeps it simple.

- The whole footprint moves, so a Large ogre cannot squeeze through a gap of one cell or slide a
  corner through a wall. Sight is from its centre.
- **Arriving** (`spawnSpots` in `map/spawn.ts`): the nearest spot from the spawn point where the
  whole footprint fits, reached without crossing a wall. With none, it lands on the spawn point
  anyway rather than being refused.
- **Growing** takes the nearest room from where it stands, never past another token.
- **Stuck**, a wall between two cells a token covers, is worked out from where it stands rather than
  stored, so a spawn, a resize and a drag all count. The phone says the GM has to move them, and the
  GM view rings the token.

### Freeze

Stops every player's moves and attacks until the GM lifts it, on top of a fight too. The GM still
walks monsters, and drags a player with Alt.

## Playing a session

### Played sessions

Playing never changes a prepared session, so it can be run again with other people.

- **Start** copies it, with its maps, monsters and settings, into a new session named with the date,
  in one mutation, so a failure leaves no half a game. Start again makes a fresh copy. Later changes
  to the prepared one do not reach games already started, whose own maps can still be edited.
- **Close the table** sends the players offline and keeps everything, a fight and its log too. Only
  what lasts a moment goes: rolls, a group check, rulers, paths, pings, spells and drawings. Closed,
  the server gives a player nothing.
- **Continue** opens the same table with the same QR code, with a new password if the GM wants one
  for another group. Nobody is back by themselves: every player gives the password again, also on a
  phone left open. A rejoin in one tap was turned down, as it is less secure. Whoever was removed
  may join again too.
- **Away** is a player who has not given it yet. For the server they are not at the table: their
  token and companions are off every screen, nobody sees through them, and they take no seat. The
  password brings back their own character as it was, never a second one, where it stood or in the
  nearest room.
- Closing a game no player ever joined deletes it, asking first if the GM changed something in it.

### Session files

A GM downloads a prepared session as a `.tavrn` file, as deleting a session takes its pictures along.

- Only what was prepared goes in, like Add maps: no players, chat, fights, explored fog, password or
  anything about a person. A played session cannot be downloaded.
- Putting one back always makes a new session, whole or not at all. Props, presets and music the
  library still has are used again rather than doubled, a preset as it is there now.
- **An old file opens for good.** Any change to what is in a file, also through a new field in
  `convex/schema.ts`, needs a new version: follow the steps at the top of `services/sessionFile.ts`.
  The tests open a kept file of every version, and fail on a field that is not in the newest.
- A file can come from anyone, so the server checks all of it before a picture is sent, and again
  with the pictures.

### GM view and Player view

- **GM view:** everything. What a turn needs is in front in the dock, the rest is in its Table
  drawer.
- **Player view:** the session as the players may see it. It is a link, so Ctrl+click or a middle
  click opens it in a window of its own for the **table screen**: the join page with `?table`, for
  the session's host only, with nothing but the map, as the GM has the rest. Moving tokens, opening
  doors and pings still work there.
- **A GM who joins with a phone** is a player like any other there: the same map, chat and dice, the same rules.
  Only the GM view and the table screen are the GM's, so a new call from the phone says it comes from one.
- A door turned by a player or on the table screen is saved by the server and told to the open editor, whose
  next save would otherwise undo it. A save says which turn it knew of, so one already on its way undoes none.
- Controls fade when the mouse rests, so the screen shows just the map. The tray does not, as a drag
  from it moves no mouse and would lose its tile. Nor do they in the GM view on a phone, where a finger never
  rests on the map and bringing them back would cost a tap every turn.
- **The GM view on a phone** is one bar of icons with what a turn needs, and Next turn while the turns run.
  The map tools and Table open as low strips on it, and a panel stands above it, never over it. A tap on the map closes the panel.

### Joining and switching maps

- Joining is short steps, not one long form: the password, then the character.
- Switching maps puts each player back where they stood on it, or at the spawn point the first time.
  A spot taken or walled in since counts as the first time. The server places everyone in one write,
  so two phones never race for a cell.
- **Without a spawn point** a map is just to look at, like a world map: at the table it shows no
  token and no fog of war. The players still go to it, unseen, around the spawn point it keeps, so
  joining there and giving it a spawn point back need no rules of their own. A phone gets only its
  own token, for the Me page.
- **Moments:** another map fades in under its name, and a fight starts with "Roll initiative!" on
  every screen. Never on opening, a reload or joining late. The name is the one the GM gave the map.

### Pings and calls

A long press flashes a spot on every screen. Held a second longer by the GM it calls everyone there:
every phone and Player view glides to it at its own zoom, as whoever looks elsewhere misses a ping.
The ping and the ring that fills while the GM holds share one clean sonar look, not the paper one:
play reads the same in both styles, and flat arcs stay cheap. A phone's own token gets no ring of
its own: the camera opening on it is enough.

A ping, spell or hit leaves the server after 5 seconds (`effectLife`), so nobody who joins, reloads
or wakes a phone gets an old one. Never compare its time with a screen's own clock, which may be off.

### Rulers and areas

- Measure, line, circle and cone, for everyone, live on every screen while dragged. Measure follows
  the cells and only measures; with Alt or Snap off it is the straight distance. The other three are areas, with the elements and Hit, and reach in
  whole cells. A circle or cone starts on a grid corner or a cell's middle, a line, straight and one
  cell wide, in a cell's middle.
- The cone follows the system: in 5e as wide as it is long, in Pathfinder 2e a quarter circle,
  straight or diagonal.
- **Height** counts. From or to a token off the ground, the height between the two ends is a third
  direction: the longer of the two in feet, plus every second cell of the shorter with 5, 10
  diagonals, and nothing more with equal diagonals or on hexes. 20 ft across to a token 30 ft up is
  40 ft. Without a grid it is a straight line through the air.
- A GM ruler, area or spell that starts or ends on a monster the players cannot see only reaches GM
  screens.
- **Spell effects:** an area let go offers five elements, each played in it on every screen for
  three seconds. Only a look. The noise is seeded by the cast's time, so every screen plays the same
  one.
- **Hitting an area:** Hit, beside the elements, picks every token in the shape that this screen
  shows, friends too, never the attacker. A token is in it when the middle of any of its cells is. A
  cone leaves out the spot it comes from, a line who it starts on. An element picked with the damage
  or the heal plays only if it goes through, in a fight or out of one, and what it would give away is asked before the hit takes the
  dead off the map.

### Drawings

Freehand lines, for a trap someone found or a plan. A player erases only their own, the GM any.
Never saved with the map, and closing the table clears them.

### Game system

A session is D&D 5e, Pathfinder 2e or Other, which plays as 5e. It changes only what the games do
differently: the conditions and death saves, the cone, ties and bonuses in initiative, what a stat
block holds and advantage on the dice.

### Health and stats

- Players, summons and monsters have HP, temp HP and AC. A monster without HP has no numbers and
  shows no damage. The GM sees every number, a player their own and their summons'. Of everyone else
  they get only how hurt it looks: hurt, bloodied at half, critical at a quarter, down at 0.
- **Players see each other's HP** is a table setting, off by default as not knowing is more
  immersive. On, players and the table screen get the HP, temp HP and AC of every player, never of a
  monster or someone else's summon. Off, those numbers never leave the server.
- **Hit / Heal** is one button, for one target or many at once. Damage takes temp HP first, healing
  stops at max. A hit reaches 50 tokens, so a big area leaves nobody out quietly.
- **Who may hurt:** a player damages anyone they can see while a fight is on and it is their turn.
  Out of one only themselves and their own summons, for a trap or a potion gone wrong (`mayHurt`).
  Healing is always allowed out of a fight. The GM hits anything at any time.
- **The GM's hit comes from a token:** whose turn it is in a fight, else the GM, unless another is
  picked. It is logged under that name, and each target shows its distance from it.
- **Half** for who saved, per target, rounded down, so half of 1 is nothing. Never half a heal.
- **At 0** a monster dies and leaves the map, as a dead mini comes off the table. One with **Goes
  down at 0**, for an NPC to save or a foe to question, lies down like a player. A player stays on
  the map and keeps their turn.
- **HP and AC** under a token never get wider than the cells it stands on. Zoomed out they shrink
  whole with the map, too small to read, rather than cover a neighbour or change shape.
- **Rest** gives full HP, no temp HP and no conditions: the GM's for every player or one, a player's
  for themselves, under their numbers in the Me tab as those are what it changes. Leave table stands
  alone at the end there.
- **Auras** count from a token's edge, as both systems do. They are drawn under the tokens and the
  fog, so one never shows where its token does not. A label only: nothing follows from it.

### Blood

- Pools where someone died or went down, and trails behind a bloodied token. Only blood, and no
  loot, as nothing drawn would match every map's art.
- Every screen draws the trails itself from how hurt a token is, so they cost no writes. Players get
  a monster's pool only if they saw it die.
- Pools stay until the GM clears them. On the ground and on tokens switch off apart, for the whole
  table.

### Conditions

- The 5e list, with Concentration, or the Pathfinder 2e one with its values. Everyone sees them on
  any token they see. The GM sets anyone's, a player their own and their summons'.
- They stay until taken off, nothing counts rounds down. A token keeps what it has when the system
  changes.
- **Invisible** hides a token from the other players, by the same rule as a hidden monster
  (`shownTo` in `convex/sight.ts`): no token, turn, path, ruler or hit of it reaches them. Its sight
  still clears the fog, and the others can still whisper to its player.
- **Death saves** are conditions too: successes and failures in 5e, Dying and Wounded in Pathfinder
  2e, where the GM calls death, as Doomed moves it. Healing above 0 clears the saves and Dying. A
  table setting hides them from the players.

### Initiative

- **Start** asks every phone for its roll. **Begin** starts the turns once the GM says so. A player
  without a roll by then, or who joins later, sits the fight out and moves freely, until the GM
  types one for them. The GM can type any roll.
- Only players are held back: all of them while the rolls come in, then those in the order whose
  turn it is not. The GM moves and hits anything at any time, for corrections and reactions.
- **Ties:** players first in 5e, monsters first in Pathfinder 2e, as its rules say. The GM can swap
  neighbours, so the order is kept as a list rather than sorted each time.
- **The order** is on the GM view only. A hidden monster's turn reads as an enemy turn elsewhere.
- **Bonus:** what the player filled in as their Initiative, in any system, as a feat can have them
  roll another skill. Else from the stat block, else Perception in Pathfinder 2e.
- A map switch ends the fight. Closing the table only pauses it. After Continue the turns skip who
  is away and keep their place. A turn that was theirs waits for the GM to pass it on, so typing the
  password a minute late loses nobody a turn.
- **Up next** is a table setting: the phone of whoever comes next says so, to plan their turn.
- **The turn ring** is the ruler's dashes going round the token. Gold arrowheads and fading arcs
  were tried and did not fit the look.

### Hit log and undo

The GM's list of the fight's last 20 hits, cleared with it. Undo has no confirm: it is for a number
just mistyped, and costs nothing to redo. It goes newest first, never an older one alone, which
could undo what a later hit built on.

- It takes back exactly what the hit did, a killed monster, a summon sent off and the blood
  included.
- A token untouched since gets back exactly what it had. One hit, healed or edited since gets back
  only that hit's own change. One removed since stays gone.
- The server refuses a hit already taken back, so a double press takes back one.

### Group checks

The GM writes what to roll and why, and the phones picked ask for one number. Only the GM sees the
numbers. An initiative roll asked at the same time comes first.

### Monster presets

Every monster comes from a preset: a stat block in Markdown, as the SRD and Homebrewery write it, in
the GM's library for all their sessions. The app reads only the few labelled numbers a token needs
and shows the rest as written. Deleting a preset leaves its monsters.

### Monster staging

- Monsters are placed in Edit, with the map, and always start hidden. The GM shows one when it is
  needed.
- The **tray** holds monsters ready beside the map, off the grid, in Edit and the GM view. They are on
  no map, so sight, turns, hits and the players' screens never see them. On a laptop it is a
  panel that folds to its title. On a phone it is one row of faces, which a button in the bar with
  their number opens, so nothing comes over the map by itself, and one can be let go on the button
  too. On both, monsters that differ only in their number share a tile with a count, so a swarm takes
  one, and one that was hurt, renamed or changed gets its own.
- A killed monster is gone from the game, and the prepared session still has it.

### Summons and companions

- A player token that belongs to another, so it sees through the fog and is seen like a player. It
  moves and acts under the same Freeze. It is not in group checks, and does not count towards the
  table's players.
- In initiative it has its own place. It takes its player's roll, unless the player or the GM types
  another for it. Called during a fight, or before Begin once its player rolled, it takes that roll
  too. On the same number it goes right after its player, before anyone else.
- On either's turn the player plays all their tokens, as in some games a companion acts on its
  player's command. **Hit / Heal** comes from the one whose turn it is, unless they pick another,
  and is logged under that name.
- Made on joining, sent off, or at 0 HP, it waits off the map until its player calls it. One may share its owner's
  space, like a mount and its rider.
- It wears its owner's ring colour, also when that changes.
- With Discord each is kept with the character as a companion, and comes along, off, to the next
  table. Its name, size and picture follow a change in the main menu, as the character's do. The GM removing one only takes it off the table.

### Dice

- The server rolls, so nobody picks their own numbers, and the dice are thrown to land on them. The
  last 20 rolls are a log for the whole table. The GM can roll hidden.
- The dice fall only on the screen that rolled, a player's in their ring colour. The rest of the table
  reads the result in the log.
- The initiative and check pop-ups turn into the dice and back, and the total fills the field.
- **Saved rolls** are a player's own, one roll each, named or not, in a tab of the Dice panel. They are kept with
  the saved character, or else with the token at that one table. Nobody else gets them, the GM included.

### Chat and handouts

- One table chat, whispers, and handouts: a picture or a letter from the GM to everyone or one
  player.
- The GM sees every whisper, unless the table setting keeps those between players private. The table
  screen and the Player view get only what is for everyone.
- Handouts are kept apart, the last 30, as a player looks them up later. The chat is the last 50
  messages.
- Rolls are not in the chat, they have their own log.
- **The GM colour** is a table setting, the same on every screen: the GM's chat, pings, rulers and
  pen. Each screen's accent is its own and only for its buttons and panels.

### Loot

- The party's coins and a list of things, in two parts: the **stash**, which anyone takes from, and
  what each character **carries**. Anyone adds. A player takes from the stash and puts their own
  back. Changing, giving and removing is the GM's.
- Every change is a quiet line in the chat, so the GM always knows.
- Amounts are in GP with two decimals: 12.34 is 12 gold, 3 silver and 4 copper. Party gold is the
  coins plus what the stash is worth, so it drops when a thing is taken. Only coins can be spent.
- When a player leaves, a saved character keeps its things for when it joins again. An anonymous one
  cannot be known again, so its things go back to the stash.

### Music

- **YouTube links**, for all the GM's sessions. Only the video's id is stored, never the audio. It
  plays in the GM's tab, so it goes on in Edit and while the panel is closed.
- **A map's own track** is on while the table plays there, and is never sent to players. What the GM
  plays by hand wins, over map switches too, and the map's comes back when it stops. Pausing the
  map's own lasts until the GM presses play or the map gets another track (`trackToPlay`).
- **Fight music** starts with the fight as the GM's pick and goes with it. Another pick during the
  fight stays after it, and a pick from before it does not come back (`pickForFight`). It plays in
  the tab that started the fight, so a reload drops it.
- **Quick sounds** are the GM's own files, up to 10 seconds and 24 in all. Only the browser checks
  the length, as the server cannot play a file. Built-in sounds were tried and left out,
  and so were sounds for spells, as every table wants its own.
- The panel has its own `Failsafe`, as a broken player once took the session down with it.

### Feedback

A bug or an idea, from the main menu or the gear, with the page, screen size and look it came from.
Only the owner reads it.

## Look

- **Each screen's own:** theme, accent and style, kept in the browser and never sent. The
  tokens follow the style; the map, the fog and the art stay as they are. The colour around a map is
  the map's, and every screen draws it.
- **The icon** is a hand-cut tankard in the red, cream and ink of the fight banner. The PNGs in `icon/`
  are made from its SVG, `discord.png` for the Discord application. Every page names its own icon in
  its `Head`, never `index.html`, as a browser shows the portfolio's when it finds both.
- **The installed app** has its manifest and icons in `public/tavrn/`, as a manifest's own addresses are
  not rewritten by the build and a phone checks them again later. The maskable icon is the tankard smaller
  on a full square, inside the circle Android may cut to. No `viewport-fit=cover`, so the phone keeps the page
  clear of its notch and home bar by itself. No service worker, as installing needs none.
- **On an iPhone** a link always opens in the browser, never in the installed app, which also keeps its own
  sign-in. On Android a link under `/tavrn` may open in the app.
- **A shared link's picture**, `icon/link-preview.jpg`, is the icon and the name on cut paper, in the
  middle as some chats crop it to a square. No map art, as that is someone else's.
- **Tokens** are cut paper in Tavrn and clean and round in Modern. An
  edge, then the colour, then the picture: the edge is cream paper, or in Modern white in the light
  theme and dark grey in the dark one.
  `TokenFace` is the same token in panels and lists.
- **A picture that sticks out** of its token does so at the top, and at the sides to the middle of the colour. A see-through
  picture is stored whole with its `cutOut`: where its figure is, measured once in the browser, and how far
  it stands out, so the switch and slider change it at any time without a new file. A new picture always
  sends its own, as an old one would not fit it. A picture without a `cutOut` is one without a
  see-through background or from before this: not square, it was cut to stick out, and the form can still
  change it, but what was cut off at the bottom only comes back with the file. Pressing a token
  still goes by its circle, so a head never takes a press meant for what is behind it.
- **Placing a picture** happens in a pop-up before it is cut, and only the square that shows is stored, so the map and
  the database know nothing of it. Placing it again takes the file again. A see-through picture is not
  placed: it is kept whole to stick out, and its figure already stands in the middle.
- **Styles** are Tavrn, the default, and Modern, a plain modern app. Anything else a browser still has
  stored, like the style before Tavrn, is Tavrn.
- **Tavrn is paper:** sheets cut by hand, lying on each other. A panel's cut edge is a border-image, grained like the sheet so it
  reads as one, as a clip-path would cut off the pop-outs in it. The sheet in the accent under it is a
  box-shadow, as a picture cannot take a colour from the page. No blur or filter on anything that moves or
  scrolls. The paper and its edges are small images baked from noise, soft mottling and short fibres,
  as SVG noise is drawn again on every frame a panel grows in a fold. Corners are cut with `corner-shape`; a browser
  without it rounds them slightly.
- **Lettering** is Skranji, for headings, the app's name and the fight banner. Text and numbers stay in
  Onest and JetBrains Mono, as they are read small. It never takes an outline: a big title is cream
  letters cut out and laid on the red, with a thin darker edge and a soft shadow. Inked round, it
  looked like a sticker.
- **The accent** colours what is picked, on or says yes, and in Tavrn also the sheet under every panel
  and card on the map, the ribbon and the fight banner. Until someone picks an accent it is the
  style's: red in Tavrn, purple in Modern.
- **Modern** lifts its cards off the panel, with a hint of the accent in both, and its headings are in
  the text's own ink. Small grey capitals were the faintest thing in a panel.
- **Whose turn it is** lies on a ribbon in Tavrn and a tint in Modern, with the name in one colour, as a
  ring colour on the accent is hard to read.
- **The fight start** is a torn banner in Tavrn and a plain band in Modern.
- **The cursor** is an arrow in the accent in Modern, with the system's hands. Tavrn inks its own arrow,
  and its hands as a cut-leather gauntlet: straight cuts, the outline and the cuff seam only, as more
  lines blur at cursor size. Light on Dark and dark on Light, as images in the stylesheet, as cheap as
  the system's. The map's tools name the hands by their variables, so they follow the style.
- `ttrpg.css` copies the portfolio's colours rather than importing them, so its stylesheet stays out
  of the app.
- The map comes first: it fills the screen, every panel floats over it, and the dark theme is the
  default, as a table is often in dim light.
- On a touch screen a small control takes presses a little outside itself, so it stays small to look at.
- On a touch screen the keyboard opens only on a tap on a field, never with a panel. Renaming is that tap.
- **A long press is a right click and Alt in one:** it opens a token's or prop's menu, and dragging on from
  there closes it and moves freely. In play the rulers and areas still snap, as pausing before a drag is
  common there. A second finger puts back what the first one drags. In Select a tap adds, as there is no Shift.
- **A finger places on lifting:** only a tap sets a corner, a note or a spawn point. A drag pans and a pinch
  zooms, also halfway a wall or with a note's form open. Walls' and Mist's panel makes way while a shape is
  half drawn for a bar with Done, as a small first corner is hard to hit again, and then comes back.
- **A finger held aims under a magnifier:** it places where it lifts, on the grid as a tap does, and a second
  finger drops it. A circle held pins its middle off the grid, and the next drag sets its edge, as one finger
  cannot set both. Snap and Straight are switches only on a touch screen, as a mouse has Alt and Shift there.
- **The grid is lined up on the map by two corners:** drags move it until Done, then size it from there until
  Done again, so either can be tried twice.
- Phones are held in one hand, so controls sit at the bottom. Haptics do nothing on iOS Safari,
  which has none.

## Performance and the renderer

Canvas 2D, with WebGL2 only for spell effects and weather. At 4K a normal frame took 5.5 ms, and one
where a walk rebuilds the fog 13 ms, inside 60 frames a second. `?debug` shows both on any device.

- **Big blurs are expensive.** The fog is drawn small, 24 pixels a cell, blurred, then stretched. At
  2048 pixels across the blur alone took about 100 ms.
- **Stretching to 4K costs per stretch.** Fog and smoke are combined on the small canvas, so one
  picture is stretched a frame, with plain smoothing: 'high' cost four times as much and looks no
  different.
- **A shader** paints a small canvas that the map draws like a picture, one stretch per effect, 2 to
  5 ms for a 20 ft spell at 4K. It is made in the background as the map opens, so the first cast
  does not freeze.
- **No three.js for the map**, it is a 3D scene graph and none of it would be used. Only the dice
  load it.
- **Shadows and cut edges are the dear part of a token**, not the paper of the panels. What stands
  still goes through `drawKept` in `map/kept.ts`, as a picture taken once. It must name everything
  its look depends on, and what moves by itself, like the drips, stays out of it. Only what is on
  screen has one, of 4 MB at most, as phones cap the memory canvases take.
- **A walk asks for every player's sight at each quarter cell**, so a wall only tests the rays that
  go its way, and the sight of whoever stands still is kept.
- If a device ever runs short, in this order: the fog and smoke in one shader, then batched props.

## Dropped

Asked for or built once, and not to be built again without a new reason.

- **Rectangle wall tool.** Chains of walls and the import cover rooms.
- **Bodies.** A killed monster's token left grey in its pool. At the table a dead mini comes off the
  map.
- **Darkvision and vision ranges.** Too much complexity for what it adds.
- **Condition rounds.** Typing rounds is more work than the table tracking "for a minute" itself,
  and Pathfinder's Frightened, the one that counts down by itself, did not pay for it.
- **Cube areas.** Line, Circle and Cone are enough.
- **Lights.** Did not feel right, see [TODO.md](TODO.md).
- **Peek.** The GM view's dimmed fog replaced it.
- **Effects as flat, inked art.** Spells and winds drawn like the map, in flat colours with outlines.
  Too stylized next to the ones we have, which stay.
- **Fire that burns out from the middle.** Tried with sparks drifting up, so tokens show sooner. The hole
  and the sparks both looked off. Nor flames that all rise up the screen, with dark red between them.
- **Other kinds of wind.** Fine streaks, clouds of dust, ripples over the ground and curling wisps. The
  soft streaks with leaves in them won.
