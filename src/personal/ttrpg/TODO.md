# Tavrn: to do

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

What is still to build, in order. A built item leaves this list, and the rules it adds go in
[PLAN.md](PLAN.md). Start one with `/feature` and its number. A new item takes the next free
number: 116.

## Before prod

**51. A clean database.** Before the first prod deploy, go through every table and file on dev
and decide what moves over: no test sessions, test players, demo uploads, old feedback, expired
sign-ins or files nothing points at. Prod starts with only what a real table needs.
