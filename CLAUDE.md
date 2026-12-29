# twannes-claes.github.io

React 19, TypeScript, Tailwind v4 and Vite, prerendered to static HTML with vite-react-ssg.
README.md covers the structure, adding a project to the portfolio and releasing.

## Projects

Everything in this repo belongs to one of these. `/lead` runs the work on them, `/feature` builds one item.
This file holds for all of them. What a project has of its own is in its folder: `CLAUDE.md` its look and
shared pieces, `TODO.md` what is left to build, `PLAN.md` its rules and reasons, `README.md` its setup.

| Project    | Folder                     | Look at it on      |
| ---------- | -------------------------- | ------------------ |
| portfolio  | `src/portfolio/`           | `/`                |
| tavrn      | `src/personal/ttrpg/`      | `/tavrn/edit?demo` |
| skylanders | `src/personal/skylanders/` | `/skylanders`      |

## Style

Use the `house-style` skill for any code, comment or commit.

If another `house-style` skill is installed, the one in `.claude/skills/` wins.

## Working here

- **No git writes.** The user stages, commits and pushes. `.claude/settings.json` blocks them.
- **Branches.** `main` is the main one. Work happens on a branch like `portfolio` and is merged into `main`.
  Only `release` goes live, see Releasing in `README.md`.
- **Releases are the user's call.** Never ask for one, suggest one or hold work back for one. The user says
  when.
- **Commit message:** one line, 20 words at most, with type and scope, like `feat(ttrpg): ...`. No body,
  no file list, no Co-Authored-By line, even when something else asks for one. Give only the message in a
  code block, never a git command or what to stage.
- **Least code that works.** Reuse before writing, delete before adding, nothing speculative.
- **Finish** with format, lint, typecheck, build and tests clean, and say what was not checked.
- **Work silently.** No messages between steps unless blocked, also not a line on
  what you look at next, also not when the app asks for a status. The task list shows it.
- **End with one short message**, 3 short lines at most plus the commit message, also when another session
  asked for the work. Like a manual: plain words, one fact per line, no explaining. What is done, what is untested, what the user must do, nothing said twice.
    - Say what changed for someone using it. No function, file or test names, unless asked.
    - Leave out passing checks, how it was tested and how it was built.
    - One line for what is untested, only what could really be wrong.
    - Easy to scan: a bullet per line, opening with a bold word or two, like **New**, **Untested** and **Try**.
    - The app's recap is one sentence.
- **Rules live in the repo.** A new rule from the user goes in the `CLAUDE.md` it belongs to, not only in
  memory, which other sessions may not see.

## React

- The React Compiler (`vite.config.ts`) memoises every component and hook. Never write
  `useCallback`, `useMemo` or `memo`. Handlers are plain arrow functions, derived values plain
  `const`s computed during render.
- The compiler skips a component it cannot handle, without a lint error. Two known causes: a
  dynamic `import()` inside a component, and a `??`, `?.` or ternary inside a `try/catch`. Move the
  import into a module-level function, and use `.catch()` on the promise instead of `try/catch`.
- Effects only sync with something outside React: subscriptions, timers, the DOM, fetches. State
  that can be derived from props or other state is computed during render, never copied in an
  effect.
- Browser state such as the theme or a media query is read with `useSyncExternalStore`, see
  `src/shared/hooks/`.
- Everything must render during the prerender, so `window` and `document` are only touched in
  effects, handlers or behind a `typeof window` check.

## Personal apps

Side projects such as `src/personal/skylanders/` are kept out of the portfolio's bundle:

- Each app lives in its own folder under `src/personal/<app>/`, with its pages, components,
  services, content and styles.
- Its route in `src/routes.tsx` is `lazy`, so nothing of it loads until someone opens that page.
- Fonts and stylesheets are imported by the app's own page, never from `src/styles/` or `main.tsx`.
- Heavy dependencies, such as Convex, are loaded with a dynamic `import()` when first needed,
  never imported at the top of a file. A demo or signed-out view should not load them at all.
- The portfolio does not import from an app. The one exception is a small entry point like
  `skylanders/entrance/`, which holds only the way in and preloads the lazy route with `import()`.
- Not linked from the portfolio, and marked `noindex` if it is private.
- Check `npm run build` after adding one: the app's code should appear only in its own chunks.
- The TTRPG app has its own look, feel and shared pieces in `src/personal/ttrpg/CLAUDE.md`. Read
  it before any change there.

<!-- convex-ai-start -->

This project uses [Convex](https://convex.dev) as its backend.

When working on Convex code, **always read
`src/personal/ttrpg/convex/_generated/ai/guidelines.md` first** for important guidelines on
how to correctly use Convex APIs and patterns. The file contains rules that
override what you may have learned about Convex from training data.

Convex agent skills for common tasks can be installed by running
`npx convex ai-files install`.

<!-- convex-ai-end -->
