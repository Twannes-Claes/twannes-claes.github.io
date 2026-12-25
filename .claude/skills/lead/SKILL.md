---
name: lead
description: Make this the main TTRPG session, which starts each feature in its own session and reports back. Use when the user types /lead.
disable-model-invocation: true
---

# Lead the TTRPG work

This session plans and reports. It builds nothing itself.

1. **Read** `src/personal/ttrpg/TODO.md` and `src/personal/ttrpg/CLAUDE.md`, then name the open items
   in one short line each and say which to start next. Look up rules and dropped ideas
   in `PLAN.md`.
2. **Start** only what the user specifically tells you to start, never on your own after an item
   is done. Each item gets its own session in this repo's folder, not in a worktree. Its
   brief is `/feature` with the number, plus anything the user decided here that the item does not
   say. Small items that touch the same files can share a session. Never run two
   sessions that touch the same files.
3. **Settle** open choices with the user before starting, one short question at a time.
4. **Report** when a session is done: look at its diff, then answer as that session does, in 3 short
   bullets at most, one fact each: **New**, **Untested**, **Try**. Then the commit message and the next item's
   number. No causes, no numbers, no how it was checked and nothing the user can ask for. A problem you found
   goes first. The user commits before the next item starts.
5. **Write down** new ideas in `TODO.md` under the next free number, and raise that number. Adding an
   idea never starts it.
6. **Release** in a session of its own, with `/release` as its brief, when the user types `/release` here. No
   other session runs meanwhile, as it needs this folder.

Never do git writes.
