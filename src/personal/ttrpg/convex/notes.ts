import { getAuthUserId } from '@convex-dev/auth/server';
import { ConvexError, v } from 'convex/values';

import { joinedNotes, maxNotes } from '../content/limits';

import type { Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { requireAccount } from './access';
import { ownCharacter } from './characters';
import { limit } from './limits';

/*
 * A player's private notepad per saved character, see Player notes in PLAN.md. Only these two
 * calls touch the table, and both only for the character's own player, so not even the GM can read
 * one. Kept off the characters, so typing resends nothing else.
 */

function notesOf(ctx: QueryCtx, characterId: Id<'characters'>)
{
    return ctx.db
        .query('notes')
        .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
        .unique();
}

/** The notes of one of the player's own characters. Null for anyone else. */
export const mine = query({
    args: { characterId: v.id('characters') },
    handler: async (ctx, { characterId }) =>
    {
        const userId = await getAuthUserId(ctx);
        const character = await ctx.db.get('characters', characterId);

        if (!userId || character?.userId !== userId)
            return null;

        const notes = await notesOf(ctx, characterId);

        return { text: notes?.text ?? '', version: notes?.version ?? 0 };
    },
});

/**
 * Saves the notes, and gives their new version. from is the version the writing began from: when
 * another device saved since, both texts are kept, see joinedNotes, and it gives null.
 */
export const save = mutation({
    args: { characterId: v.id('characters'), text: v.string(), from: v.number() },
    handler: async (ctx, { characterId, text, from }) =>
    {
        const userId = await requireAccount(ctx);

        await ownCharacter(ctx, userId, characterId);
        await limit(ctx, userId, 'note');

        const notes = await notesOf(ctx, characterId);
        const behind = notes !== null && notes.version !== from;
        const kept = behind ? joinedNotes(notes.text, text) : text;

        // Joined notes may be longer, and are then only made shorter.
        if (text.length > Math.max(maxNotes, notes?.text.length ?? 0) || kept.length > maxNotes * 3)
            throw new ConvexError(`Keep your notes under ${maxNotes} letters.`);

        const version = (notes?.version ?? 0) + 1;

        if (notes)
            await ctx.db.patch('notes', notes._id, { text: kept, version });
        else
            await ctx.db.insert('notes', { characterId, text: kept, version });

        return kept === text ? version : null;
    },
});

/** A character's notes, when it is deleted. */
export async function clearNotes(ctx: MutationCtx, characterId: Id<'characters'>)
{
    const notes = await notesOf(ctx, characterId);

    if (notes)
        await ctx.db.delete('notes', notes._id);

}
