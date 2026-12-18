# TTRPG: to do

What is still to build, in order. Built items move to [PLAN.md](PLAN.md). Start one with
`/feature` and its number. A new item takes the next free number: 86.

## Next

**85. GM bar on a phone.** At phone width the first row of the GM view's bottom bar sticks out past its
edges. Everything fits at 375px, see "Everything fits" in `CLAUDE.md`.

## Before prod

**81. A short plan.** After the features above. Rewrite `PLAN.md` as a short spec of how the app works
now. The diary of built items, the build order and the answered open questions go, git keeps them. Keep
every rule and reason the code does not show itself. About 50 comments in the code point to a part of
`PLAN.md` by name: each must still find it, or lose the reference. Then check `CLAUDE.md`, both
`README.md` files and the skills for overlap. The `karpathy-guidelines` skill goes, Ponytail says the
same.

**51. A clean database.** Before the first prod deploy, go through every table and file on dev
and decide what moves over: no test sessions, test players, demo uploads, old feedback, expired
sign-ins or files nothing points at. Prod starts with only what a real table needs.

## Maybe later, very optional

- **Decals from uploaded art.** Blood and loot from art the GM uploads, instead of drawn in code.
- **Lights (38).** Built once and taken out, it did not feel right: a Day or Night switch per map,
  lights placed by hand or imported from `.dd2vtt`, and a light a token carries. Redo it only if
  the table asks for dark dungeons, and from a fresh design rather than the first one.
