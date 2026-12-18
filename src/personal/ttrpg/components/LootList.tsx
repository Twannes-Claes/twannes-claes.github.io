import { faCheck, faCoins, faPen, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState, type FormEvent } from 'react';

import type { Loot, LootChange, LootThing } from '../types';

import { maxLootText } from '../content/limits';
import { gp, stashWorth } from '../content/loot';
import { confirmAction } from '../services/confirm';
import { fail } from '../services/notify';

import { Dropdown } from './Dropdown';
import { Loading, Spinner } from './Feedback';
import { SettingRow } from './SettingGroup';

interface LootListProps
{
    /** Null while it loads. */
    loot: Loot | null;
    /** Fails with the message to show. */
    onChange: (change: LootChange) => Promise<void>;
    /** The GM, who changes every line. */
    host?: boolean;
    /** Who the GM gives things to. */
    players?: { id: string; name: string }[];
    /** A player's own token, who takes things and puts them back. */
    own?: string;
}

/** The party's gold and things, in the chat's Loot tab, see ChatPanel.tsx. Who may do what is in content/loot.ts. */
export function LootList({ loot, onChange, host = false, players = [], own }: LootListProps)
{
    const [amount, setAmount] = useState('');
    const [text, setText] = useState('');
    const [value, setValue] = useState('');
    // A player's token, or empty for the party.
    const [to, setTo] = useState('');
    // The line the GM is changing in the form, rather than adding one.
    const [editingId, setEditingId] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const editing = loot?.things.find((thing) => thing.id === editingId);
    const owner = editing?.owner;
    const people = host ? players : own !== undefined ? [{ id: own, name: 'you' }] : [];
    // A character who is away can keep its thing while the GM changes the words.
    const owners = owner && !people.some((person) => person.id === owner.tokenId) ? [...people, { id: owner.tokenId, name: owner.name }] : people;

    if (to && !owners.some((person) => person.id === to))
        setTo('');

    if (!loot)
        return <Loading>Opening the loot</Loading>;

    const change = (next: LootChange, onDone?: () => void) =>
    {
        setBusy(true);
        onChange(next)
            .then(onDone)
            .catch(fail())
            .finally(() => setBusy(false));
    };

    const fill = (thing?: LootThing) =>
    {
        setEditingId(thing?.id ?? null);
        setText(thing?.text ?? '');
        setValue(thing?.value?.toString() ?? '');
        setTo(thing?.owner?.tokenId ?? '');
    };

    // A value without a thing is money for the party.
    const ready = !busy && (text.trim() !== '' || (!editing && !to && Number(value) > 0));

    const send = (event: FormEvent) =>
    {
        event.preventDefault();

        if (!ready)
            return;

        if (!text.trim())
        {
            change({ kind: 'gold', by: Number(value) }, () => fill());

            return;
        }

        const line = { text, value: Number(value) || undefined, to: to || undefined };

        change(editing ? { kind: 'edit', id: editing.id, ...line } : { kind: 'add', ...line }, () => fill());
    };

    const remove = (thing: LootThing) =>
        void confirmAction(`Remove ${thing.text} from the loot?`, 'Remove').then((yes) => yes && change({ kind: 'remove', id: thing.id }));

    const stashed = stashWorth(loot.things);
    const groups = [
        { title: 'Stash', things: loot.things.filter((thing) => !thing.owner) },
        { title: 'Carried', things: loot.things.filter((thing) => thing.owner) },
    ];

    const pay = (sign: 1 | -1) => change({ kind: 'gold', by: sign * Number(amount) }, () => setAmount(''));
    const payable = !busy && Number(amount) > 0;

    return (
        <>
            <div className="ttrpg-popover__scroll ttrpg-chat__log ttrpg-loot">
                <div className="ttrpg-group__card">
                    <SettingRow label="Party gold" icon={faCoins} hint={stashed > 0 ? `${gp(loot.gold)} in coins, ${gp(stashed)} in the stash` : undefined}>
                        <strong className="ttrpg-loot__gold" aria-live="polite">{gp(loot.gold + stashed)}</strong>
                    </SettingRow>
                    <div className="ttrpg-group__row">
                        <input type="number" min={0} step="any" inputMode="decimal" aria-label="Amount in GP" placeholder="Amount" value={amount} onChange={(event) => setAmount(event.target.value)} />
                        <div className="ttrpg-settings__choices">
                            <button type="button" className="ttrpg-segment" disabled={!payable} onClick={() => pay(-1)}>
                                Spend
                            </button>
                            <button type="button" className="ttrpg-segment" disabled={!payable} onClick={() => pay(1)}>
                                Add
                            </button>
                        </div>
                    </div>
                </div>
                {loot.things.length === 0 && <p className="ttrpg-empty">No loot yet.</p>}
                {groups.map(({ title, things }) => things.length > 0 && (
                    <section key={title} className="ttrpg-group" aria-label={title}>
                        <h3 className="ttrpg-group__title">{title}</h3>
                        <ul className="ttrpg-rows">
                            {things.map((thing) => (
                                <li key={thing.id} className="ttrpg-row">
                                    <span className="ttrpg-row__main">
                                        <span className="ttrpg-row__name">{thing.text}</span>
                                        {thing.owner && <span className="ttrpg-row__detail">{thing.owner.tokenId === own ? 'You' : thing.owner.name}</span>}
                                    </span>
                                    {thing.value !== undefined && <span className="ttrpg-loot__value">{gp(thing.value)}</span>}
                                    {own !== undefined && !thing.owner && (
                                        <button type="button" className="ttrpg-segment" disabled={busy} aria-label={`Take ${thing.text}`} onClick={() => change({ kind: 'take', id: thing.id })}>
                                            Take
                                        </button>
                                    )}
                                    {own !== undefined && thing.owner?.tokenId === own && (
                                        <button type="button" className="ttrpg-segment" disabled={busy} aria-label={`Put ${thing.text} back`} onClick={() => change({ kind: 'back', id: thing.id })}>
                                            Put back
                                        </button>
                                    )}
                                    {host && (
                                        <>
                                            <button type="button" className="ttrpg-icon-button ttrpg-icon-button--small" aria-label={`Change ${thing.text}`} aria-pressed={thing === editing} title={thing === editing ? 'Cancel' : 'Change or give'} onClick={() => fill(thing === editing ? undefined : thing)}>
                                                <FontAwesomeIcon icon={faPen} />
                                            </button>
                                            <button type="button" className="ttrpg-icon-button ttrpg-icon-button--small" aria-label={`Remove ${thing.text}`} title="Remove" onClick={() => remove(thing)}>
                                                <FontAwesomeIcon icon={faTrash} />
                                            </button>
                                        </>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>

            <form className="ttrpg-popover__body ttrpg-chat__form" onSubmit={send}>
                <div className="ttrpg-chat__compose">
                    {owners.length > 0 && (
                        <Dropdown
                            label="For"
                            value={to}
                            options={[{ value: '', label: 'For the party' }, ...owners.map((person) => ({ value: person.id, label: `For ${person.name}` }))]}
                            onChange={setTo}
                        />
                    )}
                    <input type="number" className="ttrpg-loot__worth" min={0} step="any" inputMode="decimal" aria-label="Value in GP" placeholder="Value" value={value} onChange={(event) => setValue(event.target.value)} />
                </div>
                <div className="ttrpg-chat__compose">
                    <input type="text" maxLength={maxLootText} aria-label="Thing" placeholder="Rope, 50 feet" enterKeyHint="done" value={text} onChange={(event) => setText(event.target.value)} />
                    <button type="submit" className="ttrpg-icon-button ttrpg-icon-button--send" aria-label={editing ? 'Save' : 'Add'} title={editing ? 'Save' : 'Add'} disabled={!ready}>
                        {busy ? <Spinner /> : <FontAwesomeIcon icon={editing ? faCheck : faPlus} />}
                    </button>
                </div>
            </form>
        </>
    );
}
