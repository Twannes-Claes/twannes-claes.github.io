import { ConvexError, v, type Infer } from 'convex/values';

import { listName, storageBudget, tokenName } from '../content/limits';
import { cleanConditions } from '../content/conditions';
import { tableSettings } from '../content/tableSettings';
import { colourPattern } from '../map/colours';
import { cleanCutOut, within } from '../map/cutOut';
import { cleanStats } from '../map/health';
import { cleanAura } from '../map/size';

import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx } from './_generated/server';
import { requireHost, requireSession } from './access';
import { limit } from './limits';
import { cleanTrack, maxTracks } from './music';
import { storedPicture, sweepDelay } from './pictures';
import { cleanSettings, maxAvatarBytes, maxMonsters } from './play';
import { cleanPreset, maxPresets } from './presets';
import { cutOutValidator, scenarioValidator, tableSettingsValidator, tokenValidator } from './schema';
import { cleanScenario, maxScenarios, scenariosOf } from './sessions';
import { tokensOf } from './sight';
import { claimed, totalBytes } from './usage';

/*
 * A prepared session out of the backend and back in, for its .tavrn file, see Session files in
 * PLAN.md. The file itself, with its version, is services/sessionFile.ts. What a file holds is
 * sessionFileValidator, and any change to it, also one made through schema.ts, needs a new version.
 */

/** With about eleven reads each, this many stay well inside what one mutation may read. */
const maxPictures = 200;

const broken = 'That file is damaged, or not from Tavrn.';

/**
 * No ids, as those mean nothing in another library: a map or monster names a picture, prop, preset
 * or track by its place in the file's own list.
 */
export const sessionFileValidator = v.object({
    name: v.string(),
    settings: tableSettingsValidator,
    props: v.array(v.object({ name: v.string(), width: v.number(), height: v.number(), picture: v.number() })),
    presets: v.array(v.object({ name: v.string(), markdown: v.string(), downs: v.boolean(), color: v.string(), picture: v.optional(v.number()), cutOut: v.optional(cutOutValidator) })),
    tracks: v.array(v.object({ name: v.string(), videoId: v.string() })),
    maps: v.array(
        v.object({
            scenario: scenarioValidator.omit('id', 'background', 'props', 'music').extend({
                background: v.union(v.number(), v.null()),
                props: v.array(scenarioValidator.fields.props.element.omit('src').extend({ prop: v.number() })),
                music: v.optional(v.number()),
            }),
            // Everything a token has but the player behind it and what only a game gives it.
            monsters: v.array(
                tokenValidator
                    .omit('sessionId', 'scenarioId', 'userId', 'kind', 'avatar', 'avatarId', 'presetId', 'characterId', 'companionId', 'summonOf', 'path', 'movedAt', 'stood', 'inSight', 'leavingUntil', 'away')
                    .extend({ preset: v.optional(v.number()), picture: v.optional(v.number()) }),
            ),
        }),
    ),
});

export type SessionFile = Infer<typeof sessionFileValidator>;
type Monster = SessionFile['maps'][number]['monsters'][number];

const mapValidator = sessionFileValidator.fields.maps.element.fields.scenario;
const monsterValidator = sessionFileValidator.fields.maps.element.fields.monsters.element;

/** A stored document's fields that the file has too. */
function kept<T extends object>(fields: object, doc: object): T
{
    return Object.fromEntries(Object.entries(doc).filter(([key]) => key in fields)) as T;
}

/** A list that takes each thing once and gives its place in it. */
function listed<T>()
{
    const items: T[] = [];
    const places = new Map<string, number>();

    return {
        items,
        place: (key: string, item: T) =>
        {
            const place = places.get(key) ?? items.push(item) - 1;

            places.set(key, place);

            return place;
        },
    };
}

