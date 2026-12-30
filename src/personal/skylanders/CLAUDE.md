# Skylanders

Our collection of figures, with the look of Skylanders Giants as a kid remembers it. `PLAN.md` has the rules
and reasons, `TODO.md` what is left, `README.md` the setup. Look at it on `/skylanders?demo`.

## The look

- **Trading cards over a living world.** The page is gold framed cards in the colour of their element, straight on
  a background that never stands still but stays soft and far away.
- **The world follows the element.** `services/world.ts` has its colours and drift: blue behind the cards, the
  element's own once one is picked in the filters or a figure is shown big.
- **Figures come out.** On a card the head sticks out of its window, a little further on hover. A click drops the
  figure in big, with only its name and a few round buttons around it. Everything you do to a figure is there, a
  card itself has no buttons and no version label.
- **What you press looks like an element symbol** of the games: one flat colour, a dark rim and a white shape.
  No gradients, gloss or smooth pills.
- **What you read or write on is torn paper** (`paper.svg`) with dark ink: the search, the password and every dialog.
- **Symbols, not pills.** The filters are the games' own symbols, never an icon font, apart from the heart of
  Wanted, which the games have no symbol for. Text such as the count and the question at the password stands on
  the world itself. No boxes around it, no rows of pill tags, those look AI.
- **Real pictures only.** The logo, figures, element symbols and the portal come from the wiki. No AI art. A figure
  without a cut out picture in `content/cutouts.ts` fills the window of its card.
- **Gold** is frames, what is picked and the button that goes on. Blue goes back, red takes away. A rainbow frame
  is for a rare version. No see-through glass panels, the user finds those too AI.
- **The portal** is the photo of the real toy with `entrance/light.ts` bursting out of it. On the password page
  figures take turns on it, and it and the world light up in their element, like the toy does.
- **Type** is Lilita One for names, titles and buttons, Nunito for the rest, both white with a hard dark edge.
  Text on the world always has `--sky-edge` round it, so it reads on any colour.
- **Motion** springs: things drop, squash and bounce back. On hover a thing only moves, it never slips out from
  under the pointer or away from a button on it, and all of it glides back. With reduced motion the world is a still.
- **Sound** is a voice, a pick or a landing, and off with one button.

## Shared pieces

Styles are split per part in `styles/`, under `.sky`, and listed in order in `skylanders.css`.

| Piece                      | For                                                          |
| -------------------------- | ------------------------------------------------------------ |
| `Button`                   | Every button with words: gold, `blue`, `red`, `small`        |
| `.sky-round`, `.sky-tip`   | Round icon button, and its hover label from `data-tip`       |
| `Medal`                    | The games' symbol of an element                              |
| `Figure`                   | A figure without its background, or its normal picture       |
| `useTurns`                 | Lets the versions owned take turns                           |
| `.sky-field`, `.sky-input` | A field on torn paper, like the search and the password      |
| `FindBar`                  | Finds and sorts the cards, never adds                        |
| `Portal`                   | The Portal of Power, brighter with `charge`                  |
| `Dialog`                   | Every dialog                                                 |
| `World`, `showWorld`       | The moving background, and gliding to another element        |
| `ownedLooks`, `wikiImage`  | The pictures of the versions owned, and a wiki picture's URL |
