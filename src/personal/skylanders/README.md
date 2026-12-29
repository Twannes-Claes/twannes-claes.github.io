# Skylanders collection

Private page at `/skylanders`. The list lives in Convex, behind one shared password.
Names, pictures, elements and games come from the fan wiki at skylanders.fandom.com.

`/skylanders?demo` shows a sample collection to anyone, without a backend.

## Backend

[Convex](https://www.convex.dev) on the free plan, with the functions in `convex/`. It is a project of its
own, apart from Tavrn's. The Convex CLI works on the folder it runs in:

| Run it in                  | Works on   |
| -------------------------- | ---------- |
| the repo root              | Tavrn      |
| `src/personal/skylanders/` | Skylanders |

Each has its own `convex.json` and its own `.env.local`, which git ignores, so neither can reach the other's
project. The `package.json` here is only there because the CLI asks for one. Never set `CONVEX_DEPLOYMENT` or
`CONVEX_DEPLOY_KEY` in a terminal itself, as those win over the folder.

- `npx convex dev` pushes every save of `convex/` to the dev deployment, and rewrites `convex/_generated/`,
  which is committed.
- `npx convex deploy` puts the functions live. The site is released separately.
- `npm run dev` shows the real collection too. For another deployment, put its address in
  `.env.development.local` in the repo root, as `VITE_SKYLANDERS_CONVEX_URL`.

## One-time setup

Everything runs in `src/personal/skylanders/`. The password and the keys only go in through your own terminal
or the Convex dashboard, never into the repo or a chat.

1. `npx convex dev --once`, and create a new project named `skylanders`.
2. `npx convex deploy` makes the production deployment. Put its `.convex.cloud` address in `services/config.ts`.
3. `node ../../../node_modules/@convex-dev/auth/dist/bin.cjs --prod --skip-git-check --web-server-url https://twannes-claes.github.io`
   makes the keys that sign-ins are signed with. Its questions about files that are there already can all be
   answered with yes. `npx @convex-dev/auth` does not find the installed one from this folder.
4. `npx convex env set SKYLANDERS_PASSWORD --prod` asks for the password to share.

To change the password later, do step 4 again. Who is signed in stays signed in: to end that too, clear the
`authSessions` table in the dashboard, under Data.