/** A prepared session as its file holds it, and its pictures, for the browser to fetch and add. */
export const read = query({
    args: { sessionId: v.id('sessions') },
    handler: async (ctx, { sessionId }): Promise<{ session: SessionFile; pictures: string[] }> =>
    {
        const session = await requireSession(ctx, sessionId);

        if (session.played === true)
            throw new ConvexError('Only a prepared session can be downloaded.');

        const scenarios = new Map((await scenariosOf(ctx, sessionId)).map(({ scenario }) => [scenario.id, scenario]));
        const tokens = (await tokensOf(ctx, sessionId)).filter((token) => token.kind === 'npc');
        const library = await ctx.db
            .query('pictures')
            .withIndex('by_ownerId', (q) => q.eq('ownerId', session.ownerId))
            .take(1000);
        const bySrc = new Map(library.map((picture) => [picture.storageId as string, picture]));
        const pictures = listed<string>();
        const props = listed<SessionFile['props'][number]>();
        const presets = listed<SessionFile['presets'][number]>();
        const tracks = listed<SessionFile['tracks'][number]>();
        const picture = (src: string) => pictures.place(src, src);
        const maps: SessionFile['maps'] = [];

        for (const id of session.order)
        {
            const scenario = scenarios.get(id);

            if (!scenario)
                continue;

            const { background, music, props: placed, ...rest } = scenario;
            const trackId = music === undefined ? null : ctx.db.normalizeId('music', music);
            const track = trackId && (await ctx.db.get('music', trackId));
            const monsters: Monster[] = [];

            for (const token of tokens.filter((token) => token.scenarioId === id))
            {
                const { cutOut, ...monster } = kept<Monster>(monsterValidator.fields, token);
                const preset = token.presetId && (await ctx.db.get('presets', token.presetId));

                monsters.push({
                    ...monster,
                    // A picture of its own, from before presets. Any other is its preset's.
                    ...(token.avatarId && { picture: picture(token.avatarId), cutOut }),
                    ...(preset && {
                        preset: presets.place(preset._id, {
                            name: preset.name,
                            markdown: preset.markdown,
                            downs: preset.downs,
                            color: preset.color,
                            ...(preset.avatarId && { picture: picture(preset.avatarId), cutOut: preset.cutOut }),
                        }),
                    }),
                });
            }

            maps.push({
                scenario: {
                    ...kept<Omit<typeof rest, 'id'>>(mapValidator.fields, rest),
                    background: background === null ? null : picture(background),
                    props: placed.flatMap(({ src, ...prop }) =>
                    {
                        const source = bySrc.get(src);

                        return source ? { ...prop, prop: props.place(src, { name: source.name, width: source.width, height: source.height, picture: picture(src) }) } : [];
                    }),
                    ...(track && { music: tracks.place(track._id, { name: track.name, videoId: track.videoId }) }),
                },
                monsters,
            });
        }

        if (pictures.items.length > maxPictures)
            throw new ConvexError(`A file holds at most ${maxPictures} pictures, and this session has more.`);

        return {
            session: { name: session.name, settings: kept(tableSettingsValidator.fields, session), props: props.items, presets: presets.items, tracks: tracks.items, maps },
            pictures: pictures.items,
        };
    },
});

/** JSON can say 1e999, which is Infinity, and a map that wide never finishes drawing. */
function finite(value: unknown): boolean
{
    if (typeof value === 'number')
        return Number.isFinite(value);

    return typeof value !== 'object' || value === null || Object.values(value).every(finite);
}

/** Refuses what the validator lets through but no session has, as a file can come from anyone. */
function checkFile(file: SessionFile, pictures: number)
{
    if (file.maps.length > maxScenarios)
        throw new ConvexError(`A session holds at most ${maxScenarios} maps.`);

    if (file.maps.reduce((sum, map) => sum + map.monsters.length, 0) > maxMonsters)
        throw new ConvexError(`A session holds at most ${maxMonsters} monsters.`);

    if (pictures > maxPictures)
        throw new ConvexError(`A file holds at most ${maxPictures} pictures.`);

    const drawable = file.maps.every(({ scenario: { width, height, grid, outside, mists = [] } }) =>
        width > 0 && height > 0 && width <= 100_000 && height <= 100_000 && grid.size >= 1 && grid.feetPerCell > 0 &&
        [grid.color, ...(outside === undefined ? [] : [outside]), ...mists.map((mist) => mist.color)].every((color) => colourPattern.test(color)));

    // Each prop, preset and track is in the file once, so more than what uses them is no file of ours.
    if (!drawable || !finite(file) || file.props.length > maxPictures || file.presets.length > maxMonsters || file.tracks.length > maxScenarios)
        throw new ConvexError(broken);
}

function checkRoom(bytes: number)
{
    if (bytes > storageBudget)
        throw new ConvexError('Not enough storage left for this session.');
}

/** What a place in one of the file's lists names. */
function at<T>(list: T[], place: number): T
{
    const item = list[place];

    if (item === undefined)
        throw new ConvexError(broken);

    return item;
}

