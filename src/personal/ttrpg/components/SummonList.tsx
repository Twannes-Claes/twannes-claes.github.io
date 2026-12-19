import { faArrowRightFromBracket, faBandage, faArrowRightToBracket, faBullseye, faHeart, faPen, faPlus, faRotateRight, faShieldHalved, faTrashCan } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useAuthToken } from '@convex-dev/auth/react';
import { useMutation, useQuery } from 'convex/react';
import { useActionState, useState } from 'react';

import type { Condition, CreatureSize, GameSystem, Token } from '../types';

import { conditionKind } from '../content/conditions';
import { api } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import { confirmAction } from '../services/confirm';
import { uploadAvatar } from '../services/backend';
import { explain, fail } from '../services/notify';

import { AuraPicker } from './AuraPicker';
import { ConditionPicker } from './ConditionPicker';
import { Fold } from './Fold';
import { SettingGroup } from './SettingGroup';
import { SizePicker } from './SizePicker';
import { StatBox } from './StatBox';
import { PicturePicker, StickOutRow, TokenFace } from './TokenPicture';
import { usePicture } from './usePicture';

/** On the map, waiting off it, or fallen at 0 HP, which also waits off it. */
function stateOf(summon: Token): 'on' | 'off' | 'fallen'
{
    if (summon.hp === 0)
        return 'fallen';

    return summon.tray ? 'off' : 'on';
}

const stateNames = { on: 'On map', off: 'Off', fallen: 'Fallen' };

interface SummonListProps
{
    sessionId: Id<'sessions'>;
    system: GameSystem;
    /** The player's ring, which a companion shares. */
    color: string;
}

/**
 * A player's summons and companions, in the phone's settings: call one onto the map beside them or
 * send it off, summon it again at full HP, change it as they level up, make a new one, or delete
 * one, see convex/summons.ts.
 */
