import { useConvexAuth } from '@convex-dev/auth/react';
import { useConvex, useMutation, useQuery, useQuery_experimental as useSafeQuery } from 'convex/react';
import type { FunctionArgs } from 'convex/server';
import { ConvexError } from 'convex/values';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import type { ChatMessage, ChatSend, Decal, DiceRoll, Draft, Drawing, Live, LoggedHit, PictureBytes, Preset, PropPicture, Scenario, SharedMark, Sound, Token, Track } from '../types';

import { api } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import { sessionStore, upload } from '../services/backend';
import { baseName, toAvatar, toWebp } from '../services/images';
import { explain, notify } from '../services/notify';
import { checkSound } from '../services/sounds';

import { AddMaps } from './AddMaps';
import { Backend } from './Backend';
import { Loading } from './Feedback';
import { MapEditor } from './MapEditor';
import { ReportGroup } from './Report';

interface SessionEditorProps
{
    /** From ?s=, checked by the server, see convex/access.ts. */
    sessionId: string;
    debug: boolean;
}

interface Opened
{
    scenarios: Scenario[];
    library: PropPicture[];
    /** Every stored file that is not a prop, see load in convex/sessions.ts. */
    otherBytes: number;
    backgrounds: PictureBytes[];
}

/** What a call gives, or its failure as a message the editor can show. */
function explained<T>(call: Promise<T>): Promise<T>
{
    return call.catch((reason: unknown) =>
    {
        throw new Error(explain(reason, 'That did not work. Check the connection and try again.'));
    });
}

/** explained for a call that gives nothing back. */
function friendly(call: Promise<unknown>): Promise<void>
{
    return explained(call).then(() => undefined);
}

/** The day in a game's name, as the list of sessions writes it. */
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

/** A preset's picture, shrunk like a player's and uploaded, or nothing without one. */
function presetPicture(picture: Blob | null): Promise<Id<'_storage'> | undefined>
{
    if (!picture)
        return Promise.resolve(undefined);

    return toAvatar(picture).then(upload, () =>
    {
        throw new ConvexError('That picture could not be read. Pick another one.');
    });
}

/** A handout's picture, shrunk to stay sharp full screen on a phone, and uploaded. */
function handoutPicture(picture: File | undefined): Promise<Id<'_storage'> | undefined>
{
    if (!picture)
        return Promise.resolve(undefined);

    return toWebp(picture, 2048).then(({ blob }) => upload(blob), () =>
    {
        throw new ConvexError('That picture could not be read. Pick another one.');
    });
}

/** Before the first tokens arrive, so the map gets the same empty list each time. */
const noTokens: Token[] = [];
const noDrafts: Draft[] = [];
const noMarks: SharedMark[] = [];
const noDrawings: Drawing[] = [];
const noDecals: Decal[] = [];
const noRolls: DiceRoll[] = [];
const noHits: LoggedHit[] = [];
const noChat: ChatMessage[] = [];
const noPresets: Preset[] = [];
const noTracks: Track[] = [];
const noSounds: Sound[] = [];
const noMonsters: Live['monsters'] = [];

/**
 * A saved session in the editor: loaded once when it opens, then the editor holds it and saves
 * changes back, see MapEditor. Playing it is live: whether it runs and where the tokens stand
 * follow the server, see convex/play.ts. Loaded on demand by pages/Editor.tsx, with Convex.
 */
export function SessionEditor(props: SessionEditorProps)
{
    return (
        <Backend>
            <Session {...props} />
        </Backend>
    );
}

