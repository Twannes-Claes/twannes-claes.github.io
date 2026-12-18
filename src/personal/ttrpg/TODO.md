# TTRPG: to do

What is still to build, in order. Built items move to [PLAN.md](PLAN.md). Start one with
`/feature` and its number. A new item takes the next free number: 83.

## Next

**79. More realistic weather.** A pass over all five in `map/weather.ts`. Snow most: its drawn
snowflakes look like a cartoon, and it seems to stutter (it is drawn at 30 frames a second, check if
that is why). Intensity goes down to 5% instead of 10%. Still light on a phone.

**82. Token numbers and blood in the new look.** In `map/render.ts`:

- **AC and HP:** the label the GM sees on a token looks dated next to the rest of the app. Redraw it in
  the new style, still readable at a glance and at any zoom, in every style and theme.
- **Blood:** nicer looking, both on hurt tokens (the red and its drips) and on the ground (trails and
  the pools under a body).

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
