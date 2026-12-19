# Going live

The steps from the dev app to the live one, checked on 2026-12-19 at commit `4057b5d`. Do them in
order: the backend first, the site last. Delete this file and item 51 in `TODO.md` once it is done.

- **Done:** checked, nothing left to do.
- **You:** for you to do.
- **Blocker:** for you to do, and the live app does not work without it.

## Already checked

- **Done.** Format, lint, typecheck, the Convex typecheck and all 83 tests pass.
- **Done.** A clean copy installs and builds the way GitHub does it. All 16 pages are made, the
  portfolio and Skylanders too, and the portfolio's own code holds nothing of Convex or Firebase.
- **Done.** `main` and `release` are the same commit, the live v1.1.2. `ttrpg` is 93 commits ahead and
  misses none, so both merges go without conflicts. The portfolio's own files did not change.
- **Done.** Every public Convex function checks who is asking. Upload routes check the sign-in, the
  type, the size and how often.
- **Done.** No keys, passwords or dev addresses in the repo. The built site has no secrets. The
  Firebase key in the Skylanders app is meant to be public.
- **Done.** The daily clean-up of old sign-ins goes live with the functions, with nothing to set. The
  upload and picture routes need no list of allowed addresses.

## What moves from dev: nothing

**Start prod empty.** Almost everything on dev is test data, and sign-ins and the owner belong to one
deployment. The few real things are quicker to make again than to move.

| On dev                              | Rows           | What it is                                    | Prod        |
| ----------------------------------- | -------------- | --------------------------------------------- | ----------- |
| `users`, `authAccounts`             | 37 each        | 2 Discord accounts, 35 anonymous test players | Leave       |
| `authSessions`, `authRefreshTokens` | 8, 452         | Sign-ins on dev, none expired                 | Leave       |
| `authVerifiers`                     | 5              | Sign-ins never finished, from October         | Leave       |
| `sessions`, `scenarios`             | 4 each         | The demo map: 1 prepared, 3 test games        | Leave       |
| `tokens`, `fog`, `tableState`       | 10, 3, 2       | From those test games                         | Leave       |
| `hits`, `hitLog`, `casts`, `rolls`  | 5, 4, 1, 4     | From test games, 3 hits of deleted ones       | Leave       |
| `limits`, `usage`                   | 62, 1          | Counters, which start by themselves           | Leave       |
| `presets`                           | 2              | The demo's Ogre, and one with a picture       | **Choose**  |
| `music`                             | 2              | YouTube links                                 | **Choose**  |
| `pictures`                          | 1              | A prop that is on no map                      | **Choose**  |
| `characters`, `companions`, `notes` | 2, 1, 1        | One character per Discord account             | **Choose**  |
| File storage                        | 3 files, 27 KB | Pictures of a preset, a prop and a companion  | With theirs |

These are empty: `authVerificationCodes`, `authRateLimits`, `hosts`, `hostRequests`, `pings`,
`decals`, `drafts`, `marks`, `drawings`, `guesses`, `messages`, `loot`, `feedback`, `mapPictures` and
`sounds`. No file is left that nothing points at, and no picture is missing its file.

- [ ] **You.** Pick which of the rows marked Choose are real. Copy their text and links somewhere
      before step 5. Nothing on dev is deleted, so they can also be looked up later.

## 1. Backend

- [ ] **You.** In the Convex dashboard, see whether the `ttrpg` project has a production deployment
      already. If it has data in it, stop and look at it first.
- [ ] **Blocker.** In the repo root, on `ttrpg` with nothing uncommitted, put the functions live. It
      makes the production deployment if there is none, and asks before it pushes.

    ```powershell
    npx convex deploy
    ```

- [ ] **Blocker.** Make the sign-in keys. Give `https://twannes-claes.github.io` as the site address,
      without a path. It sets `SITE_URL`, `JWT_PRIVATE_KEY` and `JWKS`. Prod gets its own keys, so do
      not copy those of dev.

    ```powershell
    npx @convex-dev/auth --prod
    ```

