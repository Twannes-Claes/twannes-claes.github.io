/*
 * The limits the server holds to and the pages show before asking, kept here so the two never
 * disagree. How often someone may do something is convex/limits.ts.
 */

/** Players at one table, past any real group, so one password cannot fill the tokens or storage. */
export const maxPlayers = 12;
/** A familiar, a mount, an animal companion and a summoned spell, at once. */
export const maxSummons = 4;
/** The widest aura around a token, in feet, as far as the longest spells reach. */
export const maxAura = 500;
/** Saved characters per account, far past any one player's party of alts. */
export const maxCharacters = 20;
/** A stat block's Markdown, far past the longest, a dragon with lair and legendary actions. */
export const maxMarkdown = 20_000;

/** Any name as shown: starting with a capital, whatever was typed or saved before. */
export function capitalised(name: string): string
{
    return name.charAt(0).toUpperCase() + name.slice(1);
}

/** A token's name as typed, tidied, capitalised and cut to what its label shows. Empty when
   nothing was typed. */
export function tokenName(name: string): string
{
    return capitalised(name.trim().slice(0, 30));
}

/** A session's, a preset's, a track's or a picture's name, tidied the same way for its list. */
export function listName(name: string): string
{
    return capitalised(name.trim().slice(0, 60));
}

/** The order every list of named things shows in. */
export function byName(a: { name: string }, b: { name: string }): number
{
    return a.name.localeCompare(b.name);
}
