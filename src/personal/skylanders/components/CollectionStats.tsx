import type { Skylander } from '../types';

/** One line under the search, with how much there is. */
export function CollectionStats({ items }: { items: Skylander[] })
{
    const total = items.reduce((sum, item) => sum + item.count, 0);
    const things = items.filter((item) => item.item).length;
    const skylanders = items.length - things;

    return (
        <p className="sky-tally">
            <span>
                <b>{skylanders}</b> {skylanders === 1 ? 'Skylander' : 'Skylanders'}
            </span>
            {things > 0 && (
                <span>
                    <b>{things}</b> {things === 1 ? 'item' : 'items'}
                </span>
            )}
            {/* Only says something new once there are duplicates. */}
            {total > items.length && (
                <span>
                    <b>{total}</b> figures
                </span>
            )}
        </p>
    );
}
