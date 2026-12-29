---
name: feature
description: Build items from a project's to-do list, from reading the item to the commit message. Use when asked to build, start or continue a numbered item of Tavrn, the portfolio or another project in this repo, like /feature tavrn 77.
---

# Build an item

The project is a row of the Projects table in the repo's `CLAUDE.md`, and the numbers are items in its
`TODO.md`. Without a project, take the one whose list has the number, and ask when more than one does.
Without a number, name the first open item and ask whether to start it.

1. **Read** the item, the project's `CLAUDE.md` if it has one and the `house-style` skill in
   `.claude/skills/`. Before touching Convex, also its guidelines, see the repo's `CLAUDE.md`. Read
   the parts of the project's `PLAN.md` it touches, and what was dropped.
2. **Ask** only what the item leaves open and the user would see. One short question, with a
   recommendation.
3. **Build** the least code that does it, from the shared pieces. Nothing the item does not ask.
4. **Check** once, after the last edit: `npm run format`, then `lint`, `typecheck`, `build` and
   `npm test`. Test new logic. Look at a visible change once in the browser, at the address in the
   Projects table, at 375px too, without a round of screenshots. Never stop the user's dev server.
5. **Review** the diff against `house-style` and the project's `CLAUDE.md`: shared pieces, copy, motion,
   centring, no em dashes, nothing left over.
6. **Take** the item off `TODO.md`. If the project has a `PLAN.md`, put in it only the rules and reasons the
   item adds that the code does not show, in the part they belong to, and correct what it changed. Most items
   add a line or none. Comments point to a part by its heading, so search for it before renaming one.
7. **Report** in at most 3 lines: what is new, what was not checked, and the commit message. See
   "End with one short message" in the repo's `CLAUDE.md`.

One item per session, or a few small ones that touch the same files. Long sessions cost the most, as
every step reads the whole conversation again.
