# Skylanders: the spec

How the page works now, for what the code does not show itself: the rules and the reasons. Where this
and the code disagree, the code is right. [TODO.md](TODO.md) is what is left to build,
[README.md](README.md) the setup.

A built item adds only the rules it brings, to the part it belongs to. No diary, git keeps that.

## The page

- Private: `noindex`, not linked from the portfolio, and only people with the password see the list. The one
  way in from the portfolio is the secret in `entrance/`, which is only a door, the password stays.
- `?demo` shows a sample collection in memory, from `services/demo.ts`, to anyone. It never loads Convex,
  which `vite.config.ts` keeps out of the page's preloads, and a reload starts over. It has to offer
  everything `services/db.ts` does.
- `services/db.ts` is the only file that talks to Convex, and is only reached with a dynamic `import()`.
- Nothing is shared with the portfolio's styling, and every style is scoped under `.sky`, because the
  stylesheet stays loaded after a visit.
- `styles/skylanders.css` lists the styles in the order they have to load.
- A click on a card shows that figure big, on the stage, where it says its catchphrase as it lands, unless sound is off.
- **Cut out pictures** are a fixed list in `content/cutouts.ts`, as the wiki does not say which of its pictures have
  no background. A figure that is not on it shows its normal picture.

## Finding and wanting

- The search on top only adds. The field above the cards only narrows the ones there, together with the filter,
  so finding a figure can never add one.
- **A wanted figure is not an owned one.** It has a table of its own, is never in the totals or under an element,
  and shows only under Wanted. One we have can be wanted too, for another copy.
  Removing under Wanted takes off the wish, never a copy we have.
- What is wanted is a version, like Legendary, with the heart on its picture. Adding a copy of that version takes it
  off the list, another version does not. Removing a copy changes nothing.
- A wanted figure keeps the details it was saved with, also when `detailsVersion` goes up. Adding looks it up afresh.

## Access

- One shared account behind one password, an environment variable of the deployment. There is no way to sign up.
- Every query and mutation in `convex/skylanders.ts` starts with `requireSignedIn`, and the tests fail for a new
  one they do not know. It looks for the session itself, so signing out or clearing a session works at once.
- After ten wrong guesses, one more is allowed every six minutes. That counts for everybody together, so
  someone guessing can keep others from signing in, but never puts out who already is.
- A sign-in lasts a year on a device. The library only refreshes shorter ones from React, and `services/db.ts` is
  not React.
- A Convex project of its own, apart from Tavrn's: [README.md](README.md) says how the two stay apart.

## Reading the wiki

There is no official Skylanders API, so names, pictures, elements and games come from the fan wiki.

- `services/catalog.ts` lists every figure and item for the search, `services/wiki.ts` looks one up in full,
  and `services/wikitext.ts` reads the pictures and the catchphrase out of a page.
- **What is a figure:** a page with an element, or a Sensei, as Kaos has no element there. The wiki's list of
  Skylanders also holds topic pages and TV characters.
- **What is left out:** whatever never came out as a toy, such as mobile and tablet characters and scrapped ones.
- **Items:** magic items and adventure packs go on the portal too, but are listed apart on the wiki, so they
  are fetched on their own.
- **The game** of a figure is the one it debuted in, so the games are listed in release order.
- **One visit behind:** the search opens on the list the last visit saved, and saves a fresh one for the next
  visit. The wiki changes rarely.
- **Raise `detailsVersion`** when a lookup finds something new. Every saved figure is then looked up again once.
- A lookup that finds no page never overwrites a saved figure.

## Copies and versions

- `count` is every copy of a figure, special versions included. `variants` counts the special ones among them, so
  the plain copies are the total minus those. A change to a version moves both.
- **Variants** are versions many figures come in: Series 2 and 3, Lightcore, Legendary, Dark and Eon's Elite.
  **Editions** are paint jobs of one figure, like Springtime Trigger Happy. The wiki gives those a page of their
  own, here they count under the original, and so does a SuperChargers release.
- A figure that came again as Series 2 or 3 calls its plain version Series 1, the name collectors use.
- A version already owned is always offered, also when the wiki does not list it, so no count is hidden.
- The rare frame is not for Series 2 and 3, which are just another release.
- A figure is stored under its wiki title, made into a slug. Changing how a slug is made loses the saved figures,
  and so does changing how an edition's id is made for its counts.
- Taking away the last copy removes the figure, so that asks first. The server refuses to go below one copy, for
  two people doing it at once.
