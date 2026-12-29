import type { Skylander } from '../types';

interface CoinProps
{
    count: number;
    label: string;
    /** A smaller coin beside the gold one. */
    tone?: 'copper' | 'blue';
}

function Coin({ count, label, tone }: CoinProps)
{
    return (
        <div className={`sky-coin${tone ? ` sky-coin--small sky-coin--${tone}` : ''}`}>
            <span className="sky-coin__count">{count}</span>
            <span className="sky-coin__label">{label}</span>
        </div>
    );
}

/** The coins over the filters, with how much there is. */
export function CollectionStats({ items }: { items: Skylander[] })
{
    const total = items.reduce((sum, item) => sum + item.count, 0);
    const things = items.filter((item) => item.item).length;
    const skylanders = items.length - things;

    return (
        <div className="sky-tally">
            <Coin count={skylanders} label={skylanders === 1 ? 'Skylander' : 'Skylanders'} />
            {things > 0 && (
                <Coin count={things} label={things === 1 ? 'Item' : 'Items'} tone="copper" />
            )}
            {/* Only says something new once there are duplicates. */}
            {total > items.length && <Coin count={total} label="Figures" tone="blue" />}
        </div>
    );
}
