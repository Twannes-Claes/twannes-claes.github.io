import { getAuthUserId } from '@convex-dev/auth/server';
import { ConvexError, v } from 'convex/values';

import type { CreatureSize, CutOut } from '../types';
import { byName, capitalised, maxCharacters, maxSummons, tokenName } from '../content/limits';
import { colourPattern } from '../map/colours';
import { cleanCutOut } from '../map/cutOut';
import { cleanStats } from '../map/health';

import type { Doc, Id } from './_generated/dataModel';
import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { requireAccount } from './access';
import { clearSaved } from './dice';
import { limit } from './limits';
import { clearNotes } from './notes';
import { storedPicture } from './pictures';
import { maxAvatarBytes, showLook } from './play';
import { cutOutValidator, sizeValidator } from './schema';
import { summonsOf } from './summons';
import { dropFile } from './usage';

/*
 * A player's saved characters, see "Player accounts" in PLAN.md. Only a player signed in with
 * Discord keeps them: joining a table saves the character, and next time it fills the join form.
 * The character owns its picture; a token joined as it only shows its id, so a
 * token leaving never deletes it.
 */

/** What the join form sends, already checked by join in play.ts. */
interface CharacterFields
{
    name: string;
    color: string;
    size: CreatureSize;
    maxHp: number;
    ac: number;
    perception: number;
    initiative?: number;
    /** Only when changed, for the picture it already has. */
    cutOut?: CutOut;
}

/** The signed-in player's characters, by name. Null for an anonymous player, who keeps none. */
export const mine = query({
    args: {},
    handler: async (ctx) =>
    {
        const userId = await getAuthUserId(ctx);

        if (!userId || (await ctx.db.get('users', userId))?.isAnonymous)
            return null;

        const characters = await ctx.db
            .query('characters')
            .withIndex('by_userId', (q) => q.eq('userId', userId))
            .take(maxCharacters);

        const withCompanions = await Promise.all(
            characters.map(async ({ _id, name, color, size, maxHp, ac, perception, initiative, avatar, cutOut }) =>
            {
                const companions = await ctx.db
                    .query('companions')
                    .withIndex('by_characterId', (q) => q.eq('characterId', _id))
                    .take(10);

                return { id: _id, name: capitalised(name), color, size, maxHp, ac, perception, initiative, avatar, cutOut, companions: companions.map((c) => ({ id: c._id, name: capitalised(c.name), size: c.size, maxHp: c.maxHp, ac: c.ac, avatar: c.avatar, cutOut: c.cutOut })) };
            }),
        );

        return withCompanions.sort(byName);
    },
});

/** The tokens joined as a character, at every table, or with a companion that one's beside them. */
async function tokensAs(ctx: QueryCtx, characterId: Id<'characters'>, companionId?: Id<'companions'>): Promise<Doc<'tokens'>[]>
{
    const tokens = await ctx.db
        .query('tokens')
        .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
        .take(100);

    if (!companionId)
        return tokens;

    const summons = await Promise.all(tokens.map((token) => summonsOf(ctx, token._id)));

    return summons.flat().filter((summon) => summon.companionId === companionId);
}

/** Changes a character, and how its tokens look. The numbers at a table are its own, so they stay. */
export async function changeCharacter(ctx: MutationCtx, character: Doc<'characters'>, fields: Partial<CharacterFields>)
{
    const { name, color, size } = { ...character, ...fields };

    await ctx.db.patch('characters', character._id, fields);

    for (const token of await tokensAs(ctx, character._id))
        await showLook(ctx, token, { name, color, size, cutOut: fields.cutOut });

}

/** A stored picture becomes a character's, or its companion's, on every token of it. The old file goes. */
export async function changePicture(ctx: MutationCtx, character: Doc<'characters'>, companion: Doc<'companions'> | null, storageId: Id<'_storage'>, picture: { avatar: string; cutOut: CutOut | undefined })
{
    const old = (companion ?? character).avatarId;

    if (old && old !== storageId)
        await dropFile(ctx, old);

    if (companion)
        await ctx.db.patch('companions', companion._id, { ...picture, avatarId: storageId });
    else
        await ctx.db.patch('characters', character._id, { ...picture, avatarId: storageId });

    for (const token of await tokensAs(ctx, character._id, companion?._id))
        await ctx.db.patch('tokens', token._id, picture);

}

