---
name: release
description: Publish a new version of the site, with every project in it, from the checks to a look at the live pages. Use when the user types /release, with or without a project's name.
argument-hint: '[tavrn | portfolio | skylanders]'
disable-model-invocation: true
---

# Release the site

Every project in the Projects table of the repo's `CLAUDE.md` goes live together, as they are one site. A
name, like `/release tavrn`, says what the release is about, never that the rest stays behind. Tavrn and
Skylanders each have a backend that goes live separately, with `npx convex deploy` in its own folder: the repo root
for Tavrn, `src/personal/skylanders/` for Skylanders. How it works is under Releasing in `README.md` and Backend in
each project's `README.md`.

The user does every git write and runs every command that touches production. Give those one at a
time, each in its own code block, and wait for the result. Never ask for a secret or print one.

1. **Look.** Fetch, then compare the work branch with `origin/release`: the commits, the files, and
   whether anything is uncommitted or unpushed. Say in a few lines what goes live, per project, and what was
   never tried. When the user named one and another changed too, ask whether that may go live with it. Stop
   when there is nothing to release.
2. **Check** what goes live: `format`, `lint`, `typecheck`, `npm test` and `build`. Fix nothing big
   here: report it and stop.
3. **Backend.** Only for a project whose `convex/` changed, apart from its tests, in `src/personal/ttrpg/` or
   `src/personal/skylanders/`. Prod holds real sessions, characters and the real collection.
    - A new field is optional, and nothing stored is renamed, removed or made stricter. Otherwise stop
      and plan a migration first, with the `convex-migrate` skill.
    - Pages already open keep running the old site, so the new functions must still answer its calls.
      Removing a function or an argument waits for the release after.
    - List any new environment variable by name, for the user to set on Production.
4. **Prepare.** Propose the next number for `version.txt`: the last digit for fixes and anything minor,
   like the metadata of a shared link, the middle one for real features, the first for a big change.
   Without a new number nothing is published. When people using Tavrn will notice a change, add an
   entry on top of its `CHANGELOG.md`, which counts its own versions by the same rule, in the shape
   already there. Take what is done off `ROADMAP.md`. Run `format` and `build`
   again, then give the commit message.
5. **Merge to `main`** and push, once committed. Wait until the checks on GitHub pass.
6. **Deploy the backend**, only the one step 3 applied to. For Tavrn, ask first that nobody is playing. It pushes the
   functions in the folder, so `main` is checked out with nothing uncommitted. First a backup, kept
   outside the repo as it holds people's data, then the deploy:

    ```powershell
    npx convex export --prod --include-file-storage --path "$HOME\Documents\tavrn-backup.zip"
    ```

    ```powershell
    npx convex deploy
    ```

    Those two are Tavrn's, in the repo root. For Skylanders, each goes back to the root by itself:

    ```powershell
    Push-Location src/personal/skylanders; npx convex export --prod --path "$HOME\Documents\skylanders-backup.zip"; Pop-Location
    ```

    ```powershell
    Push-Location src/personal/skylanders; npx convex deploy; Pop-Location
    ```

    It refuses a schema that the stored data does not fit. Then stop, never empty a table to get past it.

7. **Publish.** Merge `main` into `release` and push, then back to the work branch. Wait until the
   deploy on GitHub is done and the new tag exists.
8. **Look at the live site** at `https://twannes-claes.github.io`: `/`, one project, `/skylanders`,
   `/tavrn`, `/tavrn/edit?demo`, `/tavrn/join` and any newer project in the table. Each opens without a console error, and the home
   page's footer shows the new version. After a backend deploy, the user signs in and opens a session, or
   the collection.
9. **Report** in at most 3 lines: what is live, what was not checked, and what the user should try.

If the live site is broken, the user undoes the release on `release` with a new commit and raises
`version.txt` again: an old version does not publish twice. The backend does not go back with it, so
fix that forward.
