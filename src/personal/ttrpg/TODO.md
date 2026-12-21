# Tavrn: to do

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

What is still to build, in order. A built item leaves this list, and the rules it adds go in
[PLAN.md](PLAN.md). Start one with `/feature` and its number. A new item takes the next free
number: 107.

## Before prod

**106. A cursor of its own.** Tavrn gets a hand-made cursor, drawn in SVG, in light ink on Dark and
dark ink on Light, with its pointer and grab hand to match. Modern keeps the system cursor, which
already fits a clean look. Touch screens show none.

**104. A full speed check.** Before going live, measure the whole app on a phone and a laptop:
loading, the menus, panels and the map at a table. Tavrn feels heavier than Modern, so find what in
its look costs most and make it cheaper without changing how it looks. Last before the clean
database, after the fog.

**51. A clean database.** Before the first prod deploy, go through every table and file on dev
and decide what moves over: no test sessions, test players, demo uploads, old feedback, expired
sign-ins or files nothing points at. Prod starts with only what a real table needs.

## Maybe later, very optional

- **Decals from uploaded art.** Blood and loot from art the GM uploads, instead of drawn in code.
- **Lights (38).** Built once and taken out, it did not feel right: a Day or Night switch per map,
  lights placed by hand or imported from `.dd2vtt`, and a light a token carries. Redo it only if
  the table asks for dark dungeons, and from a fresh design rather than the first one.