export function SummonList({ sessionId, system, color }: SummonListProps)
{
    const summons = useQuery(api.summons.mine, { sessionId });
    const add = useMutation(api.summons.add);
    const setOn = useMutation(api.summons.setOn);
    const removeSummon = useMutation(api.summons.remove);
    const resummon = useMutation(api.summons.resummon);
    const editSummon = useMutation(api.summons.edit);
    const saveConditions = useMutation(api.play.setConditions);
    const saveAura = useMutation(api.play.setAura);
    const authToken = useAuthToken();
    const [adding, setAdding] = useState(false);
    // The summon whose name and numbers are being changed, as the player levels up.
    const [editing, setEditing] = useState<string | null>(null);
    // The companion whose conditions or aura are open under its card.
    const [opened, setOpened] = useState<{ id: string; part: 'conditions' | 'aura' } | null>(null);
    const [size, setSize] = useState<CreatureSize>('medium');
    const picture = usePicture();

    const isOpen = (id: string, part: 'conditions' | 'aura') => opened?.id === id && opened.part === part;
    const toggle = (id: string, part: 'conditions' | 'aura') => setOpened(isOpen(id, part) ? null : { id, part });

    const changeConditions = (id: string, conditions: Condition[]) =>
        saveConditions({ tokenId: id as Id<'tokens'>, conditions }).then(
            () => undefined,
            (reason: unknown) =>
            {
                throw new Error(explain(reason, 'That did not save. Check the connection and try again.'));
            },
        );

    // Asked first, as it heals it whole and moves it beside the player, wherever it was.
    const again = (id: string, name: string) =>
    {
        void confirmAction(`Summon ${name} again? It comes back beside you at full HP.`, 'Summon').then((yes) =>
            yes ? resummon({ tokenId: id as Id<'tokens'> }).catch(fail()) : undefined,
        );
    };

    const remove = (id: string, name: string) =>
    {
        void confirmAction(`Delete ${name}?`, 'Delete').then((yes) =>
            yes ? removeSummon({ tokenId: id as Id<'tokens'> }).catch(fail()) : undefined,
        );
    };

    // The picture goes up once the summon exists, like a player's on joining.
    const [, create, creating] = useActionState((_: void, form: FormData) =>
    {
        return picture.blob().then(
            (blob) =>
                add({ sessionId, name: String(form.get('name')), size, maxHp: Number(form.get('maxHp')), ac: Number(form.get('ac')) })
                    .then(async (tokenId) =>
                    {
                        if (blob)
                            await uploadAvatar({ session: sessionId, token: tokenId }, blob, authToken);

                        picture.clear();
                        setAdding(false);
                        setSize('medium');
                    })
                    .catch(fail('That did not go through. Check the connection and try again.')),
        );
    }, undefined);

    const [, save, saving] = useActionState(
        (_: void, form: FormData) =>
            editSummon({ tokenId: editing as Id<'tokens'>, name: String(form.get('name')), size, maxHp: Number(form.get('maxHp')), ac: Number(form.get('ac')) })
                .then(() =>
                {
                    setEditing(null);
                    setSize('medium');
                })
                .catch(fail('That did not save. Check the connection and try again.')),
        undefined,
    );

    if (!summons)
        return null;

    return (
        <SettingGroup title="Companions" folds="open">
            <div className="ttrpg-summon-list">
                {summons.length > 0 && (
                    <ul className="ttrpg-summons">
                        {summons.map((summon) =>
                            editing === summon.id ? (
                                <li key={summon.id}>
                                    <form action={save} className="ttrpg-check-form">
                                        <label className="ttrpg-field">
                                            Name
                                            <input name="name" maxLength={30} autoComplete="off" required autoFocus defaultValue={summon.name} />
                                        </label>
                                        <div className="ttrpg-field">
                                            Size
                                            <SizePicker size={size} onChange={setSize} />
                                        </div>
                                        <div className="ttrpg-stat-boxes ttrpg-stat-boxes--small">
                                            <StatBox icon={faHeart} label="Max HP">
                                                <input name="maxHp" type="number" inputMode="numeric" min={1} max={9999} required placeholder="0" defaultValue={summon.maxHp} />
                                            </StatBox>
                                            <StatBox icon={faShieldHalved} label="AC" title="Armour class">
                                                <input name="ac" type="number" inputMode="numeric" min={0} max={50} required placeholder="0" defaultValue={summon.ac} />
                                            </StatBox>
                                        </div>
                                        <div className="ttrpg-popover__foot">
                                            <button
                                                type="button"
                                                className="ttrpg-segment ttrpg-segment--block"
                                                onClick={() =>
                                                {
                                                    setEditing(null);
                                                    setSize('medium');
                                                }}
                                            >
                                                Cancel
                                            </button>
                                            <button type="submit" className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm" disabled={saving}>
                                                {saving ? 'Saving' : 'Save'}
                                            </button>
                                        </div>
                                    </form>
                                </li>
                            ) : (
                                <li key={summon.id} className="ttrpg-summon">
                                    <div className="ttrpg-summon__head">
                                        <TokenFace {...summon} />
                                        <span className="ttrpg-row__text">
                                            <span className="ttrpg-summon__name">
                                                <span className="ttrpg-row__name">{summon.name}</span>
                                                <span className={`ttrpg-summon__state ttrpg-summon__state--${stateOf(summon)}`}>{stateNames[stateOf(summon)]}</span>
                                            </span>
                                            <span className="ttrpg-row__detail">
                                                HP {summon.hp}/{summon.maxHp} · AC {summon.ac}
                                                {(summon.conditions ?? []).map((condition) => ` · ${conditionKind(condition.id)?.name ?? condition.id}${condition.value ? ` ${condition.value}` : ''}`).join('')}
                                            </span>
                                        </span>
                                        <button
                                            type="button"
                                            className="ttrpg-icon-button ttrpg-icon-button--small"
                                            aria-label={`Change ${summon.name}`}
                                            title="Change"
                                            onClick={() =>
                                            {
                                                setSize(summon.size);
                                                setEditing(summon.id);
                                            }}
                                        >
                                            <FontAwesomeIcon icon={faPen} />
                                        </button>
                                        <button type="button" className="ttrpg-icon-button ttrpg-icon-button--small" aria-label={`Delete ${summon.name}`} title="Delete" onClick={() => remove(summon.id, summon.name)}>
                                            <FontAwesomeIcon icon={faTrashCan} />
                                        </button>
                                    </div>
                                    {stateOf(summon) === 'fallen' ? (
                                        <button type="button" className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm" onClick={() => again(summon.id, summon.name)}>
                                            <FontAwesomeIcon icon={faRotateRight} />
                                            Summon again
                                        </button>
                                    ) : (
                                        <div className="ttrpg-summon__actions">
                                            <button
                                                type="button"
                                                className="ttrpg-segment"
                                                onClick={() => void setOn({ tokenId: summon.id as Id<'tokens'>, on: summon.tray === true }).catch(fail())}
                                            >
                                                <FontAwesomeIcon icon={summon.tray ? faArrowRightToBracket : faArrowRightFromBracket} />
                                                {summon.tray ? 'Call' : 'Send off'}
                                            </button>
                                            <button type="button" className="ttrpg-segment" title="Summon again" onClick={() => again(summon.id, summon.name)}>
                                                <FontAwesomeIcon icon={faRotateRight} />
                                                Summon
                                            </button>
                                            <button
                                                type="button"
                                                className="ttrpg-segment"
                                                aria-expanded={isOpen(summon.id, 'conditions')}
                                                onClick={() => toggle(summon.id, 'conditions')}
                                            >
                                                <FontAwesomeIcon icon={faBandage} />
                                                Conditions
                                            </button>
                                            <button type="button" className="ttrpg-segment" aria-expanded={isOpen(summon.id, 'aura')} onClick={() => toggle(summon.id, 'aura')}>
                                                <FontAwesomeIcon icon={faBullseye} />
                                                Aura
                                            </button>
                                        </div>
                                    )}
                                    {isOpen(summon.id, 'conditions') && stateOf(summon) !== 'fallen' && (
                                        <ConditionPicker system={system} conditions={summon.conditions ?? []} onChange={(conditions) => changeConditions(summon.id, conditions)} />
                                    )}
                                    <Fold open={isOpen(summon.id, 'aura') && stateOf(summon) !== 'fallen'}>
                                        <AuraPicker aura={summon.aura} onChange={(feet) => saveAura({ tokenId: summon.id as Id<'tokens'>, feet })} />
                                    </Fold>
                                </li>
                            ),
                        )}
                    </ul>
                )}
                {adding ? (
                    <form action={create} className="ttrpg-check-form">
                        <label className="ttrpg-field">
                            Name
                            <input name="name" maxLength={30} autoComplete="off" required autoFocus />
                        </label>
                        <div className="ttrpg-field">
                            Size
                            <SizePicker size={size} onChange={setSize} />
                        </div>
                        <div className="ttrpg-stat-boxes ttrpg-stat-boxes--small">
                            <StatBox icon={faHeart} label="Max HP">
                                <input name="maxHp" type="number" inputMode="numeric" min={1} max={9999} required placeholder="0" />
                            </StatBox>
                            <StatBox icon={faShieldHalved} label="AC" title="Armour class">
                                <input name="ac" type="number" inputMode="numeric" min={0} max={50} required placeholder="0" />
                            </StatBox>
                        </div>
                        <div className="ttrpg-piece-form__portrait">
                            <PicturePicker name="" color={color} picture={picture} />
                        </div>
                        <StickOutRow picture={picture} />
                        <div className="ttrpg-popover__foot">
                            <button
                                type="button"
                                className="ttrpg-segment ttrpg-segment--block"
                                onClick={() =>
                                {
                                    picture.clear();
                                    setAdding(false);
                                }}
                            >
                                Cancel
                            </button>
                            <button type="submit" className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm" disabled={creating}>
                                {creating ? 'Adding' : 'Add beside you'}
                            </button>
                        </div>
                    </form>
                ) : (
                    summons.length < 4 && (
                        <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={() => setAdding(true)}>
                            <FontAwesomeIcon icon={faPlus} />
                            New companion
                        </button>
                    )
                )}
            </div>
        </SettingGroup>
    );
}