/** Deletes a saved companion and its picture. One at a table stays, with its initial in place of it. */
export async function dropCompanion(ctx: MutationCtx, companion: Doc<'companions'>)
{
    if (companion.avatarId)
        await dropFile(ctx, companion.avatarId);

    for (const token of await tokensAs(ctx, companion.characterId, companion._id))
        await ctx.db.patch('tokens', token._id, { companionId: undefined, avatar: undefined, cutOut: undefined });

    await ctx.db.delete('companions', companion._id);
}

/**
 * Keeps what a player joined as: the character they picked, changed to what they sent, or a new
 * one. Null for an anonymous player, and once they have as many as they may keep.
 */
export async function saveCharacter(ctx: MutationCtx, userId: Id<'users'>, characterId: Id<'characters'> | undefined, fields: CharacterFields): Promise<Doc<'characters'> | null>
{
    if ((await ctx.db.get('users', userId))?.isAnonymous)
        return null;

    const picked = characterId ? await ctx.db.get('characters', characterId) : null;

    if (picked && picked.userId === userId)
    {
        await changeCharacter(ctx, picked, fields);

        return { ...picked, ...fields };
    }

    const kept = await ctx.db
        .query('characters')
        .withIndex('by_userId', (q) => q.eq('userId', userId))
        .take(maxCharacters);

    if (kept.length >= maxCharacters)
        return null;

    const id = await ctx.db.insert('characters', { userId, ...fields });

    return await ctx.db.get('characters', id);
}

/**
 * A player deletes a saved character, its picture, its notes, saved rolls and saved summons. A token at a
 * table joined as it keeps playing, with its initial in place of the picture.
 */
export const remove = mutation({
    args: { characterId: v.id('characters') },
    handler: async (ctx, { characterId }) =>
    {
        const userId = await requireAccount(ctx);
        const character = await ctx.db.get('characters', characterId);

        if (!character || character.userId !== userId)
            throw new ConvexError('That character is gone.');

        if (character.avatarId)
            await dropFile(ctx, character.avatarId);

        await ctx.db.delete('characters', characterId);
        await clearNotes(ctx, characterId);
        await clearSaved(ctx, characterId);

        // Its summons go with it, see summons.ts; at a table they stay.
        const companions = await ctx.db
            .query('companions')
            .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
            .take(10);

        for (const companion of companions)
            await dropCompanion(ctx, companion);

        for (const token of await tokensAs(ctx, characterId))
            await ctx.db.patch('tokens', token._id, { characterId: undefined, ...(token.avatarId ? {} : { avatar: undefined, cutOut: undefined }) });

        return null;
    },
});

/** Checks a name the way join in play.ts does. */
function cleanName(name: string): string
{
    const clean = tokenName(name);

    if (!clean)
        throw new ConvexError('It needs a name.');

    return clean;
}

/** A character of the player's own, or an error for the page to show. */
export async function ownCharacter(ctx: QueryCtx, userId: Id<'users'>, characterId: Id<'characters'>): Promise<Doc<'characters'>>
{
    const character = await ctx.db.get('characters', characterId);

    if (!character || character.userId !== userId)
        throw new ConvexError('That character is gone.');

    return character;
}

