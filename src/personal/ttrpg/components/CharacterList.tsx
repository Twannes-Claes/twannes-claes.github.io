import { faArrowRightToBracket, faBolt, faCheck, faEye, faHeart, faPalette, faPen, faPlus, faShieldHalved, faSignature, faTrashCan, faUpRightAndDownLeftFromCenter, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useAuthToken } from '@convex-dev/auth/react';
import { useMutation, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useActionState, useRef, useState, type FormEvent } from 'react';

import type { CreatureSize, CutOut } from '../types';

import { maxCharacters, maxSummons } from '../content/limits';
import { api } from '../convex/_generated/api';
import { ringColours } from '../map/colours';
import { uploadAvatar } from '../services/backend';
import { confirmAction } from '../services/confirm';
import { fail, notify } from '../services/notify';

import { Card } from './Card';
import { Loading, Spinner } from './Feedback';
import { Fold } from './Fold';
import { NumberField } from './NumberField';
import { RingPicker } from './RingPicker';
import { SettingRow } from './SettingGroup';
import { SizePicker } from './SizePicker';
import { StatBox } from './StatBox';
import { Swap } from './Swap';
import { PicturePicker, StickOutRow, TokenFace } from './TokenPicture';
import { typesAtOnce } from './useKeys';
import { usePicture, type TokenPicture } from './usePicture';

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
    cutOut?: CutOut;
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
    /** Only when changed without a new picture, which takes its own along. */
    cutOut?: CutOut;
}

/** Where a picture goes, see uploadAvatar in backend.ts. */
type PictureOwner = Parameters<typeof uploadAvatar>[0];

/** A companion made with a new character, saved once the character exists. */
interface CompanionDraft
{
    name: string;
    size: CreatureSize;
    maxHp: number;
    ac: number;
}

/** One added to the list, with its picture to upload and to show there. */
interface AddedCompanion
{
    fields: CompanionDraft;
    ready: ReturnType<TokenPicture['ready']>;
    avatar?: string;
    cutOut?: CutOut;
}

const emptyDraft = { name: '', size: 'medium' as CreatureSize, maxHp: '', ac: '' };

interface PieceFormProps
{
    /** Missing where the page says it already, as on joining. */
    title?: string;
    start: Piece;
    character: boolean;
    /** The ring a summon shows, its character's. */
    ring?: string;
    /**
     * Saves the fields and gives where the picture goes. A new character's companions are saved with
     * saveCompanions, which hears how to save one and uploads its picture.
     */
    onSave: (fields: Fields, saveCompanions: (save: (companion: CompanionDraft) => Promise<PictureOwner>) => Promise<void>) => Promise<PictureOwner>;
    onDone: () => void;
    /** Joining a table as an anonymous player, which saves nothing and has no way back. */
    joining?: boolean;
    /** A character at the table, whose numbers are under Your numbers already. */
    numberless?: boolean;
}

/** The steps of a new character, so someone new sees a few fields at a time. */
const steps = ['Look', 'Numbers', 'Companions'];

/**
 * A character's or a companion's picture, name, ring, size and numbers, new or changed, on the
 * account page, the join form and the Me tab. A new character is made in steps, each a fold of the one form,
 * so every field is sent together at the end, its companions saved once it exists.
 */
