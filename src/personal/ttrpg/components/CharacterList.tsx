import { faArrowRightToBracket, faBolt, faCamera, faCheck, faEye, faHeart, faPalette, faPen, faPlus, faShieldHalved, faSignature, faTrashCan, faUpRightAndDownLeftFromCenter, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useAuthToken } from '@convex-dev/auth/react';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useActionState, useRef, useState, type FormEvent } from 'react';

import type { CreatureSize } from '../types';

import { maxCharacters, maxSummons } from '../content/limits';
import { api } from '../convex/_generated/api';
import { ringColours } from '../map/colours';
import { uploadAvatar } from '../services/backend';
import { pictureSrc } from '../services/config';
import { confirmAction } from '../services/confirm';
import { toAvatar } from '../services/images';
import { fail, notify } from '../services/notify';

import { Card } from './Card';
import { Loading, Spinner } from './Feedback';
import { RingPicker } from './RingPicker';
import { SettingRow } from './SettingGroup';
import { SizePicker } from './SizePicker';
import { StatBox } from './StatBox';

interface PictureRingProps
{
    name: string;
    color: string;
    avatar?: string;
}

/** The picture in its ring, which is also the file field named picture, showing what was picked. */
export function PictureRing({ name, color, avatar }: PictureRingProps)
{
    const [preview, setPreview] = useState<string | null>(null);
    const shown = preview ?? avatar;

    const pick = (file: File | undefined) =>
    {
        if (preview)
            URL.revokeObjectURL(preview);

        setPreview(file ? URL.createObjectURL(file) : null);
    };

    return (
        <label className="ttrpg-piece-form__picture" style={{ borderColor: color }} title="Choose a picture">
            {shown ? <img src={pictureSrc(shown)} alt="" /> : <span aria-hidden="true">{name.charAt(0)}</span>}
            <span className="ttrpg-piece-form__camera" aria-hidden="true">
                <FontAwesomeIcon icon={faCamera} />
            </span>
            <input name="picture" type="file" accept="image/*" className="ttrpg-hidden-input" aria-label="Picture" onChange={(event) => pick(event.target.files?.[0])} />
        </label>
    );
}

/** What the form starts from. A character has a ring colour and Perception, a summon neither. */
interface Piece
{
    name?: string;
    color?: string;
    size?: CreatureSize;
    maxHp?: number;
    ac?: number;
    perception?: number;
    initiative?: number;
    avatar?: string;
}

interface Fields
{
    name: string;
    color: string;
    size: CreatureSize;
    maxHp: number;
    ac: number;
    perception: number;
    /** Only a character's, left out when not filled in. */
    initiative?: number;
}

/** A companion made with a new character, saved once the character exists. */
export interface CompanionDraft
{
    name: string;
    size: CreatureSize;
    maxHp: number;
    ac: number;
}

const emptyDraft = { name: '', size: 'medium' as CreatureSize, maxHp: '', ac: '' };

interface PieceFormProps
{
    title: string;
    start: Piece;
    character: boolean;
    /** The ring a summon shows, its character's. */
    ring?: string;
    /** Saves the fields and gives where the picture goes, see uploadAvatar in backend.ts. */
    onSave: (fields: Fields, companions: CompanionDraft[]) => Promise<Parameters<typeof uploadAvatar>[0]>;
    onDone: () => void;
    /** Joining a table as an anonymous player, which saves nothing and has no way back. */
    joining?: boolean;
}

/** The steps of a new character, so someone new sees a few fields at a time. */
const steps = ['Look', 'Numbers', 'Companions'];

/**
 * A character's or a companion's picture, name, ring, size and numbers, new or changed, on the
 * account page and the join form. A new character is made in steps, each a pane of the one form,
 * so every field is sent together at the end, its companions saved once it exists.
 */
