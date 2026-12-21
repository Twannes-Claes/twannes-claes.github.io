# Tavrn: to do

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

What is still to build, in order. A built item leaves this list, and the rules it adds go in
[PLAN.md](PLAN.md). Start one with `/feature` and its number. A new item takes the next free
number: 104.

## Before prod

**102. A changelog and a roadmap.** Two pages anyone can read, signed in or not, linked from the
main menu. Each shows a Markdown file from this folder, `CHANGELOG.md` and `ROADMAP.md`, styled
like the app in every style and theme. A changelog entry is a version and a date over headed lists
of what changed, like a game's patch notes. A deploy adds an entry, and new plans go in the roadmap.
Start both with what is true at the first prod release.

**103. Heal a teammate out of a fight.** A player may heal anyone at any time, but hurt others only in
a fight. The rules and the server already allow this, so check it at a live table from a phone, and
fix whatever on the screen stops it. Out of a fight, Hit / Heal works on one token or many, and an
area heal too, with its element showing on every screen like in a fight.

**51. A clean database.** Before the first prod deploy, go through every table and file on dev
and decide what moves over: no test sessions, test players, demo uploads, old feedback, expired
sign-ins or files nothing points at. Prod starts with only what a real table needs.

## Maybe later, very optional

- **Decals from uploaded art.** Blood and loot from art the GM uploads, instead of drawn in code.
- **Lights (38).** Built once and taken out, it did not feel right: a Day or Night switch per map,
  lights placed by hand or imported from `.dd2vtt`, and a light a token carries. Redo it only if
  the table asks for dark dungeons, and from a fresh design rather than the first one.
