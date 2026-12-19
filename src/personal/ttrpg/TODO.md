# Tavrn: to do

Tavrn is the app, `ttrpg` its folder and `/tavrn` its address.

What is still to build, in order. A built item leaves this list, and the rules it adds go in
[PLAN.md](PLAN.md). Start one with `/feature` and its number. A new item takes the next free
number: 102.

## Before prod

**96. The Tavern style.** Replaces Medieval, which goes away completely, and becomes the default.
Modern stays as the second style, a plain modern app. Tavern is for the whole app, in the look of the
tankard icon, the "Roll initiative!" banner and the trailer: sheets of paper cut by hand and lying on
each other, with real depth between them, in their red, cream and ink, and a little medieval. It needs
its own heading font: the heavy sans in the trailer looks out of place with the paper. Corners need not
be round here, cut ones may fit better, but everything stays padded and spaced as well as it is now.
Whoever had Medieval chosen gets Tavern. The paper tokens Medieval has now, which the user loves, go
to Tavern as they are.

- **The fight banner, "Roll initiative!".** It is in the Tavern look already, so it stays with Tavern,
  with the new lettering and improved where it can be. Modern gets one of its own, in its own look.
- **Spacing.** Check every panel, pop-out, form and list in both styles: padding and margins as good as
  they are now.
- **The same everywhere.** Panels that are alike look alike, from the shared pieces, in both styles.
- The user does a full test of the app afterwards.

**51. A clean database.** Before the first prod deploy, go through every table and file on dev
and decide what moves over: no test sessions, test players, demo uploads, old feedback, expired
sign-ins or files nothing points at. Prod starts with only what a real table needs.

## Maybe later, very optional

- **Decals from uploaded art.** Blood and loot from art the GM uploads, instead of drawn in code.
- **Lights (38).** Built once and taken out, it did not feel right: a Day or Night switch per map,
  lights placed by hand or imported from `.dd2vtt`, and a light a token carries. Redo it only if
  the table asks for dark dungeons, and from a fresh design rather than the first one.
