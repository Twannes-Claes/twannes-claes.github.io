# Skylanders: the spec

How the page works now, for what the code does not show itself: the rules and the reasons. Where this
and the code disagree, the code is right. [TODO.md](TODO.md) is what is left to build,
[README.md](README.md) the setup.

A built item adds only the rules it brings, to the part it belongs to. No diary, git keeps that.

## The page

- Private: `noindex`, not linked from the portfolio, and only people with the password see the list. The one
  way in from the portfolio is the secret in `entrance/`, which is only a door, the password stays.
- `?demo` shows a sample collection in memory, from `services/demo.ts`, to anyone. It never runs Firebase,
  and a reload starts over. It has to offer everything `services/db.ts` does.
- `services/db.ts` is the only file that talks to Firebase, and is only reached with a dynamic `import()`.
- Nothing is shared with the portfolio's styling, and every style is scoped under `.sky`, because the
  stylesheet stays loaded after a visit.
- `styles/skylanders.css` lists the styles in the order they have to load.

## Access

- One shared account behind one password. The page asks only for the password, and the account's email is in
  `services/config.ts`.
- Nothing in `config.ts` is secret. `firestore.rules` decides who may read and write, and names that email, so
  a stray sign-up on the same project still cannot touch the collection.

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
- Taking away the last copy removes the figure, so that asks first.
