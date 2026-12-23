# Tavrn: to do

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

What is still to build, in order. A built item leaves this list, and the rules it adds go in
[PLAN.md](PLAN.md). Start one with `/feature` and its number. A new item takes the next free
number: 115.

## Before prod

**114. A code check.** Before the speed check, go through the whole app as a senior engineer would:
duplicates, dead code, parts that do too much and places where a small change touches many files.
Start with the biggest files: the stylesheet, `convex/play.ts`, `map/view.ts`, `map/tools.ts` and
`MapEditor.tsx`. First a short list of findings for the user to pick from, then the fixes, in small
steps. Split a file only where it makes a change simpler. Nothing looks or works differently after.

**104. A full speed check.** Before going live, measure the whole app on a phone and a laptop:
loading, the menus, panels and the map at a table. Tavrn feels heavier than Modern, so find what in
its look costs most and make it cheaper without changing how it looks. The paper and its edges
are already images. Last before the clean database.

**51. A clean database.** Before the first prod deploy, go through every table and file on dev
and decide what moves over: no test sessions, test players, demo uploads, old feedback, expired
sign-ins or files nothing points at. Prod starts with only what a real table needs.
