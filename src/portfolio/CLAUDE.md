# The portfolio

The public site at `/`: a home page and one page per project, for whoever may hire or work with Twannes.
`README.md` in the repo's root covers its structure, adding a project and theming. This is what it looks and
sounds like, and what to reuse.

## Look and feel

- **The work comes first.** Big pictures, short text, a lot of space. Nothing decorative that competes with a project.
- **Straight things, slightly tilted.** Cards, pictures and panels sit on a turned slab in the accent, and buttons
  tilt a random way on hover. That is the site's own touch: use the pieces below for it, not a new effect.
- **Flat.** Corners of 5px (8px on a card), 2px borders in `border-edge`, no gradients.
- **Two themes.** Purple on dark, green on light. Colours are the tokens in `src/styles/index.css`, as `bg-bg`,
  `text-fg`, `bg-accent`, `border-edge`, never a hex value or a `dark:` variant. Text on the accent is
  `--c-white` in both.
- **Two fonts.** Onest, thin, for reading. JetBrains Mono for the name, and in capitals for section headings and tags.
- **Sizes flow** with `clamp()` between phone and desktop. Layouts step down at 1200, 992, 768 and 668px,
  and the project cards are one column under 668px, each on its own slab.
- **Motion** is 0.3s ease, on hover only. A project card plays its clip then. Nothing moves by itself or on scroll,
  with two exceptions. A project's picture grows into its page when it is opened, in 0.45s. The clip on top of a project
  plays without sound once the page has loaded, can be paused, and waits for a press when someone prefers reduced
  motion.

## Copy

- First person, warm and plain, with `<strong>` on the few words a recruiter should catch.
- Sections have a short label, like The Role, The Game, My Role or My Implementations. What was a team's work and
  what was Twannes' own is always clear.
- Facts come from Twannes: roles, dates, employers, skills and results. Ask, never fill one in.
- Changing work or skills touches more than one place: `content/about.tsx`, the project, the title on the home page and
  the CV in `public/assets/documents/`, which only Twannes can replace. Name the ones left.

## Shared pieces

- **Text and data** live in `content/`, typed in `content/types.ts`. A component holds no copy of a project.
- **Buttons and links out:** `TiltButton` in `src/shared/components/`, with one child, 12 degrees for an icon-only one.
- **Headings:** `SectionHeading` with an icon for a section, `group-heading` for a group in it.
- **Tags:** `tag`, `tag--big` for the title on top, `tag--label` above a block of text.
- **The slab:** `accent-slab`, or `accent-slab-after` for the other way.
- **Text blocks:** `rich-text` for the space between paragraphs, `prose-list` for bullets.
- **A picture that links to a project:** `usePictureTransition` and the `project-picture` class, so it grows into the page.
- **Moving on:** `ProjectPager`, the previous and next project at the end of one.
- **A page:** `container-page` for its width, `Nav`, and `Seo` for its title and shared link.
- **The top of a project:** `ProjectClip`, a silent MP4 or else a big picture, set in its `clip`. A YouTube player
  is slow to start, so it only plays by itself for a project without an MP4.
- **Icons** are Font Awesome, imported one by one.
- **Pictures** are WebP or SVG in `public/assets/projects/<slug>/`, `card` or `cover` for the card. An SVG card
  has a JPG of 1200 by 630 beside it for shared links, also named in `keep` in `scripts/optimize-images.ts`.
  Only the first one in view loads at once, the rest are `loading="lazy"`.

## Watch out

- `src/styles/index.css` loads on every page, Tavrn and Skylanders too, and both use pieces of `src/shared/`. Look
  at them as well after changing either.
- `ThemeToggle` hides the way in to Skylanders. Keep it working, and never mention it in the site's text.
- `active: false` hides a project from the home page only. Its page is still public.
- A project's `slug` is its address. Changing one breaks links people already have.
- Every page has to read well without JavaScript, as it is prerendered.
