# Tavrn: to do

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

What is still to build, in order. A built item leaves this list, and the rules it adds go in
[PLAN.md](PLAN.md). Start one with `/feature` and its number. A new item takes the next free
number: 138.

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

## Sessions

**135. Back up a session as a file.** A GM downloads a session as one `.tavrn` file and puts it back later, always
as a new session, never over one that is there. It holds the maps with all that was prepared on them and
their pictures, as a deleted session takes its pictures along. Inside it is plain JSON, packed small by the
browser itself. The file says which version of the format it has: every later app still opens an older file, by
bringing it up to date a version at a time, and one from a newer app is refused with a clear message. A file
of each version stays in the checks, so an old one never breaks unseen. A file can come from anyone, so the server checks
it like any upload, sizes and storage limits included.

## Pages

**136. Fill the roadmap.** `ROADMAP.md` is empty, so its public page has nothing to show. It gets what is planned
next, in plain words for the people who play, without dates or promises. What goes on it is agreed with the
user first.
