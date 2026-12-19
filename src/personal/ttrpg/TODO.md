# Tavrn: to do

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

What is still to build, in order. A built item leaves this list, and the rules it adds go in
[PLAN.md](PLAN.md). Start one with `/feature` and its number. A new item takes the next free
number: 101.

## Before prod

**100. Change your character at the table.** A bug first: a new token colour picked in the main menu does
not reach a session the player is already in. The token there is a copy made on joining, and saving the
character (`save` in `convex/characters.ts`) never touches it. A change to the character's look, its
colour, name, picture or size, goes to its tokens in running sessions, and one made at the table goes
back to the character. HP at the table is never reset by it. Then the Me tab: **Your numbers** stays first, as it is used most.
**Your space** becomes **Your character**, where a player changes their colour, name, picture, size and
aura, with the companions in it too. A guest without an account can change theirs at the table as well.

**96. The Tavern style.** Replaces Medieval, which goes away completely, and becomes the default.
Modern stays as the second style, a plain modern app. Tavern is for the whole app, in the look of the
tankard icon, the "Roll initiative!" banner and the trailer: sheets of paper cut by hand and lying on
each other, with real depth between them, in their red, cream and ink, and a little medieval. It needs
its own heading font: the heavy sans in the trailer looks out of place with the paper. Corners need not
be round here, cut ones may fit better, but everything stays padded and spaced as well as it is now.
Whoever had Medieval chosen gets Tavern. The paper tokens Medieval has now, which the user loves, go
to Tavern as they are.

**51. A clean database.** Before the first prod deploy, go through every table and file on dev
and decide what moves over: no test sessions, test players, demo uploads, old feedback, expired
sign-ins or files nothing points at. Prod starts with only what a real table needs.

## After prod

**98. Spell sounds.** Each element gets its own short sound when its effect plays, the ones made for
the trailer, which the user liked: a low roar for fire, quick glassy bells going up for frost, crackles
for lightning, rising bubbles for acid and a bright chord for radiant. They are made in code, filtered
noise and sine tones, so there is no file to download or license. The recipes are in the trailer's
`music.mjs`, in the user's Videos folder, outside the repo. Built-in quick sounds were left out
before, see Music in PLAN.md, but these belong to the effect. Still to decide: which screens play them,
and where to turn them off.

## Maybe later, very optional

- **Decals from uploaded art.** Blood and loot from art the GM uploads, instead of drawn in code.
- **Lights (38).** Built once and taken out, it did not feel right: a Day or Night switch per map,
  lights placed by hand or imported from `.dd2vtt`, and a light a token carries. Redo it only if
  the table asks for dark dungeons, and from a fresh design rather than the first one.
