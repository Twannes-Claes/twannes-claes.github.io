# Tavrn: to do

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

What is still to build, in order. A built item leaves this list, and the rules it adds go in
[PLAN.md](PLAN.md). Start one with `/feature` and its number. A new item takes the next free
number: 113.

## Before prod

**109. Companions in initiative and the hit log.** A companion has no turn of its own and hits as its
owner, so the log says the player hit the enemy when it was their companion. Give companions a place
in initiative: the player's own roll fills in for their companion too, and can still be changed for
the companion alone. Let the player say which of their tokens attacks, so the hit log names the
companion. This changes "not in initiative" under Summons and companions in PLAN.md.

**104. A full speed check.** Before going live, measure the whole app on a phone and a laptop:
loading, the menus, panels and the map at a table. Tavrn feels heavier than Modern, so find what in
its look costs most and make it cheaper without changing how it looks. The paper and its edges
are already images. Last before the clean database.

**51. A clean database.** Before the first prod deploy, go through every table and file on dev
and decide what moves over: no test sessions, test players, demo uploads, old feedback, expired
sign-ins or files nothing points at. Prod starts with only what a real table needs.
