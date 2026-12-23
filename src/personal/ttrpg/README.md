# Tavrn

Battle maps for tabletop sessions. Tavrn is the app, `ttrpg` its folder and `/tavrn` its address. A game
master builds scenarios in the editor and runs them from a laptop, with the players' view on a screen
on the table; players join from their phone with a QR code and a password. Not linked from the
portfolio and marked `noindex`.

How it works and why is in [PLAN.md](PLAN.md), and what is left to build in [TODO.md](TODO.md).

The demo's map, `public/assets/ttrpg/home-in-the-reeds.webp`, is
[Home in the Reeds](https://explorersguildpublishing.itch.io/free-battlemap-1-home-in-the-reeds)
by Explorer's Guild Publishing: free to use, even commercially, with attribution, which the demo
shows on screen.

| Route                | Page              | Who                                 |
| -------------------- | ----------------- | ----------------------------------- |
| `/tavrn`             | `pages/Dashboard` | Game masters: sign in, sessions     |
| `/tavrn/edit?s=<id>` | `pages/Editor`    | The game master: edit and play mode |
| `/tavrn/edit?demo`   | `pages/Editor`    | Anyone: the editor without saving   |
| `/tavrn/changelog`   | `pages/Notes`     | Anyone: `CHANGELOG.md`              |
| `/tavrn/roadmap`     | `pages/Notes`     | Anyone: `ROADMAP.md`                |
| `/tavrn/join?s=<id>` | `pages/Join`      | Players, from the QR code           |

## Backend

[Convex](https://www.convex.dev) on the free plan, with the functions in `convex/` (the root
`convex.json` points the CLI there). Two deployments: **dev** for `npm run dev`, **prod** for
the live site. The site and the functions deploy separately: pushing to GitHub Pages does not
change the functions.

- While working on `convex/`, keep `npx convex dev` running in the repo root. It pushes every
  save to the dev deployment and rewrites `convex/_generated/`, which is committed.
  `npm run dev:tavrn` runs it together with `npm run dev -- --host` in one terminal.
- To put the functions live: `npx convex deploy`.
- Each deploy adds an entry on top of `CHANGELOG.md`: `# v1.0.1 | <date>`, then `##` parts of
  `- **Label:** text` items. New plans go in `ROADMAP.md` the same way.

## One-time setup

Secrets (client secrets, keys) only ever go into the Convex deployment through your own
terminal or the Convex dashboard, never into the repo or a chat.

### 1. Convex

1. Sign up at https://www.convex.dev with GitHub.
2. In the repo root, run `npx convex dev`, log in, and create a new project named `ttrpg`. It
   writes `.env.local` (git ignores it) with the dev deployment's address, so `npm run dev` finds
   it, replaces the stand-in files in `convex/_generated/`, and pushes the functions.
   If it complains about esbuild, run `npm approve-scripts esbuild` once and try again.
3. Run `npx @convex-dev/auth` and give `http://localhost:5173` as the site address. It makes the
   keys Convex Auth signs with.
4. Note the dev deployment's **HTTP actions URL**, ending in `.convex.site`, from the Convex
   dashboard, Settings, URL and Deploy Key. Discord sends people back there.

### 2. Discord

1. https://discord.com/developers/applications, **New Application**, name it `Tavrn`.
2. **OAuth2**, Redirects, add `https://<dev deployment>.convex.site/api/auth/callback/discord`.
3. In your terminal, with the Client ID and a fresh secret from **Reset Secret**:
   `npx convex env set AUTH_DISCORD_ID <client id>` and
   `npx convex env set AUTH_DISCORD_SECRET <client secret>`.

### 3. You as the owner

1. `npm run dev`, open http://localhost:5173/tavrn and sign in.
2. Convex dashboard, **Data**, `users`: copy the `_id` of your row.
3. `npx convex env set OWNER_ID <that id>`. Reload, and the dashboard shows your sessions and the
   hosts list.

### Trying it with phones before going live

Phones on the same Wi-Fi can play against the dev deployment:

1. Run `npm run dev -- --host`, so phones can reach the dev server, or `npm run dev:tavrn`
   for that and `npx convex dev` at once.
2. The GM stays on `http://localhost:5173`: sign in, start the session, show the QR code. Under
   `npm run dev` the code holds the laptop's own network address, found when the dev server
   starts (see `vite.config.ts`), so restart it after moving to another Wi-Fi.

Phones need no setup. If they still cannot connect, Windows may be treating the Wi-Fi as a public
network, whose firewall blocks them: set it to private in Windows' Wi-Fi settings. The GM page needs localhost because the browser only gives some features
(like `crypto.randomUUID`) to localhost and https pages.

### Trying what needs signing in

`npm run test:tavrn` starts Tavrn on a throwaway Convex backend that only this laptop can reach, apart
from dev and prod. The GM is on http://localhost:5174/tavrn, where **Test sign-in** signs in without
Discord, and a player on http://127.0.0.1:5174. It starts empty.

### 4. Going live

Done once, for the prod deployment `diligent-dog-371`. For another one:

1. `npx convex deploy` makes the prod deployment and pushes the functions.
2. `npx @convex-dev/auth --prod`, with `https://twannes-claes.github.io` as the site address.
3. Add the prod `.convex.site` callback address to Discord next to the dev one, and the two
   `AUTH_DISCORD_*` values in the dashboard, under Production, Environment Variables.
4. Put the prod deployment's `.convex.cloud` address in `services/config.ts`, and release the site.
5. Sign in on the live site, and set `OWNER_ID` with `--prod` to your prod user id, like in 3.
