import type { LootChange, LootOwner, LootThing } from '../types';

import { capitalised, maxGold, maxLoot, maxLootText } from './limits';

/*
 * The rules of the party's loot, see Loot in PLAN.md, in one place: convex/loot.ts runs them for a
 * table and components/useLocalTable.ts for the demo.
 */

/** The loot with its owners as whoever keeps it stores them. */
interface Kept<Owner>
{
    gold: number;
    things: (Omit<LootThing, 'owner'> & { owner?: Owner })[];
}

interface Who<Owner>
{
    /** The player's token asking, or null for the GM, who may do everything. */
    actor: string | null;
    /** Who the change gives a thing to, looked up. Missing for the party, or for one who left. */
    to?: Owner;
    /** A new thing's id. */
    id: string;
}

/** An amount to the copper, two decimals, as adding up decimals leaves crumbs like 0.30000000000000004. */
function toCopper(amount: number): number
{
    return Math.round(amount * 100) / 100;
}

/** An amount as shown everywhere: 12.34 GP is 12 gold, 3 silver and 4 copper. */
export function gp(amount: number): string
{
    return `${toCopper(amount)} GP`;
}

const twoDecimals = 'Fill in an amount in GP, with two decimals at most.';

/** What the things that are the party's are worth together, which counts as party gold. */
export function stashWorth(things: { value?: number; owner?: unknown }[]): number
{
    return toCopper(things.reduce((sum, { value = 0, owner }) => sum + (owner ? 0 : value), 0));
}

/** A thing as the chat names it, with what it is worth. */
function named({ text, value }: Pick<LootThing, 'text' | 'value'>): string
{
    return value === undefined ? text : `${text} (${gp(value)})`;
}

const gmOnly = 'Only the GM can do that.';

/**
 * The loot after a change, and what the chat says of it behind a name, empty when nothing changed.
 * A string is why it is refused, for the caller to show. Without a thing the change names, someone
 * else was first.
 */
export function changedLoot<Owner extends LootOwner>({ gold, things }: Kept<Owner>, change: LootChange, { actor, to, id }: Who<Owner>): (Kept<Owner> & { said: string }) | string
{
    if (change.kind === 'gold')
    {
        const coins = toCopper(gold + change.by);
        const total = coins + stashWorth(things);

        if (toCopper(change.by) !== change.by || change.by === 0)
            return twoDecimals;

        if (coins < 0)
            return `The party has ${gp(gold)} in coins.`;

        if (coins > maxGold)
            return `The party can hold ${gp(maxGold)} at most.`;

        return { gold: coins, things, said: change.by > 0 ? `added ${gp(change.by)}, ${gp(total)} in all` : `spent ${gp(-change.by)}, ${gp(total)} left` };
    }

    const text = 'text' in change ? capitalised(change.text.trim().slice(0, maxLootText)) : '';

    if ('text' in change && !text)
        return 'Write what it is first.';

    const value = 'value' in change ? change.value : undefined;

    if (value !== undefined && (toCopper(value) !== value || value <= 0))
        return twoDecimals;

    if (value !== undefined && value > maxGold)
        return `A value is ${gp(maxGold)} at most.`;

    if (change.kind === 'add')
    {
        if (actor !== null && change.to && change.to !== actor)
            return gmOnly;

        if (change.to && !to)
            return 'That player has left.';

        if (things.length >= maxLoot)
            return `The loot holds ${maxLoot} things at most.`;

        return {
            gold,
            things: [...things, { id, text, value, owner: to }],
            said: !to ? `added ${named({ text, value })}` : actor === null ? `gave ${named({ text, value })} to ${to.name}` : `picked up ${named({ text, value })}`,
        };
    }

    const thing = things.find((other) => other.id === change.id);

    if (!thing)
        return 'That is gone from the loot.';

    const replaced = (next: Partial<Kept<Owner>['things'][number]>) => things.map((other) => (other === thing ? { ...thing, ...next } : other));

    if (change.kind === 'take')
        return thing.owner || !to ? `${thing.text} is not the party's.` : { gold, things: replaced({ owner: to }), said: `took ${thing.text}` };

    if (change.kind === 'back')
        return actor === null || thing.owner?.tokenId !== actor ? `You do not have ${thing.text}.` : { gold, things: replaced({ owner: undefined }), said: `put ${thing.text} back` };

    if (actor !== null)
        return gmOnly;

    if (change.kind === 'remove')
        return { gold, things: things.filter((other) => other !== thing), said: `removed ${thing.text}` };

    // Left as it is for someone away, whose token is gone, see LootOwner in types.ts.
    const moved = change.to !== thing.owner?.tokenId;

    if (moved && change.to && !to)
        return 'That player has left.';

    const said = [
        ...(text !== thing.text || value !== thing.value ? [`changed ${named(thing)} to ${named({ text, value })}`] : []),
        ...(!moved ? [] : to ? [`gave ${text} to ${to.name}`] : [`took ${text} back from ${thing.owner?.name}`]),
    ];

    return { gold, things: replaced({ text, value, owner: moved ? to : thing.owner }), said: said.join(' and ') };
}