export function PieceForm({ title, start, character, ring, onSave, onDone, joining }: PieceFormProps)
{
    const authToken = useAuthToken();
    const [size, setSize] = useState<CreatureSize>(start.size ?? 'medium');
    const [color, setColor] = useState(start.color ?? ringColours[0]);
    // Kept as typed, so the picture ring of the next step shows its first letter.
    const [name, setName] = useState(start.name ?? '');
    const stepped = character && !start.name;
    const [step, setStep] = useState(0);
    const panes = useRef<HTMLDivElement>(null);
    const last = !stepped || step === steps.length - 1;
    const [companions, setCompanions] = useState<CompanionDraft[]>([]);
    const [draft, setDraft] = useState(emptyDraft);
    // The companion's fields stay folded behind a button until one is wanted.
    const [drafting, setDrafting] = useState(false);
    const drafted = draft.name.trim() !== '' && draft.maxHp !== '' && draft.ac !== '';
    const asCompanion = () => ({ name: draft.name.trim(), size: draft.size, maxHp: Number(draft.maxHp), ac: Number(draft.ac) });

    const addCompanion = () =>
    {
        if (!drafted)
            return notify('Give the companion a name, Max HP and AC.');

        setCompanions([...companions, asCompanion()]);
        setDraft(emptyDraft);
        setDrafting(false);
    };

    const stopDrafting = () =>
    {
        setDraft(emptyDraft);
        setDrafting(false);
    };

    // Before the last step, sending the form checks this step's fields and moves on instead.
    const next = (event: FormEvent<HTMLFormElement>) =>
    {
        if (last)
            return;

        event.preventDefault();
        const fields = panes.current?.children[step]?.querySelectorAll('input') ?? [];

        if (Array.from(fields).every((field) => field.reportValidity()))
            setStep(step + 1);

    };

    // The picture is shrunk first, and goes up once the character or summon exists.
    const [, save, saving] = useActionState((_: void, form: FormData) =>
    {
        const picture = form.get('picture');
        const avatar = picture instanceof File && picture.size > 0 ? toAvatar(picture) : Promise.resolve(null);
        const initiative = String(form.get('initiative') ?? '').trim();
        const fields = {
            name: String(form.get('name')),
            color,
            size,
            maxHp: Number(form.get('maxHp')),
            ac: Number(form.get('ac')),
            perception: Number(form.get('perception') ?? 10),
            ...(initiative === '' ? {} : { initiative: Number(initiative) }),
        };

        return avatar.then(
            (blob) =>
                // One filled in but not added yet goes along too, as Join was meant for it as well.
                onSave(fields, drafting && drafted ? [...companions, asCompanion()] : companions)
                    .then(async (to) =>
                    {
                        if (blob && !(await uploadAvatar(to, blob, authToken)))
                            return notify('That picture was refused. Pick another one.');

                        onDone();
                    })
                    .catch(fail('That did not save. Check the connection and try again.')),
            () => notify('That picture could not be read. Pick another one, or go on without one.'),
        );
    }, undefined);

    const picture = (
        <div className="ttrpg-piece-form__portrait">
            <PictureRing name={name} color={character ? color : (ring ?? ringColours[0])} avatar={start.avatar} />
        </div>
    );
    const look = (
        <div className="ttrpg-group__card">
            <SettingRow label="Name" icon={faSignature} field>
                <input name="name" maxLength={30} autoComplete="off" required autoFocus defaultValue={start.name} onChange={(event) => setName(event.target.value)} />
            </SettingRow>
            {character && (
                <SettingRow label="Ring colour" icon={faPalette} stacked>
                    <RingPicker value={color} onChange={setColor} />
                </SettingRow>
            )}
            <SettingRow label="Size" icon={faUpRightAndDownLeftFromCenter}>
                <SizePicker size={size} onChange={setSize} />
            </SettingRow>
        </div>
    );
    const numbers = (
        <div className="ttrpg-stat-boxes">
            <StatBox icon={faHeart} label="Max HP">
                <input name="maxHp" type="number" inputMode="numeric" min={1} max={9999} required placeholder="0" defaultValue={start.maxHp} />
            </StatBox>
            <StatBox icon={faShieldHalved} label="AC" title="Armour class">
                <input name="ac" type="number" inputMode="numeric" min={0} max={50} required placeholder="0" defaultValue={start.ac} />
            </StatBox>
            {character && (
                <StatBox icon={faEye} label="Perception" title="Passive Perception">
                    <input name="perception" type="number" inputMode="numeric" min={0} max={50} required placeholder="10" defaultValue={start.perception} />
                </StatBox>
            )}
            {character && (
                <StatBox icon={faBolt} label="Initiative" title="Added to initiative rolls">
                    <input name="initiative" type="number" inputMode="numeric" min={-20} max={30} placeholder="+0" defaultValue={start.initiative} />
                </StatBox>
            )}
        </div>
    );
    // The draft's fields have no name, so the form's own data leaves them out, and Enter adds it.
    const companionsStep = (
        <div className="ttrpg-piece-form__companions">
            <p className="ttrpg-pop__hint">A pet, familiar or summon. Skip this if there is none.</p>
            {companions.length > 0 && (
                <ul className="ttrpg-piece-form__drafts">
                    {companions.map((companion, index) => (
                        <li key={index}>
                            <span className="ttrpg-row__text">
                                <span className="ttrpg-row__name">{companion.name}</span>
                                <span className="ttrpg-row__detail">
                                    HP {companion.maxHp} · AC {companion.ac}
                                </span>
                            </span>
                            <button type="button" className="ttrpg-icon-button" aria-label={`Remove ${companion.name}`} onClick={() => setCompanions(companions.filter((_, other) => other !== index))}>
                                <FontAwesomeIcon icon={faXmark} />
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {drafting ? (
                <div
                    className="ttrpg-piece-form__draft"
                    onKeyDown={(event) =>
                    {
                        if (event.key !== 'Enter')
                            return;

                        event.preventDefault();
                        addCompanion();
                    }}
                >
                    <div className="ttrpg-group__card">
                        <SettingRow label="Name" icon={faSignature} field>
                            <input maxLength={30} autoComplete="off" autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
                        </SettingRow>
                        <SettingRow label="Size" icon={faUpRightAndDownLeftFromCenter}>
                            <SizePicker size={draft.size} onChange={(size) => setDraft({ ...draft, size })} />
                        </SettingRow>
                    </div>
                    <div className="ttrpg-stat-boxes">
                        <StatBox icon={faHeart} label="Max HP">
                            <input type="number" inputMode="numeric" min={1} max={9999} placeholder="0" value={draft.maxHp} onChange={(event) => setDraft({ ...draft, maxHp: event.target.value })} />
                        </StatBox>
                        <StatBox icon={faShieldHalved} label="AC" title="Armour class">
                            <input type="number" inputMode="numeric" min={0} max={50} placeholder="0" value={draft.ac} onChange={(event) => setDraft({ ...draft, ac: event.target.value })} />
                        </StatBox>
                    </div>
                    <div className="ttrpg-popover__foot">
                        <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={stopDrafting}>
                            Cancel
                        </button>
                        <button type="button" className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm" onClick={addCompanion}>
                            <FontAwesomeIcon icon={faCheck} />
                            Save companion
                        </button>
                    </div>
                </div>
            ) : (
                companions.length < maxSummons && (
                    <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={() => setDrafting(true)}>
                        <FontAwesomeIcon icon={faPlus} />
                        {companions.length > 0 ? 'Add another' : 'Add companion'}
                    </button>
                )
            )}
        </div>
    );
    const pane = (index: number) => `ttrpg-pane ttrpg-piece-form__step${step === index ? '' : ' ttrpg-pane--away'}`;

    return (
        <form action={save} onSubmit={next} noValidate={!last} className="ttrpg-piece-form">
            <h3 className="ttrpg-subhead">{title}</h3>
            {stepped ? (
                <>
                    <ol className="ttrpg-steps" aria-label="Steps">
                        {steps.map((label, index) => (
                            <li key={label} aria-current={step === index ? 'step' : undefined} className={index < step ? 'ttrpg-steps__done' : undefined}>
                                {label}
                            </li>
                        ))}
                    </ol>
                    <div ref={panes} className="ttrpg-panes">
                        <div className={pane(0)} inert={step !== 0}>
                            {picture}
                            {look}
                        </div>
                        <div className={pane(1)} inert={step !== 1}>
                            {numbers}
                        </div>
                        <div className={pane(2)} inert={step !== 2}>
                            {companionsStep}
                        </div>
                    </div>
                </>
            ) : (
                <>
                    {picture}
                    {look}
                    {numbers}
                </>
            )}
            <div className="ttrpg-popover__foot">
                {stepped && step > 0 ? (
                    <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={() => setStep(step - 1)}>
                        Back
                    </button>
                ) : (
                    !joining && (
                        <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={onDone}>
                            Cancel
                        </button>
                    )
                )}
                <button type="submit" className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm" disabled={saving}>
                    {!last ? 'Next' : joining ? (saving ? 'Joining' : 'Join') : saving ? 'Saving' : 'Save'}
                </button>
            </div>
        </form>
    );
}

interface AvatarProps
{
    name: string;
    color: string;
    avatar?: string;
    small?: boolean;
}

/** A round picture in its ring, or the initial without one. */
export function Avatar({ name, color, avatar, small }: AvatarProps)
{
    return (
        <span className={`ttrpg-sheet__avatar${small ? ' ttrpg-sheet__avatar--small' : ''}`} style={{ borderColor: color }} aria-hidden="true">
            {avatar ? <img src={pictureSrc(avatar)} alt="" /> : name.charAt(0)}
        </span>
    );
}

type Character = NonNullable<FunctionReturnType<typeof api.characters.mine>>[number];

/**
 * The characters kept for joining tables, with their companions: a card each, to make, change or
 * delete, see characters.ts. On the join form each card also joins the table as it, with onJoin.
 */
export function CharacterList({ onJoin }: { onJoin?: (character: Character) => Promise<unknown> })
{
    const characters = useQuery(api.characters.mine);
    const saveCharacter = useMutation(api.characters.save);
    const removeCharacter = useMutation(api.characters.remove);
    const saveCompanion = useMutation(api.characters.saveCompanion);
    const removeCompanion = useMutation(api.characters.removeCompanion);
    // What is open: a character or summon by id, 'new', or 'summon' plus the character's id.
    const [editing, setEditing] = useState<string | null>(null);
    const done = () => setEditing(null);
    // The character joining the table as, and why that did not work.
    const [joiningAs, setJoiningAs] = useState<string | null>(null);

    const join = (character: Character) =>
    {
        if (!onJoin)
            return;

        setJoiningAs(character.id);
        onJoin(character)
            .catch(fail('Joining did not work. Check the connection and try again.'))
            .finally(() => setJoiningAs(null));
    };

    const remove = (name: string, action: () => Promise<unknown>) =>
    {
        void confirmAction(`Delete ${name} and its picture?`, 'Delete').then((yes) => (yes ? action() : undefined));
    };

    if (!characters)
    {
        return (
            <Card title="Your characters">
                <Loading>Loading your characters</Loading>
            </Card>
        );
    }

    return (
        <Card title="Your characters">
            {characters.length === 0 && editing !== 'new' && <p className="ttrpg-dashboard__note">{onJoin ? 'Make a character to join with.' : 'Make one here, or join a table.'}</p>}
            <ul className="ttrpg-summons">
                {characters.map((character) => (
                    <li key={character.id} className="ttrpg-summon">
                        {editing === character.id ? (
                            <PieceForm
                                title={`Change ${character.name}`}
                                start={character}
                                character
                                onSave={(fields) => saveCharacter({ characterId: character.id, ...fields }).then((id) => ({ character: id }))}
                                onDone={done}
                            />
                        ) : (
                            <>
                                <div className="ttrpg-summon__head">
                                    <Avatar {...character} />
                                    <span className="ttrpg-row__text">
                                        <span className="ttrpg-row__name">{character.name}</span>
                                        <span className="ttrpg-row__detail">
                                            HP {character.maxHp} · AC {character.ac} · PP {character.perception}
                                        </span>
                                    </span>
                                    <button
                                        type="button"
                                        className="ttrpg-icon-button ttrpg-icon-button--small"
                                        aria-label={`Change ${character.name}`}
                                        title="Change"
                                        onClick={() => setEditing(character.id)}
                                    >
                                        <FontAwesomeIcon icon={faPen} />
                                    </button>
                                    <button
                                        type="button"
                                        className="ttrpg-icon-button ttrpg-icon-button--small"
                                        aria-label={`Delete ${character.name}`}
                                        title="Delete"
                                        onClick={() => remove(character.name, () => removeCharacter({ characterId: character.id }))}
                                    >
                                        <FontAwesomeIcon icon={faTrashCan} />
                                    </button>
                                </div>
                                {onJoin && (
                                    <button
                                        type="button"
                                        className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm"
                                        disabled={joiningAs !== null}
                                        onClick={() => join(character)}
                                    >
                                        {joiningAs === character.id ? <Spinner /> : <FontAwesomeIcon icon={faArrowRightToBracket} />}
                                        {joiningAs === character.id ? 'Joining' : `Join as ${character.name}`}
                                    </button>
                                )}
                            </>
                        )}
                        <div className="ttrpg-kept-summons">
                            <h3 className="ttrpg-subhead">Companions</h3>
                            {character.companions.length > 0 && (
                                <ul className="ttrpg-rows">
                                    {character.companions.map((companion) =>
                                        editing === companion.id ? (
                                            <li key={companion.id}>
                                                <PieceForm
                                                    title={`Change ${companion.name}`}
                                                    start={companion}
                                                    character={false}
                                                    ring={character.color}
                                                    onSave={({ name, size, maxHp, ac }) =>
                                                        saveCompanion({ characterId: character.id, companionId: companion.id, name, size, maxHp, ac }).then((id) => ({ companion: id }))
                                                    }
                                                    onDone={done}
                                                />
                                            </li>
                                        ) : (
                                            <li key={companion.id} className="ttrpg-row">
                                                <span className="ttrpg-row__main ttrpg-row__main--swatch">
                                                    <Avatar {...companion} color={character.color} small />
                                                    <span className="ttrpg-row__text">
                                                        <span className="ttrpg-row__name">{companion.name}</span>
                                                        <span className="ttrpg-row__detail">
                                                            HP {companion.maxHp} · AC {companion.ac}
                                                        </span>
                                                    </span>
                                                </span>
                                                <button
                                                    type="button"
                                                    className="ttrpg-icon-button ttrpg-icon-button--small"
                                                    aria-label={`Change ${companion.name}`}
                                                    title="Change"
                                                    onClick={() => setEditing(companion.id)}
                                                >
                                                    <FontAwesomeIcon icon={faPen} />
                                                </button>
                                                <button
                                                    type="button"
                                                    className="ttrpg-icon-button ttrpg-icon-button--small"
                                                    aria-label={`Delete ${companion.name}`}
                                                    title="Delete"
                                                    onClick={() => remove(companion.name, () => removeCompanion({ companionId: companion.id }))}
                                                >
                                                    <FontAwesomeIcon icon={faTrashCan} />
                                                </button>
                                            </li>
                                        ),
                                    )}
                                </ul>
                            )}
                            {editing === `summon${character.id}` ? (
                                <PieceForm
                                    title={`New companion for ${character.name}`}
                                    start={{}}
                                    character={false}
                                    ring={character.color}
                                    onSave={({ name, size, maxHp, ac }) => saveCompanion({ characterId: character.id, name, size, maxHp, ac }).then((id) => ({ companion: id }))}
                                    onDone={done}
                                />
                            ) : (
                                character.companions.length < maxSummons && (
                                    <button type="button" className="ttrpg-segment ttrpg-add" onClick={() => setEditing(`summon${character.id}`)}>
                                        <FontAwesomeIcon icon={faPlus} />
                                        New companion
                                    </button>
                                )
                            )}
                        </div>
                    </li>
                ))}
                {editing === 'new' && (
                    <li className="ttrpg-summon">
                        <PieceForm
                            title="New character"
                            start={{}}
                            character
                            onSave={(fields, drafts) =>
                                saveCharacter(fields).then(async (id) =>
                                {
                                    for (const companion of drafts)
                                        await saveCompanion({ characterId: id, ...companion });

                                    return { character: id };
                                })}
                            onDone={done}
                        />
                    </li>
                )}
            </ul>
            {editing !== 'new' && characters.length < maxCharacters && (
                <button type="button" className="ttrpg-segment ttrpg-add" onClick={() => setEditing('new')}>
                    <FontAwesomeIcon icon={faPlus} />
                    New character
                </button>
            )}
        </Card>
    );
}
