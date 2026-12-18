# TTRPG: to do

What is still to build, in order. Built items move to [PLAN.md](PLAN.md). Start one with
`/feature` and its number. A new item takes the next free number: 85.

## Next

**82. Token numbers and blood in the new look.** In `map/render.ts`:

- **AC and HP:** the label the GM sees on a token looks dated next to the rest of the app. Redraw it in
  the new style, still readable at a glance and at any zoom, in every style and theme.
- **Blood:** nicer looking, both on hurt tokens (the red and its drips) and on the ground (trails and
  the pools under a body).

**83. Doors at a glance.** In the GM view a door only shows under the pointer. Mark every door all the
time with something small and quiet, a line or a door icon on its wall, in `map/render.ts` or
`map/tools.ts`. Open and closed read apart, and the hover stays as it is. Only the GM sees it: never
on a player's screen or the table screen.

**84. Rest one player.** A Rest button on each player in the GM's Players panel, beside the Rest for
everyone in the Table drawer. It does the same for that one player: full HP, no temp HP and no
conditions (`restedOn` in `map/health.ts`).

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
