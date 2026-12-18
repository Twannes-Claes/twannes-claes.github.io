---
name: feature
description: Build items from the TTRPG to-do list, from reading the item to the commit message. Use when asked to build, start or continue a numbered TTRPG item, like /feature 77.
---

# Build a TTRPG item

The numbers given are items in `src/personal/ttrpg/TODO.md`. Without one, name the first open item
and ask whether to start it.

1. **Read** the item, `src/personal/ttrpg/CLAUDE.md` and the `house-style` skill in
   `.claude/skills/`. Before touching Convex, also its guidelines, see the repo's `CLAUDE.md`. Look up
   older features in `PLAN.md` with a search, never read it whole.
2. **Ask** only what the item leaves open and the user would see. One short question, with a
   recommendation.
3. **Build** the least code that does it, from the shared pieces. Nothing the item does not ask.
4. **Check** once, after the last edit: `npm run format`, then `lint`, `typecheck`, `build` and
   `npm test`. Test new logic. Look at a visible change once in the browser with
   `/ttrpg/edit?demo`, at 375px too, without a round of screenshots. Never stop the user's dev server.
5. **Review** the diff against the two style files: shared pieces, copy, motion, centring, no em
   dashes, nothing left over.
6. **Move** the item from `TODO.md` to the end of "Extra polish" in `PLAN.md`, with a short
   **Built.** note.
7. **Report** in at most 5 lines: what is new, what was not checked, and the commit message.

One item per session, or a few small ones that touch the same files. Long sessions cost the most, as
every step reads the whole conversation again.
