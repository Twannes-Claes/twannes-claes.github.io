# TTRPG: to do

What is still to build, in order. Built items move to [PLAN.md](PLAN.md). Start one with
`/feature` and its number. A new item takes the next free number: 82.

## Next

**77. Show that a page is opening.** A press on a session shows at once that it is opening, until it is
there. Today the main menu just stays as it was while the router downloads the editor's code
(`lazy` in `src/routes.tsx`), and only then "Opening the session" shows. The same for every other way
to another page: a new session, the demo map, joining and back to the menu. A second press does
nothing.

**78. Nicer spell effects.** A pass over the elements of the ruler, in `map/spells.ts`:

- **Frost:** good, but its corners and cracks look square and stiff. They should branch and grow.
- **Acid:** too thick. Thinner and more liquid.
- **Fire:** has the force, but is too smooth. It should crackle, with sparks and ragged flames.
- **Lightning and radiant:** already good, a small touch at most.

**79. More realistic weather.** A pass over all five in `map/weather.ts`. Snow most: its drawn
snowflakes look like a cartoon, and it seems to stutter (it is drawn at 30 frames a second, check if
that is why). Intensity goes down to 5% instead of 10%. Still light on a phone.

**80. Tidy new map buttons.** Blank, Import, Picture and Add maps under the map names in Edit
(`ttrpg-scenarios__new` in `components/ScenarioList.tsx`) are four loose buttons, out of line. They
become one **New map** button that folds open into a card of four rows, each with its icon, name and
a short hint: Blank, Import, Picture and From a session.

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