/**
 * Before a file's pictures are sent: checks the rest of it, so a bad one uploads nothing, and gives
 * an address for each picture. Ones sent and never claimed by restore go with the sweep, see
 * pictures.ts.
 */
export const begin = mutation({
    args: { file: sessionFileValidator, pictures: v.number(), bytes: v.number() },
    handler: async (ctx, { file, pictures, bytes }): Promise<string[]> =>
    {
        await limit(ctx, await requireHost(ctx), 'restore');
        checkFile(file, pictures);
        checkRoom((await totalBytes(ctx)) + bytes);

        if (pictures > 0)
            await ctx.scheduler.runAfter(sweepDelay, internal.pictures.sweep, { since: Date.now() });

        return await Promise.all(Array.from({ length: pictures }, () => ctx.storage.generateUploadUrl()));
    },
});

/**
 * Makes a new session from a file, its pictures uploaded first, in the file's order. All in this
 * one mutation, like copyMaps, so a refused file leaves no half a session.
 */
export const restore = mutation({
    args: { file: sessionFileValidator, pictures: v.array(v.id('_storage')) },
    handler: async (ctx, { file, pictures }): Promise<Id<'sessions'>> =>
    {
        const ownerId = await requireHost(ctx);

        checkFile(file, pictures.length);

        const settings = cleanSettings(file.settings);
        const { system } = tableSettings(settings);
        const srcs = await restoreProps(ctx, ownerId, file.props, pictures);
        const presets = await restorePresets(ctx, ownerId, file.presets, pictures);
        const tracks = await restoreTracks(ctx, ownerId, file.tracks);
        const maps = file.maps.map((map) => ({ ...map, id: crypto.randomUUID() as string }));
        const sessionId = await ctx.db.insert('sessions', { ...settings, ownerId, name: listName(file.name) || 'New session', order: maps.map((map) => map.id), updatedAt: Date.now() });
        /** The backgrounds and the monsters' own pictures, which several maps or monsters can share. */
        const kept = new Map<number, Id<'_storage'>>();

        for (const { id, scenario, monsters } of maps)
        {
            const { background, music, props, notes } = scenario;

            if (background !== null && !kept.has(background))
            {
                kept.set(background, await keepPicture(ctx, at(pictures, background)));
                await ctx.db.insert('mapPictures', { sessionId, storageId: at(pictures, background) });
            }

            await ctx.db.insert('scenarios', {
                sessionId,
                scenario: await cleanScenario(ctx, ownerId, {
                    ...scenario,
                    id,
                    background: background === null ? null : at(pictures, background),
                    music: music === undefined ? undefined : at(tracks, music),
                    props: props.map(({ prop, ...placed }) => ({ ...placed, src: at(srcs, prop) })),
                    notes: notes?.map((note) => ({ ...note, id: crypto.randomUUID() })),
                }),
            });

            for (const { preset: place, picture, cutOut, ...monster } of monsters)
            {
                const preset = place === undefined ? null : at(presets, place);

                if (picture !== undefined && !kept.has(picture))
                    kept.set(picture, await keepPicture(ctx, at(pictures, picture), maxAvatarBytes));

                await ctx.db.insert('tokens', {
                    ...cleanMonster(monster),
                    conditions: monster.conditions && cleanConditions(system, monster.conditions),
                    sessionId,
                    scenarioId: id,
                    kind: 'npc',
                    presetId: preset?._id,
                    ...(picture === undefined
                        ? { avatar: preset?.avatar, cutOut: preset?.cutOut }
                        : { avatar: at(pictures, picture), avatarId: at(pictures, picture), ...cleanCutOut(cutOut) }),
                });
            }
        }

        checkRoom(await totalBytes(ctx));

        return sessionId;
    },
});

/** An uploaded picture kept, checked like any other. An error takes all of restore back. */
async function keepPicture(ctx: MutationCtx, storageId: Id<'_storage'>, maxBytes?: number): Promise<Id<'_storage'>>
{
    if (!(await storedPicture(ctx, storageId, maxBytes)))
        throw new ConvexError('A picture in that file is damaged or too big.');

    return storageId;
}

/** An uploaded picture the library turned out to have already. */
async function dropUpload(ctx: MutationCtx, storageId: Id<'_storage'>)
{
    // Someone else's file, named here to have it deleted.
    if (await claimed(ctx, storageId))
        throw new ConvexError(broken);

    await ctx.storage.delete(storageId);
}

