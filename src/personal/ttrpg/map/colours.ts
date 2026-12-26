/*
 * The colours the map draws with, the canvas side of the --ttrpg-* colours in styles/ttrpg.css,
 * so the map and the panels over it read as one app. The fog has its own, see map/fog.ts.
 */

/** Text and walls: the warm white of the app's ink. */
export const ink = '#fcf8ec';
/** The cream of the tankard icon's paper, see icon/tavrn.svg. */
export const paper = '#ecdfc0';
/** The app's background, behind a token's picture and under labels. */
export const ground = '#1e1d1f';
/** Modern's accent before anyone picks their own, see components/useLook.ts, and the GM's colour. */
export const defaultAccent = '#683c9b';
/** Tavrn's, the red of the fight banner. */
export const tavrnAccent = '#a3271d';

/** A colour as six-digit hex, the only kind the server keeps and lift can read. */
export const colourPattern = /^#[0-9a-f]{6}$/i;

/** The accent made light and a little more vivid, as six-digit hex. */
export function lift(colour: string): string
{
    const [r, g, b] = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const range = max - Math.min(r, g, b);
    const middle = max - range / 2;
    const sector = max === r ? (g - b) / range : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
    const hue = range === 0 ? 0 : sector * 60;
    const saturation = range === 0 ? 0 : Math.min(1, range / (1 - Math.abs(2 * middle - 1)) + 0.18);
    const lightness = 0.69;
    const spread = saturation * Math.min(lightness, 1 - lightness);
    const channel = (n: number) =>
    {
        const k = (n + hue / 30 + 12) % 12;
        const value = lightness - spread * Math.max(-1, Math.min(k - 3, 9 - k, 1));

        return Math.round(value * 255).toString(16).padStart(2, '0');
    };

    return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** A colour share of the way to another, both six-digit hex. */
export function mix(colour: string, other: string, share: number): string
{
    const channel = (at: number) =>
    {
        const [from, to] = [colour, other].map((hex) => parseInt(hex.slice(at, at + 2), 16));

        return Math.round(from + (to - from) * share).toString(16).padStart(2, '0');
    };

    return `#${channel(1)}${channel(3)}${channel(5)}`;
}

/** A colour a fifth of the way to the ink, so a trail still looks like its token but reads on a dark floor. */
export function brighten(colour: string): string
{
    return mix(colour, ink, 0.2);
}

/** Around a map the GM gave no colour of its own, darker than any floor, so its edge reads. */
export const defaultOutside = '#121113';
/** What the GM can pick for around a map: dark and light greys, then the light theme's cream. */
export const outsideColours = [defaultOutside, '#2a2730', '#4a4540', '#8a857c', '#d8d2c4', '#fcf8ec'];

/** The app's accent, for a path being drawn. Whoever looks picks it, see paintAccent. */
export let accent = defaultAccent;
/** The accent lifted, so it shows on a dark map: tool previews, handles, the spawn point. */
export let highlight = lift(defaultAccent);

/** Draws with the accent picked on this screen, redrawing the map, see map/view.ts. */
export function paintAccent(colour: string)
{
    accent = colour;
    highlight = lift(colour);
    window.dispatchEvent(new Event('ttrpg-paint'));
}

/** Whether tokens are cut from paper, in Tavrn, or clean and round, in Modern, see drawToken. */
export let paperTokens = false;
/** A token's outer edge, by the theme: dark brown or cream paper, in Modern dark grey or white. */
export let tokenEdge = '#2b292d';
/** Under a token's numbers, dark in every theme as the map is what it reads on: brown paper in Tavrn. */
export let labelGround = ground;

/** Draws the tokens for the style and theme picked on this screen, redrawing the map, see map/view.ts. */
export function paintTokens(paperCut: boolean, light: boolean)
{
    paperTokens = paperCut;
    tokenEdge = paperCut ? (light ? paper : '#3e261d') : light ? ink : '#2b292d';
    labelGround = paperCut ? '#2f1b15' : ground;
    window.dispatchEvent(new Event('ttrpg-paint'));
}

export const door = '#d8a657';
export const glass = '#8fcfe0';
/** What a tool is about to take away, like walls in the eraser's box. */
export const danger = '#e0565b';
/** Healing, the app's green for what worked. */
export const heal = '#6fcf8e';
/** The ring colours a player is offered first: earthy, to read on any map, and dark enough for
    the cream text on them when one is picked as the accent. */
export const ringColours = [defaultAccent, '#a3403a', '#a86a22', '#4e7a34', '#2d7372', '#3b649a'];
/** Temp HP, a light blue that reads on a dark label: it takes the hits first. */
export const tempHp = '#8db9f2';
/** A path past the token's speed. */
export const tooFar = '#b4443c';
/** Dark and a little brown, as blood looks on the ground. */
export const blood = '#7a1016';
/** Blood where it lies thick, at the middle of a drop or a pool. */
export const bloodDark = '#3a0407';

/** One of the colours above see-through, as eight-digit hex, which every canvas reads. */
export function faded(colour: string, alpha: number): string
{
    return colour + Math.round(alpha * 255).toString(16).padStart(2, '0');
}

/**
 * A name in its token's ring colour instead of a swatch beside it, a quarter mixed with the ink, so
 * a dark ring still reads on the dark theme and a pale one on the light. A row can name another
 * with --ttrpg-name, see whose turn it is in styles/tavrn.css.
 */
export function inColour(color: string)
{
    return { color: `var(--ttrpg-name, color-mix(in srgb, ${color} 75%, var(--ttrpg-ink)))` };
}

