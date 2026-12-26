/*
 * The limits the server holds to and the pages show before asking, kept here so the two never
 * disagree. How often someone may do something is convex/limits.ts.
 */

/** File storage on Convex's free plan, the room every map, token and prop shares. */
export const storageBudget = 1024 ** 3;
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
/** Quick sounds per game master. With maxSoundBytes, at most 48 MB of the storage. */
export const maxSounds = 24;
export const maxSoundBytes = 2 * 1024 * 1024;
/** How long a quick sound may be. Checked in the browser only, as the server cannot play a file. */
export const maxSoundSeconds = 10;
/** MP3, M4A, OGG and WAV, each under every name a browser gives it. */
export const soundTypes = ['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/wave'];

/** The lines of a session's loot, the letters of one, and the party's gold, see content/loot.ts. */
export const maxLoot = 100;
export const maxLootText = 100;
export const maxGold = 9_999_999;
/** The saved rolls a player keeps per character. */
export const maxSavedRolls = 20;
/** The letters of a character's notes, a few pages. */
export const maxNotes = 5000;

/**
 * Notes written on two devices at once, both kept: the one that holds the other, or else one under
 * the other.
 */
export function joinedNotes(saved: string, written: string): string
{
    return written.includes(saved) ? written : saved.includes(written) ? saved : `${saved}\n\n${written}`;
}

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

/** A session's, a preset's, a track's, a sound's or a picture's name, tidied the same way for its list. */
export function listName(name: string): string
{
    return capitalised(name.trim().slice(0, 60));
}

/** The order every list of named things shows in. */
export function byName(a: { name: string }, b: { name: string }): number
{
    return a.name.localeCompare(b.name);
}