/**
 * The file's props in the host's library, by the picture each has now. One with the same content is
 * used again, told by the server's own checksum, as one in the file could be made up.
 */
async function restoreProps(ctx: MutationCtx, ownerId: Id<'users'>, props: SessionFile['props'], pictures: Id<'_storage'>[]): Promise<Id<'_storage'>[]>
{
    if (props.length === 0)
        return [];

    const srcs: Id<'_storage'>[] = [];
    const library = await ctx.db
        .query('pictures')
        .withIndex('by_ownerId', (q) => q.eq('ownerId', ownerId))
        .take(1000);

    for (const { name, width, height, picture } of props)
    {
        const storageId = at(pictures, picture);
        const file = await ctx.db.system.get('_storage', storageId);

        if (!file || width <= 0 || height <= 0)
            throw new ConvexError(broken);

        let twin: Id<'_storage'> | null = null;

        for (const known of library.filter((known) => known.bytes === file.size))
        {
            if ((await ctx.db.system.get('_storage', known.storageId))?.sha256 === file.sha256)
                twin = known.storageId;

        }

        if (twin)
        {
            await dropUpload(ctx, storageId);
            srcs.push(twin);
            continue;
        }

        await keepPicture(ctx, storageId);
        await ctx.db.insert('pictures', { ownerId, storageId, name: listName(name) || 'Prop', width, height, bytes: file.size, hash: file.sha256 });
        srcs.push(storageId);
    }

    return srcs;
}

/** The file's presets in the host's library. One with the same name and stat block is used again. */
async function restorePresets(ctx: MutationCtx, ownerId: Id<'users'>, presets: SessionFile['presets'], pictures: Id<'_storage'>[]): Promise<Doc<'presets'>[]>
{
    const library = await ctx.db
        .query('presets')
        .withIndex('by_ownerId', (q) => q.eq('ownerId', ownerId))
        .take(maxPresets);
    const restored: Doc<'presets'>[] = [];
    let count = library.length;

    for (const { picture, cutOut, ...sent } of presets)
    {
        const preset = cleanPreset(sent);
        const storageId = picture === undefined ? null : at(pictures, picture);
        const twin = library.find((known) => known.name === preset.name && known.markdown === preset.markdown);

        if (twin)
        {
            if (storageId)
                await dropUpload(ctx, storageId);

            restored.push(twin);
            continue;
        }

        if (++count > maxPresets)
            throw new ConvexError(`The library holds at most ${maxPresets} presets.`);

        const shown = storageId && { avatar: storageId, avatarId: await keepPicture(ctx, storageId, maxAvatarBytes), ...cleanCutOut(cutOut) };
        const added = await ctx.db.get('presets', await ctx.db.insert('presets', { ownerId, ...preset, ...shown }));

        if (added)
            restored.push(added);

    }

    return restored;
}

/** The file's links in the host's music. One to the same video is used again. */
async function restoreTracks(ctx: MutationCtx, ownerId: Id<'users'>, tracks: SessionFile['tracks']): Promise<Id<'music'>[]>
{
    const library = await ctx.db
        .query('music')
        .withIndex('by_ownerId', (q) => q.eq('ownerId', ownerId))
        .take(maxTracks);
    const restored: Id<'music'>[] = [];
    let count = library.length;

    for (const sent of tracks)
    {
        const track = cleanTrack(sent.name, sent.videoId);
        const twin = library.find((known) => known.videoId === track.videoId);

        if (!twin && ++count > maxTracks)
            throw new ConvexError(`The music holds at most ${maxTracks} links.`);

        restored.push(twin?._id ?? (await ctx.db.insert('music', { ownerId, ...track })));
    }

    return restored;
}

/** A monster's own fields in range, as each would be when set by hand, see play.ts. */
function cleanMonster({ hp, maxHp, tempHp, ac, perception, initiative, elevation, ...monster }: Omit<Monster, 'preset' | 'picture' | 'cutOut'>)
{
    if (!colourPattern.test(monster.color))
        throw new ConvexError(broken);

    return {
        ...monster,
        ...(maxHp !== undefined && cleanStats({ hp: hp ?? maxHp, maxHp, tempHp: tempHp ?? 0, ac: ac ?? 10, perception: perception ?? 10, initiative, elevation })),
        name: tokenName(monster.name) || 'Monster',
        speed: within(monster.speed, 0, 999),
        aura: monster.aura === undefined ? undefined : cleanAura(monster.aura),
    };
}
