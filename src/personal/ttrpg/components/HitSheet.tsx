import { faBurst, faCrosshairs, faHeart, faHeartPulse, faWandMagicSparkles } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState, type FormEvent } from 'react';

import type { HitKind, SpellElement, Token } from '../types';

import { Dropdown } from './Dropdown';
import { Spinner } from './Feedback';
import { Fold } from './Fold';
import { SettingRow } from './SettingGroup';
import { useKeydown } from './useKeys';
import { elements } from '../content/elements';
import { fail } from '../services/notify';

interface HitButtonProps
{
    onClick: () => void;
    disabled?: boolean;
}

/**
 * Starts picking targets to damage or heal. The controls it sits in make way for HitSheet
 * while picking, so it never needs to stop it.
 */
export function HitButton({ onClick, disabled = false }: HitButtonProps)
{
    return (
        <button
            type="button"
            className="ttrpg-segment"
            disabled={disabled}
            onClick={onClick}
        >
            <FontAwesomeIcon icon={faHeartPulse} />
            Hit / Heal
        </button>
    );
}

/** The GM as the one a hit or heal comes from, not a token, so the hit log names the GM. */
export const gmAttacker = 'gm';

interface HitSheetProps
{
    /** The tokens picked so far, in the order they were picked. */
    targets: Token[];
    /** Whether a token may take damage, see mayHurt in map/health.ts. The GM hurts anyone. */
    hurts?: (token: Token) => boolean;
    /** The tokens the GM can hit as, see hit in convex/play.ts. Players hit as their own token. */
    attackers?: Token[];
    /** The token it comes from, gmAttacker for the GM, the default. */
    attacker?: string;
    onAttacker?: (id: string) => void;
    /** Whether the next token tapped on the map becomes the attacker, turned on by onChoose. */
    choosing?: boolean;
    onChoose?: () => void;
    /** Whether the targets come from an area, which an element can then play in. */
    area?: boolean;
    /** Hears who takes half the damage and the element to play too. Fails with the message to show. */
    onApply: (kind: HitKind, amount: number, halved: string[], element?: SpellElement) => Promise<void>;
    onCancel: () => void;
}

/**
 * While picking targets, at the bottom where a thumb reaches like the move sheet: who is picked,
 * how much, and Damage or Heal for all of them at once. Each has a ½ for who saved.
 * Enter deals damage, or heals once no target may take damage, and Esc stops picking. With
 * attackers, the GM hits as one of them or as the GM.
 */
export function HitSheet({ targets, hurts = () => true, attackers = [], attacker = gmAttacker, onAttacker, choosing = false, onChoose, area = false, onApply, onCancel }: HitSheetProps)
{
    const [amount, setAmount] = useState('0');
    const [busy, setBusy] = useState(false);
    const [halved, setHalved] = useState<string[]>([]);
    const [element, setElement] = useState<SpellElement>();
    const value = Number(amount);
    const ready = targets.length > 0 && amount !== '' && Number.isInteger(value) && value >= 1 && !busy;
    const damage = targets.length === 0 || targets.some(hurts);

    useKeydown((event) =>
    {
        if (event.key === 'Escape')
            onCancel();

    });

    const apply = (kind: HitKind) =>
    {
        if (!ready)
            return;

        setBusy(true);
        onApply(kind, value, halved, kind === 'attack' ? element : undefined)
            .catch(fail())
            .finally(() => setBusy(false));
    };

    const submit = (event: FormEvent) =>
    {
        event.preventDefault();
        apply(damage ? 'attack' : 'heal');
    };

    return (
        <form className="ttrpg-panel ttrpg-sheet ttrpg-hit" aria-label="Damage or heal" onSubmit={submit}>
            {attackers.length > 0 && (
                <div className="ttrpg-hit__attacker">
                    <div className="ttrpg-field">
                        From
                        <Dropdown
                            label="From"
                            value={attacker}
                            options={[
                                { value: gmAttacker, label: 'GM' },
                                ...[...attackers.filter((token) => token.kind === 'player'), ...attackers.filter((token) => token.kind === 'npc')].map((token) => ({ value: token.id, label: token.name, color: token.color })),
                            ]}
                            onChange={(next) => onAttacker?.(next)}
                        />
                    </div>
                    <button
                        type="button"
                        className="ttrpg-segment"
                        title="Tap who it comes from"
                        aria-pressed={choosing}
                        onClick={onChoose}
                    >
                        <FontAwesomeIcon icon={faCrosshairs} />
                    </button>
                </div>
            )}
            {choosing && <p className="ttrpg-hit__hint">Tap who it comes from.</p>}
            {targets.length === 0 ? (
                !choosing && <p className="ttrpg-hit__hint">Tap the tokens to hit or heal.</p>
            ) : (
                <ul className="ttrpg-hit__targets" aria-label="Targets">
                    {targets.map((token) => (
                        <li key={token.id}>
                            <span className="ttrpg-swatch" style={{ background: token.color }} />
                            {token.name}
                            {hurts(token) && (
                                <button
                                    type="button"
                                    className="ttrpg-segment ttrpg-hit__half"
                                    title="Takes half damage"
                                    aria-label={`Saved ½, ${token.name}`}
                                    aria-pressed={halved.includes(token.id)}
                                    onClick={() => setHalved((ids) => (ids.includes(token.id) ? ids.filter((id) => id !== token.id) : [...ids, token.id]))}
                                >
                                    ½
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {!damage && <p className="ttrpg-hit__hint">Outside a fight you only heal, or hurt your own.</p>}
            <div className="ttrpg-group__card">
                <SettingRow label="Amount" icon={faHeartPulse} field>
                    <input
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={9999}
                        value={amount}
                        // Selected, so the first digit typed replaces the 0.
                        onFocus={(event) => event.target.select()}
                        onChange={(event) => setAmount(event.target.value)}
                    />
                </SettingRow>
                {area && (
                    <Fold open={damage}>
                        <SettingRow label="Effect" icon={faWandMagicSparkles}>
                            <div className="ttrpg-settings__choices" role="group" aria-label="Effect">
                                {elements.map((option) => (
                                    <button
                                        key={option.element}
                                        type="button"
                                        className="ttrpg-segment"
                                        title={option.name}
                                        aria-label={option.name}
                                        aria-pressed={element === option.element}
                                        onClick={() => setElement(element === option.element ? undefined : option.element)}
                                    >
                                        <FontAwesomeIcon icon={option.icon} />
                                    </button>
                                ))}
                            </div>
                        </SettingRow>
                    </Fold>
                )}
            </div>
            <div className="ttrpg-popover__foot">
                <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={onCancel}>
                    Cancel
                    <kbd>Esc</kbd>
                </button>
                <button
                    type="button"
                    className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm"
                    disabled={!ready}
                    onClick={() => apply('heal')}
                >
                    <FontAwesomeIcon icon={faHeart} />
                    Heal
                </button>
                {damage && (
                    <button type="submit" className="ttrpg-segment ttrpg-segment--block ttrpg-segment--hit" disabled={!ready}>
                        {busy ? <Spinner /> : <FontAwesomeIcon icon={faBurst} />}
                        Damage
                    </button>
                )}
            </div>
        </form>
    );
}