export function PieceForm({ title, start, character, ring, onSave, onDone, joining, numberless }: PieceFormProps)
{
    const authToken = useAuthToken();
    const picture = usePicture(start);
    const [size, setSize] = useState<CreatureSize>(start.size ?? 'medium');
    const [color, setColor] = useState(start.color ?? ringColours[0]);
    // Kept as typed, so the picture ring of the next step shows its first letter.
    const [name, setName] = useState(start.name ?? '');
    const stepped = character && !start.name;
    const [step, setStep] = useState(0);
    const panes = useRef<HTMLDivElement>(null);
    const last = !stepped || step === steps.length - 1;
    const [companions, setCompanions] = useState<AddedCompanion[]>([]);
    const [draft, setDraft] = useState(emptyDraft);
    const draftPicture = usePicture();
    // The companion's fields stay folded behind a button until one is wanted.
    const [drafting, setDrafting] = useState(false);
    const drafted = draft.name.trim() !== '' && draft.maxHp !== '' && draft.ac !== '';
    const asCompanion = (): AddedCompanion => ({
        fields: { name: draft.name.trim(), size: draft.size, maxHp: Number(draft.maxHp), ac: Number(draft.ac) },
        ready: draftPicture.ready(),
    });

    const stopDrafting = () =>
    {
        setDraft(emptyDraft);
        draftPicture.clear();
        setDrafting(false);
    };

    const addCompanion = () =>
    {
        if (!drafted)
            return notify('Give the companion a name, Max HP and AC.');

        const { picked, cutOut } = draftPicture;

        // An address of its own, as the draft's goes with it. The few there are go with the page.
        setCompanions([...companions, { ...asCompanion(), avatar: picked ? URL.createObjectURL(picked.blob) : undefined, cutOut: cutOut ?? undefined }]);
        stopDrafting();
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

    // The picture goes up once the character or summon exists.
    const [, save, saving] = useActionState((_: void, form: FormData) =>
    {
        const initiative = String(form.get('initiative') ?? '').trim();
        const fields = {
            name: String(form.get('name')),
            color,
            size,
            maxHp: Number(form.get('maxHp')),
            ac: Number(form.get('ac')),
            perception: Number(form.get('perception') ?? 10),
            ...(initiative === '' ? {} : { initiative: Number(initiative) }),
            ...(picture.changed && { cutOut: picture.changed }),
        };

        // One filled in but not added yet goes along too, as Join was meant for it as well.
        const added = drafting && drafted ? [...companions, asCompanion()] : companions;

        const saveCompanions = async (saveOne: (companion: CompanionDraft) => Promise<PictureOwner>) =>
        {
            // One at a time, so they keep their order. A picture that fails leaves its initial.
            for (const { fields: companion, ready } of added)
            {
                const to = await saveOne(companion);
                const made = await ready;

                if (made && !(await uploadAvatar(to, made, authToken).catch(() => false)))
                    notify(`${companion.name}'s picture did not upload. Pick it again.`);

            }
        };

        return picture.ready().then(
            (made) =>
                onSave(fields, saveCompanions)
                    .then(async (to) =>
                    {
                        if (made && !(await uploadAvatar(to, made, authToken)))
                            return notify('That picture was refused. Pick another one.');

                        onDone();
                    })
                    .catch(fail('That did not save. Check the connection and try again.')),
        );
    }, undefined);

    const portrait = (
        <div className="ttrpg-piece-form__portrait">
            <PicturePicker name={name} color={character ? color : (ring ?? ringColours[0])} picture={picture} />
        </div>
    );
    const look = (
        <div className="ttrpg-group__card">
            <SettingRow label="Name" icon={faSignature} field>
                <input name="name" maxLength={30} autoComplete="off" required autoFocus={typesAtOnce && !numberless} defaultValue={start.name} onChange={(event) => setName(event.target.value)} />
            </SettingRow>
            {character && (
                <SettingRow label="Ring colour" icon={faPalette} stacked>
                    <RingPicker value={color} onChange={setColor} />
                </SettingRow>
            )}
            <SettingRow label="Size" icon={faUpRightAndDownLeftFromCenter}>
                <SizePicker size={size} onChange={setSize} />
            </SettingRow>
            <StickOutRow picture={picture} />
        </div>
    );
    const numbers = (
        <div className="ttrpg-stat-boxes">
            <StatBox icon={faHeart} label="Max HP">
                <NumberField name="maxHp" min={1} max={9999} required placeholder="0" defaultValue={start.maxHp} />
            </StatBox>
            <StatBox icon={faShieldHalved} label="AC" title="Armour class">
                <NumberField name="ac" min={0} max={50} required placeholder="0" defaultValue={start.ac} />
            </StatBox>
            {character && (
                <StatBox icon={faEye} label="Perception" title="Passive Perception">
                    <NumberField name="perception" min={0} max={50} required placeholder="10" defaultValue={start.perception} />
                </StatBox>
            )}
            {character && (
                <StatBox icon={faBolt} label="Initiative" title="Added to initiative rolls">
                    <NumberField name="initiative" min={-20} max={30} placeholder="+0" defaultValue={start.initiative} />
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
                    {companions.map(({ fields: companion, avatar, cutOut }, index) => (
                        <li key={index} className="ttrpg-glides">
                            <TokenFace name={companion.name} color={color} avatar={avatar} cutOut={cutOut} small />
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
            <Swap
                open={drafting}
                instead={
                    companions.length < maxSummons && (
                        <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={() => setDrafting(true)}>
                            <FontAwesomeIcon icon={faPlus} />
                            {companions.length > 0 ? 'Add another' : 'Add companion'}
                        </button>
                    )
                }
            >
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
                    <div className="ttrpg-piece-form__portrait">
                        <PicturePicker name={draft.name} color={color} picture={draftPicture} />
                    </div>
                    <div className="ttrpg-group__card">
                        <SettingRow label="Name" icon={faSignature} field>
                            <input maxLength={30} autoComplete="off" autoFocus={typesAtOnce} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} />
                        </SettingRow>
                        <SettingRow label="Size" icon={faUpRightAndDownLeftFromCenter}>
                            <SizePicker size={draft.size} onChange={(size) => setDraft({ ...draft, size })} />
                        </SettingRow>
                        <StickOutRow picture={draftPicture} />
                    </div>
                    <div className="ttrpg-stat-boxes">
                        <StatBox icon={faHeart} label="Max HP">
                            <NumberField min={1} max={9999} placeholder="0" value={draft.maxHp} onChange={(event) => setDraft({ ...draft, maxHp: event.target.value })} />
                        </StatBox>
                        <StatBox icon={faShieldHalved} label="AC" title="Armour class">
                            <NumberField min={0} max={50} placeholder="0" value={draft.ac} onChange={(event) => setDraft({ ...draft, ac: event.target.value })} />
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
            </Swap>
        </div>
    );

    return (
        <form action={save} onSubmit={next} noValidate={!last} className="ttrpg-piece-form">
            {title && <h3 className="ttrpg-subhead">{title}</h3>}
            {stepped ? (
                <>
                    <ol className="ttrpg-steps" aria-label="Steps">
                        {steps.map((label, index) => (
                            <li key={label} aria-current={step === index ? 'step' : undefined} className={index < step ? 'ttrpg-steps__done' : undefined}>
                                {label}
                            </li>
                        ))}
                    </ol>
                    <div ref={panes} className="ttrpg-swap">
                        <Fold open={step === 0}>
                            <div className="ttrpg-piece-form__step">
                                {portrait}
                                {look}
                            </div>
                        </Fold>
                        <Fold open={step === 1}>{numbers}</Fold>
                        <Fold open={step === 2}>{companionsStep}</Fold>
                    </div>
                </>
            ) : (
                <>
                    {portrait}
                    {look}
                    {!numberless && numbers}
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
            <Fold open={characters.length === 0 && editing !== 'new'}>
                <p className="ttrpg-dashboard__note">{onJoin ? 'Make a character to join with.' : 'Make one here, or join a table.'}</p>
            </Fold>
            <ul className="ttrpg-summons">
                {characters.map((character) => (
                    <li key={character.id} className="ttrpg-summon ttrpg-glides">
                        <Swap
                            open={editing === character.id}
                            instead={(
                                <>
                                    <div className="ttrpg-summon__head">
                                        <TokenFace {...character} />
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
                        >
                            <PieceForm
                                title={`Change ${character.name}`}
                                start={character}
                                character
                                onSave={(fields) => saveCharacter({ characterId: character.id, ...fields }).then((id) => ({ character: id }))}
                                onDone={done}
                            />
                        </Swap>
                        <div className="ttrpg-kept-summons">
                            <h3 className="ttrpg-subhead">Companions</h3>
                            <ul className="ttrpg-rows">
                                {character.companions.map((companion) => (
                                    <li key={companion.id} className="ttrpg-glides">
                                        <Swap
                                            open={editing === companion.id}
                                            instead={(
                                                <div className="ttrpg-row">
                                                    <span className="ttrpg-row__main ttrpg-row__main--swatch">
                                                        <TokenFace {...companion} color={character.color} small />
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
                                                </div>
                                            )}
                                        >
                                            <PieceForm
                                                title={`Change ${companion.name}`}
                                                start={companion}
                                                character={false}
                                                ring={character.color}
                                                onSave={({ name, size, maxHp, ac, cutOut }) =>
                                                    saveCompanion({ characterId: character.id, companionId: companion.id, name, size, maxHp, ac, cutOut }).then((id) => ({ companion: id }))
                                                }
                                                onDone={done}
                                            />
                                        </Swap>
                                    </li>
                                ))}
                            </ul>
                            <Swap
                                open={editing === `summon${character.id}`}
                                instead={
                                    character.companions.length < maxSummons && (
                                        <button type="button" className="ttrpg-segment ttrpg-add" onClick={() => setEditing(`summon${character.id}`)}>
                                            <FontAwesomeIcon icon={faPlus} />
                                            New companion
                                        </button>
                                    )
                                }
                            >
                                <PieceForm
                                    title={`New companion for ${character.name}`}
                                    start={{}}
                                    character={false}
                                    ring={character.color}
                                    onSave={({ name, size, maxHp, ac }) => saveCompanion({ characterId: character.id, name, size, maxHp, ac }).then((id) => ({ companion: id }))}
                                    onDone={done}
                                />
                            </Swap>
                        </div>
                    </li>
                ))}
            </ul>
            <Swap
                open={editing === 'new'}
                instead={
                    characters.length < maxCharacters && (
                        <button type="button" className="ttrpg-segment ttrpg-add" onClick={() => setEditing('new')}>
                            <FontAwesomeIcon icon={faPlus} />
                            New character
                        </button>
                    )
                }
            >
                <div className="ttrpg-summon">
                    <PieceForm
                        title="New character"
                        start={{}}
                        character
                        onSave={(fields, saveCompanions) =>
                            saveCharacter(fields).then(async (id) =>
                            {
                                await saveCompanions((companion) => saveCompanion({ characterId: id, ...companion }).then((companionId) => ({ companion: companionId })));

                                return { character: id };
                            })}
                        onDone={done}
                    />
                </div>
            </Swap>
        </Card>
    );
}
