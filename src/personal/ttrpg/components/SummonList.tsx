import { faArrowRightFromBracket, faBandage, faArrowRightToBracket, faBullseye, faPen, faPlus, faRotateRight, faTrashCan } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';

import type { Condition, GameSystem, Token } from '../types';

import { conditionKind } from '../content/conditions';
import { api } from '../convex/_generated/api';
import type { Id } from '../convex/_generated/dataModel';
import { confirmAction } from '../services/confirm';
import { explain, fail } from '../services/notify';

import { AuraPicker } from './AuraPicker';
import { PieceForm } from './CharacterList';
import { ConditionPicker } from './ConditionPicker';
import { Fold } from './Fold';
import { Swap } from './Swap';
import { TokenFace } from './TokenPicture';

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
 * A player's summons and companions, under their character in the Me tab: call one onto the map beside them or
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
    const [adding, setAdding] = useState(false);
    // The summon being changed, as the player levels up.
    const [editing, setEditing] = useState<string | null>(null);
    // The companion whose conditions or aura are open under its card.
    const [opened, setOpened] = useState<{ id: string; part: 'conditions' | 'aura' } | null>(null);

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

    if (!summons)
        return null;

    return (
        <>
            <h3 className="ttrpg-subhead">Companions</h3>
            <div className="ttrpg-summon-list">
                <ul className="ttrpg-summons">
                    {summons.map((summon) => (
                        <li key={summon.id} className="ttrpg-summon ttrpg-glides">
                            <Swap
                                open={editing === summon.id}
                                instead={(
                                    <>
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
                                                onClick={() => setEditing(summon.id)}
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
                                        <Fold open={isOpen(summon.id, 'conditions') && stateOf(summon) !== 'fallen'}>
                                            <ConditionPicker system={system} conditions={summon.conditions ?? []} onChange={(conditions) => changeConditions(summon.id, conditions)} />
                                        </Fold>
                                        <Fold open={isOpen(summon.id, 'aura') && stateOf(summon) !== 'fallen'}>
                                            <AuraPicker aura={summon.aura} onChange={(feet) => saveAura({ tokenId: summon.id as Id<'tokens'>, feet })} />
                                        </Fold>
                                    </>
                                )}
                            >
                                <PieceForm
                                    title={`Change ${summon.name}`}
                                    start={summon}
                                    character={false}
                                    ring={color}
                                    onSave={({ name, size, maxHp, ac, cutOut }) =>
                                        editSummon({ tokenId: summon.id as Id<'tokens'>, name, size, maxHp, ac, cutOut }).then(() => ({ session: sessionId, token: summon.id }))}
                                    onDone={() => setEditing(null)}
                                />
                            </Swap>
                        </li>
                    ))}
                </ul>
                <Swap
                    open={adding}
                    instead={
                        summons.length < 4 && (
                            <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={() => setAdding(true)}>
                                <FontAwesomeIcon icon={faPlus} />
                                New companion
                            </button>
                        )
                    }
                >
                    <div className="ttrpg-summon">
                        <PieceForm
                            title="New companion"
                            start={{}}
                            character={false}
                            ring={color}
                            onSave={({ name, size, maxHp, ac }) => add({ sessionId, name, size, maxHp, ac }).then((token) => ({ session: sessionId, token }))}
                            onDone={() => setAdding(false)}
                        />
                    </div>
                </Swap>
            </div>
        </>
    );
}
