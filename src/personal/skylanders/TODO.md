# Skylanders: to do

What is still to build: first what needs to happen, in order, then what is for later. A built item leaves this list.
Start one with `/feature skylanders` and its number. A new item takes the next free number: 5.

## Needs to happen

**1. The same structure as Tavrn.** A `PLAN.md` with the rules and reasons the code does not show, like how the wiki
is read and how copies and versions are counted. Split what grew too big: `Collection.tsx`, `services/wiki.ts` and the
one stylesheet of almost 2900 lines, into shared pieces like a dialog, a button and a card. Nothing changes on
screen.

**2. From Firebase to Convex.** The collection, its live updates and the shared password move to Convex, and Firebase
goes, also from `package.json`. `services/db.ts` is the only file that talks to it, so the page and the demo stay as
they are. Still to decide: a Convex project of its own or a part of Tavrn's, as `convex.json` points at Tavrn's
functions only. The real collection comes along: a backup first, then compare every figure and count, and Firestore
stays as it is until the user says it can go.

**3. A new look, less AI.** Now it is gradients, gold bevels, glows, sparks and shine on nearly everything. It becomes
hand-made and calmer, still clearly Skylanders, with the figures as the heroes. No AI art. Start with two or three
directions for the user to pick from. The picked one goes in a `CLAUDE.md` here, with the look and the shared
pieces, and the page is good on a phone at 375px. The way in from the portfolio, in `entrance/`, may get the same look.

**4. Better features.** The user picks from these, and each picked one gets its own number:

- **What is missing:** the figures not owned yet, per game and element, to take along to a shop or flea market.
- **How far along:** owned out of all there are, per game and element.
- **Find in the collection:** search and sort what is owned. The search now only adds, and the only filter is the element.
- **Wishlist:** mark a figure as wanted.
- **A note per figure:** its state, where it came from or who it belongs to.

## Roadmap, not yet

Nothing now.