- [ ] **You.** In the dashboard, switch to Production and copy its two addresses from Settings, URL and
      Deploy Key: the one ending in `.convex.cloud` and the one ending in `.convex.site`. Copy them
      whole, they have a region in the middle that the README leaves out.

## 2. Discord

- [ ] **You.** In the Discord developer portal, open the existing application and rename it to `Tavrn`
      under General Information. People see that name when they sign in.
- [ ] **Blocker.** In the Discord developer portal, OAuth2, Redirects, add this next to the dev one:

    ```text
    <the .convex.site address>/api/auth/callback/discord
    ```

- [ ] **Blocker.** In the Convex dashboard, Production, Settings, Environment Variables, add
      `AUTH_DISCORD_ID` and `AUTH_DISCORD_SECRET` with the values dev has. Do not press Reset Secret
      in Discord, or sign-in on dev stops working.

## 3. Site

- [ ] **Blocker.** In `services/config.ts`, put the `.convex.cloud` address in the empty quotes after
      `VITE_CONVEX_URL ||`, without a slash at the end. Without it the live page says the backend is
      not set up. The address is not a secret.
- [ ] **Blocker.** Change `version.txt` from `1.1.2` to a new version, like `1.2.0`. Without it GitHub
      checks the site but does not publish it.
- [ ] **You.** In `CLAUDE.md` in this folder, take out the line that only a dev deployment exists.
- [ ] **You.** Commit and push `ttrpg`, then merge it into `main`. Wait for the checks on GitHub to pass:
      they run on `main` and `release`, so this branch has never been through them.

    ```powershell
    git checkout main
    ```

    ```powershell
    git merge ttrpg
    ```

    ```powershell
    git push
    ```

- [ ] **Blocker.** Then merge `main` into `release`, which publishes the site.

    ```powershell
    git checkout release
    ```

    ```powershell
    git merge main
    ```

    ```powershell
    git push
    ```

- [ ] **You.** Go back to `ttrpg`, or to `main`, before working on.

## 4. Yourself as the owner

- [ ] **Blocker.** Open `https://twannes-claes.github.io/ttrpg` and sign in with Discord. Then copy the
      `_id` of your row in the dashboard, Production, Data, `users`, and add it as `OWNER_ID` in the
      Production environment variables. Your id on dev does not work here.
- [ ] **You.** Reload. The page now shows your sessions and the Admin card.
- [ ] **You.** Check that Production has these six names: `AUTH_DISCORD_ID`, `AUTH_DISCORD_SECRET`,
      `JWKS`, `JWT_PRIVATE_KEY`, `OWNER_ID` and `SITE_URL`.

    ```powershell
    npx convex env list --prod --names-only
    ```

## 5. Fill it

- [ ] **You.** Press Add the demo session, which brings the Ogre preset too.
- [ ] **You.** Make again what you picked from dev: the preset, the music, the prop, your character.
- [ ] **You.** Approve your hosts once they have signed in and asked.

## 6. Try it for real

None of this was tried on a real phone or in a real session yet. Do it before a game night.

- [ ] **You.** Open the home page, one project and `/skylanders` on the live site.
- [ ] **You.** Open `/ttrpg`, `/ttrpg/edit?demo` and a join link straight from the address bar.
- [ ] **You.** Start a game and join from two phones with the QR code, one without an account and one
      with Discord. Use mobile data on one of them.
- [ ] **You.** On the phones: move, roll, chat, send a picture and change a token's picture.
- [ ] **You.** In a fight: damage everyone in an area, half damage for a save, the turn ring, resting one
      player and the weather.
- [ ] **You.** Upload a map, a prop and a sound as the GM, and close and continue the game.

## If it goes wrong

- **The site:** undo the merge on `release` with a new commit, raise the version again and push. An old
  version does not publish twice.
- **Only Tavrn:** the rest of the site does not use Convex and keeps working.
- **Sign-in fails:** check the Discord redirect first, then `SITE_URL`, then the two Discord values.
