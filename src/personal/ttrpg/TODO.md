# Tavrn: to do

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

What is still to build, in order. A built item leaves this list, and the rules it adds go in
[PLAN.md](PLAN.md). Start one with `/feature` and its number. A new item takes the next free
number: 135.

## Tavrn on a phone

A GM can do everything on a phone, preparing and playing, with no tool left out. In this order, one session each.

**128. Install Tavrn as an app.** From a phone's home screen or a laptop it opens full screen, with its own
icon and name and without the browser's bars. A web app manifest for `/tavrn` only, never the portfolio,
with the icon in the sizes it needs. No offline use, as the table is live. To try on a real iPhone and
Android: signing in with Discord, and a join link, from the installed app.
The installed app is only Tavrn: it opens on `/tavrn` and nothing in it leads to the portfolio, also not a wrong
address or going back. A link to anywhere outside `/tavrn` opens in the browser.

## Speed

**134. Opening a session faster.** It can still hang very long now and then on "Opening the session", also after
the first pass, which made the queries start together, see PLAN.md. That text stays until the sign-in, `load` and
`status` are all back, see `components/SessionEditor.tsx`. Measured first, each of the three apart, on a cold and a
warm open, from the list and from a link, on a laptop and a phone, so the slowest is what gets fixed. Seen in the
code, not yet measured:

- `load` in `convex/sessions.ts` sends every map with its walls and the whole prop library before anything shows.
- Nothing is asked for until Convex has the sign-in confirmed, and a slow or dropped connection shows no message.
- Smaller, as it comes after that text: the map picture is only asked for once the editor is there, and goes through
  a redirect on Convex first, see `/picture/` in `convex/http.ts`.
- Opened from the list, the editor's code is not fetched ahead: `preloadSession` in `src/routes.tsx` only sees an
  address that already has the session in it.

## Walls

**133. Windows, and a lock on doors.** A window is placed on a wall like a door, and opened and closed by the GM like one. It has three settings:

- **Open or closed:** open, a token can go through.
- **Light or no light:** whether sight and light come through, open or closed, as with curtains or shutters.
- **Locked or not:** locked, it stays closed and a click does not open it until the GM unlocks it. Bars are a
  locked window that lets light through. Doors get the same lock.

As with a door, its state sets the wall's `blocksSight` and `blocksMove`, so the sight and movement maths stay as
they are. It works everywhere a door does: the GM view, the table screen, undo, saving and the exported map. The GM
sees each state at a glance, on a phone too. Its look belongs with 131, so the two are built one after the other.

## Looks

**131. Walls, doors and notes in the app's style.** They work well but still look like the time before Tavrn:
walls are plain white lines, doors plain orange ones that turn dashed when open, both in `map/render.ts`, and
the note pins and their cards are to be held against the rest. They get the look of the panels, in Tavrn and
in Modern, on a phone and a laptop alike. A wall and a door still read at a glance on any picture and at any
zoom, and an open door still differs from a closed one by more than its colour. Before the trailer, which
shows them. The look is agreed with the user first, from a few examples.

**132. A preview of its own for the changelog link.** Shared in Discord or a chat, `/tavrn/changelog` shows what
is new: a title with the latest version, like "What's new in Tavrn 1.1.1", and its first changes in a line. Both
come from `CHANGELOG.md` when the site is built, so a release needs no extra work.

## Trailer

**129. A new trailer.** Shows Tavrn as it looks now, after the phone work, as that is part of the story. The
first one, 45 seconds at 1080p, shows the style before Tavrn and is the reference. It is kept outside the
repo, in `Videos/tavrn-trailer` on the owner's laptop: `trailer.js` holds the storyboard and the cut,
`shots.mjs` records the app and `music.mjs` makes the music. The storyboard is agreed with the user first,
shot by shot, and nothing is recorded before that. The new one gets its own folder, so the first stays.
Decided: 60 seconds, with new music for that length. One story, the GM sets a trap and the players walk into
it, so what is built in the first half comes back in the second. The editor and the players come first, and
the effects only show that they exist. The storyboard so far, still open to change:

| Time  | Shot                                                                         | Words                   |
| ----- | ---------------------------------------------------------------------------- | ----------------------- |
| 0-2   | The logo, quick                                                              | TAVRN                   |
| 2-5   | Editor: a map file drops in, its walls and doors appear at once              | Drop in a map           |
| 5-10  | Editor: the GM draws a wall and adds a door                                  | Make it yours           |
| 10-15 | Editor: barrels, an ogre hidden behind the door, a pinned note               | Set the trap            |
| 15-17 | Editor: rain starts, and the map gets its own music                          |                         |
| 17-22 | Editor: the same map, edited on a phone                                      | On any screen           |
| 22-27 | Character creation on a phone: name, picture dragged into its ring, colour   | Make your hero          |
| 27-29 | Phones scan the QR code, and the heroes drop onto the map                    | Gather your party       |
| 29-33 | A thumb draws a path, the hero walks on the big screen, the fog opens        | Your phone, your hero   |
| 33-36 | The door opens, and there is the ogre                                        | They fell for it        |
| 36-41 | Initiative, dice, a hit lands                                                | Roll for it             |
| 41-45 | Five phones side by side: chat, a letter, loot, a companion, conditions      | Everything in your hand |
| 45-48 | Split screen: all spells, weather and styles, and table settings switching   | And all of this         |
| 48-56 | Pull back: big screen, GM and phones in one live fight, until the ogre falls | One table. Everyone in. |
| 56-60 | The title                                                                    | Your table is ready     |
