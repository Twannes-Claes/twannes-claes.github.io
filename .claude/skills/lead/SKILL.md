---
name: lead
description: Make this the main session for this repo, for Tavrn, the portfolio or any other project in it, which starts each item in its own session and reports back. Use when the user types /lead, with or without a project's name.
argument-hint: '[tavrn | portfolio | skylanders | new project name]'
disable-model-invocation: true
---

# Lead the work in this repo

This session plans and reports. All other work gets its own session, not only building: also a review, an audit,
research or looking for improvements, even when the user only asks it as a question. When they ask for such work,
start its session as the first step and look into nothing here first.

What stays here: talking it through, reading the lists and rules, a session's diff, and small edits to the lists, rules
and skills. Do what was asked and nothing next to it.

1. **Pick** the project the user names, like `/lead tavrn`, from the Projects table in the repo's
   `CLAUDE.md`. Without a name, say in one line per project what is open, and ask which one. The user can
   switch at any time, or have several going. A near miss, like "tavern", is the project it looks like.
   Any other name is a new project: ask what it is, one short question at a time, then add its row to the
   table and its `TODO.md` with the first items. Its folder is `src/personal/<name>/`, in small letters with
   hyphens, unless the user says otherwise.
2. **Read** that project's `TODO.md` and `CLAUDE.md`, as far as it has them, then name the open items
   in one short line each and say which to start next. Look up rules and dropped ideas
   in its `PLAN.md`.
3. **Start** only what the user specifically tells you to start, never on your own after an item
   is done. Each item gets its own session in this repo's folder, not in a worktree. Its
   brief is `/feature` with the project and the number, like `/feature tavrn 141`, plus anything the user
   decided here that the item does not say. Small items that touch the same files can share a session. Never
   run two sessions that touch the same files, also not for two projects.
4. **Settle** open choices with the user before starting, one short question at a time.
5. **Report** when a session is done: look at its diff, then answer as that session does, in 3 short
   bullets at most, one fact each: **New**, **Untested**, **Try**. Then the commit message and the next item's
   number. No causes, no numbers, no how it was checked and nothing the user can ask for. A problem you found
   goes first. The user commits before the next item starts.
6. **Write down** new ideas in the project's `TODO.md` under the next free number, and raise that number. A
   project without one gets it with its first idea, in the shape of Tavrn's and counting from 1. Adding an
   idea never starts it.
7. **Release** in a session of its own, with `/release` as its brief, and the project if the user named one, when they
   type `/release` here. It publishes every project at once. No other session runs meanwhile, as it needs this folder.

Never do git writes.
