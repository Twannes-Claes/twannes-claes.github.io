import { faBurst, faCrosshairs, faHeart } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState, type FormEvent } from 'react';

import type { HitKind, Token } from '../types';

import { Spinner } from './Feedback';
import { useKeydown } from './useKeys';

interface AttackButtonProps
{
    onClick: () => void;
    disabled?: boolean;
}

/**
 * Starts picking targets for an attack or a heal. The controls it sits in make way for HitSheet
 * while picking, so it never needs to stop it.
 */
export function AttackButton({ onClick, disabled = false }: AttackButtonProps)
{
    return (
        <button
            type="button"
            className="ttrpg-segment"
            title="Pick tokens, then deal damage or heal them"
            disabled={disabled}
            onClick={onClick}
        >
            <FontAwesomeIcon icon={faBurst} />
            Attack
        </button>
    );
}

/** The attacker that is the GM, not a token, so the hit log names the GM. */
export const gmAttacker = 'gm';

interface HitSheetProps
{
    /** The tokens picked so far, in the order they were picked. */
    targets: Token[];
    /** Whether a token may take damage, see mayHurt in map/health.ts. The GM hurts anyone. */
    hurts?: (token: Token) => boolean;
    /** The tokens the GM can attack as, see hit in convex/play.ts. Players attack as their own token. */
    attackers?: Token[];
    /** The token that attacks, gmAttacker for the GM, or null until the GM picks one. */
    attacker?: string | null;
    onAttacker?: (id: string) => void;
    /** Whether the next token tapped on the map becomes the attacker, turned on by onChoose. */
    choosing?: boolean;
    onChoose?: () => void;
    /** Fails with the message to show. */
    onApply: (kind: HitKind, amount: number) => Promise<void>;
    onCancel: () => void;
}

/**
 * While picking targets, at the bottom where a thumb reaches like the move sheet: who is picked,
 * how much, and Damage or Heal for all of them at once. Enter deals damage, or heals once no
 * target may take damage, and Esc stops picking. With attackers, the GM hits as one of them.
 */
export function HitSheet({ targets, hurts = () => true, attackers = [], attacker = null, onAttacker, choosing = false, onChoose, onApply, onCancel }: HitSheetProps)
{
    const [amount, setAmount] = useState('0');
    const [failure, setFailure] = useState('');
    const [busy, setBusy] = useState(false);
    const value = Number(amount);
    const unarmed = attackers.length > 0 && !attacker;
    const striker = attackers.find((token) => token.id === attacker);
    const ready = !unarmed && targets.length > 0 && amount !== '' && Number.isInteger(value) && value >= 1 && !busy;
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
        setFailure('');
        onApply(kind, value)
            .catch((reason: Error) => setFailure(reason.message))
            .finally(() => setBusy(false));
    };

    const submit = (event: FormEvent) =>
    {
        event.preventDefault();
        apply(damage ? 'attack' : 'heal');
    };

    return (
        <form className="ttrpg-panel ttrpg-sheet ttrpg-hit" aria-label="Attack or heal" onSubmit={submit}>
            {attackers.length > 0 && (
                <div className="ttrpg-hit__attacker">
                    <label className="ttrpg-field">
                        Attacker
                        <span className="ttrpg-hit__pick">
                            {striker && <span className="ttrpg-swatch" style={{ background: striker.color }} />}
                            <select value={attacker ?? ''} onChange={(event) => onAttacker?.(event.target.value)}>
                                {!attacker && (
                                    <option value="" disabled hidden>
                                        Pick who attacks
                                    </option>
                                )}
                                <option value={gmAttacker}>GM</option>
                                {[...attackers.filter((token) => token.kind === 'player'), ...attackers.filter((token) => token.kind === 'npc')].map((token) => (
                                    <option key={token.id} value={token.id}>
                                        <span className="ttrpg-swatch" style={{ background: token.color }} />
                                        {token.name}
                                    </option>
                                ))}
                            </select>
                        </span>
                    </label>
                    <button
                        type="button"
                        className="ttrpg-segment"
                        title="Tap a token on the map to attack as it"
                        aria-pressed={choosing}
                        onClick={onChoose}
                    >
                        <FontAwesomeIcon icon={faCrosshairs} />
                    </button>
                </div>
            )}
            {choosing ? (
                <p className="ttrpg-hit__hint">Tap who attacks.</p>
            ) : targets.length === 0 ? (
                <p className="ttrpg-hit__hint">Tap the tokens to hit or heal.</p>
            ) : (
                <ul className="ttrpg-hit__targets" aria-label="Targets">
                    {targets.map((token) => (
                        <li key={token.id}>
                            <span className="ttrpg-swatch" style={{ background: token.color }} />
                            {token.name}
                        </li>
                    ))}
                </ul>
            )}
            {unarmed && !choosing && targets.length > 0 && <p className="ttrpg-hit__hint">Pick who attacks, in the list or with the crosshairs.</p>}
            {!damage && <p className="ttrpg-hit__hint">Out of initiative you heal, or hurt only yourself and your summons.</p>}
            <label className="ttrpg-field">
                Amount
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
            </label>
            {failure && (
                <p className="ttrpg-error" role="alert">
                    {failure}
                </p>
            )}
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