/** A player makes a character from their account, or changes one, at the tables it plays at too. */
export const save = mutation({
    args: {
        characterId: v.optional(v.id('characters')),
        name: v.string(),
        color: v.string(),
        size: sizeValidator,
        maxHp: v.number(),
        ac: v.number(),
        perception: v.number(),
        initiative: v.optional(v.number()),
        cutOut: v.optional(cutOutValidator),
    },
    handler: async (ctx, { characterId, name, color, size, maxHp, ac, perception, initiative, cutOut }) =>
    {
        const userId = await requireAccount(ctx);
        const stats = cleanStats({ hp: maxHp, maxHp, tempHp: 0, ac, perception, initiative });

        if (!colourPattern.test(color))
            throw new ConvexError('Pick a ring colour.');

        await limit(ctx, userId, 'make');

        if (characterId)
            await ownCharacter(ctx, userId, characterId);

        const saved = await saveCharacter(ctx, userId, characterId, { name: cleanName(name), color, size, maxHp: stats.maxHp, ac: stats.ac, perception: stats.perception, initiative: stats.initiative, ...cleanCutOut(cutOut) });

        if (!saved)
            throw new ConvexError(`You can keep ${maxCharacters} characters at most.`);

        return saved._id;
    },
});

/** A player makes a saved summon for a character, or changes one, at the tables it plays at too. */
export const saveCompanion = mutation({
    args: {
        characterId: v.id('characters'),
        companionId: v.optional(v.id('companions')),
        name: v.string(),
        size: sizeValidator,
        maxHp: v.number(),
        ac: v.number(),
        cutOut: v.optional(cutOutValidator),
    },
    handler: async (ctx, { characterId, companionId, name, size, maxHp, ac, cutOut }) =>
    {
        const userId = await requireAccount(ctx);

        await ownCharacter(ctx, userId, characterId);
        await limit(ctx, userId, 'make');

        const stats = cleanStats({ hp: maxHp, maxHp, tempHp: 0, ac, perception: 10 });
        const fields = { name: cleanName(name), size, maxHp: stats.maxHp, ac: stats.ac, ...cleanCutOut(cutOut) };

        if (companionId)
        {
            const companion = await ctx.db.get('companions', companionId);

            if (!companion || companion.characterId !== characterId)
                throw new ConvexError('That companion is gone.');

            await ctx.db.patch('companions', companionId, fields);

            for (const token of await tokensAs(ctx, characterId, companionId))
                await showLook(ctx, token, { ...fields, color: token.color });

            return companionId;
        }

        const kept = await ctx.db
            .query('companions')
            .withIndex('by_characterId', (q) => q.eq('characterId', characterId))
            .take(maxSummons);

        if (kept.length >= maxSummons)
            throw new ConvexError(`A character can have ${maxSummons} companions at most.`);

        return await ctx.db.insert('companions', { characterId, ...fields });
    },
});

/** A player deletes a saved summon and its picture. One at a table stays. */
export const removeCompanion = mutation({
    args: { companionId: v.id('companions') },
    handler: async (ctx, { companionId }) =>
    {
        const userId = await requireAccount(ctx);
        const companion = await ctx.db.get('companions', companionId);

        if (!companion)
            throw new ConvexError('That companion is gone.');

        await ownCharacter(ctx, userId, companion.characterId);

        await dropCompanion(ctx, companion);

        return null;
    },
});

/**
 * A picture for a saved character or summon, from the account page through /avatar in http.ts.
 * Deletes the file when it cannot be kept, and the old picture when it can.
 */
export const keepPicture = internalMutation({
    args: { userId: v.id('users'), storageId: v.id('_storage'), characterId: v.optional(v.string()), companionId: v.optional(v.string()), cutOut: v.optional(cutOutValidator) },
    handler: async (ctx, { userId, storageId, characterId, companionId, cutOut }) =>
    {
        const companionKey = companionId ? ctx.db.normalizeId('companions', companionId) : null;
        const companion = companionKey ? await ctx.db.get('companions', companionKey) : null;
        const characterKey = companion?.characterId ?? (characterId ? ctx.db.normalizeId('characters', characterId) : null);
        const character = characterKey ? await ctx.db.get('characters', characterKey) : null;
        const keeper = companionId ? companion : character;

        if (!keeper || !character || character.userId !== userId)
        {
            await ctx.storage.delete(storageId);

            return 'not joined';
        }

        const avatar = await storedPicture(ctx, storageId, maxAvatarBytes);

        if (!avatar)
            return 'refused';

        await changePicture(ctx, character, companion, storageId, { avatar, cutOut: cleanCutOut(cutOut).cutOut });

        return 'kept';
    },
});
