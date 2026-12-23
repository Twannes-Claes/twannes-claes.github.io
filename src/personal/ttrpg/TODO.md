# Tavrn: to do

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

What is still to build, in order. A built item leaves this list, and the rules it adds go in
[PLAN.md](PLAN.md). Start one with `/feature` and its number. A new item takes the next free
number: 130.

## Tavrn on a phone

A GM can do everything on a phone, preparing and playing, with no tool left out. The laptop keeps
working as it does. In this order, one session each.

**124. Touch for what needs a mouse or a key.** A token's and a prop's menu is a right click, while a long
press is a ping. Dragging from the tray and the libraries uses the browser's own drag, to try on a real
phone. Free drag and no snapping are Alt, picking more is Shift, and cancelling and removing are Esc and
Del. Each gets a touch way, and the gestures list in `components/Settings.tsx` names them. Decided: a long
press on a token or prop opens its menu, and on empty map it stays a ping.

**125. Precise tools with a finger.** Walls, round walls, doors, mist, props, notes and lining up the grid,
where the finger hides the spot it sets. Panning and zooming halfway a wall keeps the chain.
Upright, the Grid sheet covers the map it lines up, and turning the phone leaves the map half off screen.

**126. The GM view.** The dock, its Table drawer, initiative, hits, fog and the tray on a phone, without
covering the map, and quick enough to run a fight one-handed.

**127. The main menu.** The home page at `/tavrn` as good on a phone as on a laptop: every card, form and
pop-up lined up, in reach of a thumb and nothing squeezed at 375px, for a host, a player and the owner.

**128. Install Tavrn as an app.** From a phone's home screen or a laptop it opens full screen, with its own
icon and name and without the browser's bars. A web app manifest for `/tavrn` only, never the portfolio,
with the icon in the sizes it needs. No offline use, as the table is live. To try on a real iPhone and
Android: signing in with Discord, and a join link, from the installed app.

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