function Session({ sessionId, debug }: SessionEditorProps)
{
    const { isLoading, isAuthenticated } = useConvexAuth();
    const convex = useConvex();
    const navigate = useNavigate();
    const id = sessionId as Id<'sessions'>;
    const [store] = useState(() => sessionStore(id));
    const [opened, setOpened] = useState<Opened | null>(null);
    const [error, setError] = useState('');
    // Every tab shares one sign-in, so joining as a player in another tab signs this one in as that
    // player. Signing out, or in as someone else, stops these rather than leaving them to fail.
    const me = useQuery(api.hosts.me, isAuthenticated ? {} : 'skip');
    const hosting = me?.role === 'host' || me?.role === 'owner';
    const notHost = !isLoading && (!isAuthenticated || me !== undefined) && !hosting;
    // The session loads and the live queries start side by side with me, not one after another:
    // each waited on the last was a server round trip more before the map showed.
    const status = useQuery(api.play.status, hosting ? { sessionId } : 'skip');
    const tokens = useQuery(api.play.tokens, hosting ? { sessionId: id } : 'skip');
    const fog = useQuery(api.play.fog, hosting ? { sessionId: id } : 'skip');
    const ping = useQuery(api.play.ping, hosting ? { sessionId: id } : 'skip');
    const spell = useQuery(api.play.spell, hosting ? { sessionId: id } : 'skip');
    const lastHit = useQuery(api.play.lastHit, hosting ? { sessionId: id } : 'skip');
    const decals = useQuery(api.play.decals, hosting ? { sessionId: id } : 'skip');
    const drafts = useQuery(api.play.drafts, hosting ? { sessionId: id } : 'skip');
    const marks = useQuery(api.play.marks, hosting ? { sessionId: id } : 'skip');
    const drawings = useQuery(api.play.drawings, hosting ? { sessionId: id } : 'skip');
    const presets = useQuery(api.presets.list, hosting ? {} : 'skip');
    const monsters = useQuery(api.play.monsters, hosting ? { sessionId: id } : 'skip');
    const placeMonster = useMutation(api.play.placeMonster);
    const setMonster = useMutation(api.play.setMonster);
    const sendFeedback = useMutation(api.feedback.send);
    const savePreset = useMutation(api.presets.save);
    const removePreset = useMutation(api.presets.remove);
    // These give their error rather than throw it, so the session goes on without its music.
    const tracks = useSafeQuery({ query: api.music.list, args: hosting ? {} : 'skip' });
    const saveTrack = useMutation(api.music.save);
    const removeTrack = useMutation(api.music.remove);
    const sounds = useSafeQuery({ query: api.sounds.list, args: hosting ? {} : 'skip' });
    const addSound = useMutation(api.sounds.add);
    const removeSound = useMutation(api.sounds.remove);
    const saveFog = useMutation(api.play.saveFog);
    const resetFog = useMutation(api.play.resetFog);
    const setFogLook = useMutation(api.play.setFogLook);
    const setBlood = useMutation(api.play.setBlood);
    const setSecretSaves = useMutation(api.play.setSecretSaves);
    const setGmColor = useMutation(api.play.setGmColor);
    const setPrivateWhispers = useMutation(api.play.setPrivateWhispers);
    const readNote = useMutation(api.play.readNote);
    const setSystem = useMutation(api.sessions.setSystem);
    const setInitiative = useMutation(api.play.setInitiative);
    const setUpNext = useMutation(api.play.setUpNext);
    const setCheck = useMutation(api.play.setCheck);
    const rolls = useQuery(api.dice.list, hosting ? { sessionId: id } : 'skip');
    const hitLog = useQuery(api.hitLog.list, hosting ? { sessionId: id } : 'skip');
    const undoHit = useMutation(api.hitLog.undo);
    const roll = useMutation(api.dice.roll);
    const chat = useQuery(api.chat.list, hosting ? { sessionId: id } : 'skip');
    const sendChat = useMutation(api.chat.send);
    const removeChat = useMutation(api.chat.remove);
    const loot = useQuery(api.loot.list, hosting ? { sessionId: id } : 'skip');
    const changeLoot = useMutation(api.loot.change);
    const startSession = useMutation(api.play.start);
    const resumeSession = useMutation(api.play.resume);
    const endSession = useMutation(api.play.end);
    const freezeSession = useMutation(api.play.freeze);
    const openScenario = useMutation(api.play.open);
    const moveToken = useMutation(api.play.move);
    const kickPlayer = useMutation(api.play.kick);
    const hideNpc = useMutation(api.play.hide);
    const stageNpc = useMutation(api.play.stage);
    const removeNpc = useMutation(api.play.removeMonster);
    const setStats = useMutation(api.play.setStats);
    const setConditions = useMutation(api.play.setConditions);
    const setAura = useMutation(api.play.setAura);
    const setSize = useMutation(api.play.setSize);
    const hit = useMutation(api.play.hit);
    const clearDecals = useMutation(api.play.clearDecals);
    const rest = useMutation(api.play.rest);
    const sendPing = useMutation(api.play.sendPing);
    const castSpell = useMutation(api.play.cast);
    const draw = useMutation(api.play.draw);
    const mark = useMutation(api.play.mark);
    const drawLine = useMutation(api.play.drawLine);
    const eraseDrawings = useMutation(api.play.eraseDrawings);
    const unheard = [tracks, sounds].find((list) => list.status === 'error')?.error;

    useEffect(() =>
    {
        if (!unheard)
            return;

        console.error(unheard);
        notify('Your music did not load.');
    }, [unheard]);

    useEffect(() =>
    {
        // Refused by the server for anyone but the host, see convex/access.ts.
        if (!isAuthenticated)
            return;

        let cancelled = false;

        convex
            .query(api.sessions.load, { sessionId: id })
            .then((session) =>
            {
                if (!cancelled)
                    setOpened(session);

            })
            .catch((reason: unknown) =>
            {
                if (!cancelled)
                    setError(explain(reason, 'That session could not be opened.'));

            });

        return () =>
        {
            cancelled = true;
        };
    }, [convex, isAuthenticated, id]);

    const live: Live | undefined = status
        ? {
            sessionId,
            played: status.played,
            joined: status.joined,
            live: status.live,
            frozen: status.frozen,
            password: status.password ?? '',
            activeScenarioId: status.activeScenarioId,
            tokens: tokens ?? noTokens,
            joinPath: `/tavrn/join?s=${sessionId}`,
            // The table plays in the copy, so the editor goes on there.
            start: (password, scenarioId) =>
                friendly(
                    startSession({ sessionId: id, password, scenarioId, date: dateFormat.format(new Date()) })
                        .then((gameId) => navigate(`/tavrn/edit?s=${gameId}`)),
                ),
            resume: (scenarioId) => friendly(resumeSession({ sessionId: id, scenarioId })),
            end: (discard) =>
                explained(
                    endSession({ sessionId: id, discard }).then((result) =>
                    {
                        if (result === 'deleted')
                            navigate('/tavrn');

                        return result;
                    }),
                ),
            freeze: (frozen) => friendly(freezeSession({ sessionId: id, frozen })),
            open: (scenarioId) => friendly(openScenario({ sessionId: id, scenarioId })),
            move: (tokenId, to, path) =>
                friendly(moveToken({ tokenId: tokenId as Id<'tokens'>, x: to.x, y: to.y, path })),
            kick: (tokenId) => friendly(kickPlayer({ tokenId: tokenId as Id<'tokens'> })),
            monsters: monsters ?? noMonsters,
            placeMonster: (presetId, scenarioId, at, stack) =>
                friendly(placeMonster({ sessionId: id, scenarioId, presetId: presetId as Id<'presets'>, at, stack })),
            setMonster: (tokenId, monster) => friendly(setMonster({ tokenId: tokenId as Id<'tokens'>, ...monster })),
            hide: (tokenId, hidden) => friendly(hideNpc({ tokenId: tokenId as Id<'tokens'>, hidden })),
            stage: (tokenId, at, hidden) => friendly(stageNpc({ tokenId: tokenId as Id<'tokens'>, at, hidden })),
            removeMonster: (tokenId) => friendly(removeNpc({ tokenId: tokenId as Id<'tokens'> })),
            setStats: (tokenId, stats) => friendly(setStats({ tokenId: tokenId as Id<'tokens'>, ...stats })),
            setConditions: (tokenId, conditions) => friendly(setConditions({ tokenId: tokenId as Id<'tokens'>, conditions })),
            setAura: (tokenId, feet) => friendly(setAura({ tokenId: tokenId as Id<'tokens'>, feet })),
            setSize: (tokenId, size) => friendly(setSize({ tokenId: tokenId as Id<'tokens'>, size })),
            lastHit: lastHit ?? null,
            hit: (tokenIds, kind, amount, halved, attackerId, spell) => friendly(hit({ sessionId: id, tokenIds: tokenIds as Id<'tokens'>[], kind, amount, halved: halved as Id<'tokens'>[], attackerId: attackerId as Id<'tokens'> | undefined, spell })),
            hitLog: hitLog ?? noHits,
            undoHit: (hitId) => friendly(undoHit({ sessionId: id, hitId: hitId as Id<'hitLog'> })),
            decals: decals ?? noDecals,
            clearDecals: () => friendly(clearDecals({ sessionId: id })),
            rest: (tokenId) => friendly(rest({ sessionId: id, tokenId: tokenId as Id<'tokens'> | undefined })),
            fog: fog ?? null,
            saveFog: (shared, forget) => friendly(saveFog({ sessionId: id, ...shared, forget })),
            resetFog: () => friendly(resetFog({ sessionId: id })),
            ping,
            sendPing: (at, call) => friendly(sendPing({ sessionId: id, ...at, call })),
            spell,
            cast: ({ kind, from, to }, element) => friendly(castSpell({ sessionId: id, kind, from, to, element })),
            drafts: drafts ?? noDrafts,
            draw: (tokenId, points, feet) => friendly(draw({ tokenId: tokenId as Id<'tokens'>, points, feet })),
            marks: marks ?? noMarks,
            mark: (next) => friendly(mark({ sessionId: id, mark: next })),
            drawings: drawings ?? noDrawings,
            drawLine: (key, points, pen) => friendly(drawLine({ sessionId: id, key, points, pen })),
            eraseDrawings: (ids) => friendly(eraseDrawings({ sessionId: id, drawingIds: ids as Id<'drawings'>[] })),
            fogLook: status.fogLook,
            setFogLook: (look) => friendly(setFogLook({ sessionId: id, look })),
            blood: status.blood,
            setBlood: (blood) => friendly(setBlood({ sessionId: id, blood })),
            secretSaves: status.secretSaves,
            setSecretSaves: (secret) => friendly(setSecretSaves({ sessionId: id, secret })),
            gmColor: status.gmColor,
            setGmColor: (color) => friendly(setGmColor({ sessionId: id, color })),
            privateWhispers: status.privateWhispers,
            setPrivateWhispers: (secret) => friendly(setPrivateWhispers({ sessionId: id, secret })),
            notesRead: status.notesRead,
            readNote: (noteId) => friendly(readNote({ sessionId: id, noteId })),
            system: status.system,
            setSystem: (system) => friendly(setSystem({ sessionId: id, system })),
            initiative: status.initiative,
            setInitiative: (fight) => friendly(setInitiative({ sessionId: id, initiative: fight })),
            check: status.check,
            setCheck: (check) => friendly(setCheck({ sessionId: id, check })),
            rolls: rolls ?? noRolls,
            roll: (ask) => explained(roll({ sessionId: id, ...ask })),
            chat: chat ?? noChat,
            deleteChat: (messageId) => friendly(removeChat({ messageId: messageId as Id<'messages'> })),
            sendChat: ({ text, to, handout, picture }: ChatSend) =>
                friendly(
                    handoutPicture(picture)
                        .then((storageId) => sendChat({ sessionId: id, text, to: to as Id<'tokens'> | undefined, handout, storageId }))
                        .then((sent) =>
                        {
                            if (!sent)
                                throw new ConvexError('That file is not a picture, or it is too big.');

                        }),
                ),
            loot: loot ?? null,
            changeLoot: (change) => friendly(changeLoot({ sessionId: id, change: change as FunctionArgs<typeof api.loot.change>['change'] })),
            upNext: status.upNext,
            setUpNext: (on) => friendly(setUpNext({ sessionId: id, upNext: on })),
            presets: presets ?? noPresets,
            savePreset: (preset, picture, presetId) =>
                presetPicture(picture)
                    .then((storageId) => savePreset({ ...preset, storageId, presetId: presetId as Id<'presets'> | undefined }))
                    .then((saved) =>
                    {
                        if (!saved)
                            throw new ConvexError('That picture was refused. Pick another one.');

                        return saved;
                    })
                    .catch((reason: unknown) =>
                    {
                        throw new Error(explain(reason, 'That preset did not save. Try again.'));
                    }),
            removePreset: (presetId) => friendly(removePreset({ presetId: presetId as Id<'presets'> })),
            tracks: tracks.status === 'success' ? tracks.data : noTracks,
            saveTrack: (track, trackId) => friendly(saveTrack({ ...track, trackId: trackId as Id<'music'> | undefined })),
            removeTrack: (trackId) => friendly(removeTrack({ trackId: trackId as Id<'music'> })),
            sounds: sounds.status === 'success' ? sounds.data : noSounds,
            addSound: (file) =>
                friendly(
                    checkSound(file)
                        .then(() => upload(file))
                        .then((storageId) => addSound({ storageId, name: baseName(file) }))
                        .then((added) =>
                        {
                            if (!added)
                                throw new Error(`${file.name} was refused. Pick another file.`);

                        }),
                ),
            removeSound: (soundId) => friendly(removeSound({ soundId: soundId as Id<'sounds'> })),
        }
        : undefined;

    // Also once the live status is there, as it says which map and view to open on.
    if (opened && status !== undefined && !notHost)
    {
        return (
            <MapEditor
                initial={opened.scenarios}
                library={opened.library}
                otherBytes={opened.otherBytes}
                backgrounds={opened.backgrounds}
                store={store}
                debug={debug}
                live={live}
                mapSources={(onAdd, onClose) => <AddMaps sessionId={id} onAdd={onAdd} onClose={onClose} />}
                feedback={<ReportGroup onSend={sendFeedback} />}
            />
        );
    }

    // A refused load is only shown once me says why, as the sign in above.
    if (!notHost && (!error || me === undefined))
    {
        return (
            <main className="ttrpg-placeholder ttrpg-placeholder--still">
                <Loading>Opening the session</Loading>
            </main>
        );
    }

    return (
        <main className="ttrpg-placeholder">
            <h1>{notHost ? 'Signed out' : 'Could not open it'}</h1>
            <p>{notHost ? 'This browser is not signed in as the host. Sign in with Discord to open this session.' : error}</p>
            <p>
                <Link to="/tavrn" className="ttrpg-link">
                    Back to your sessions
                </Link>
            </p>
        </main>
    );
}
