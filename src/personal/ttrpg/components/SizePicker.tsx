import { useState } from 'react';

import type { CreatureSize, Grid } from '../types';

import { cellsAcross, footprint } from '../map/size';
import { fail } from '../services/notify';

import { Dropdown } from './Dropdown';

const sizes: { id: CreatureSize; name: string }[] = [
    { id: 'tiny', name: 'Tiny' },
    { id: 'small', name: 'Small' },
    { id: 'medium', name: 'Medium' },
    { id: 'large', name: 'Large' },
    { id: 'huge', name: 'Huge' },
    { id: 'gargantuan', name: 'Gargantuan' },
];

/** How much of the map a size takes on this grid, like 2×2 or 3 hexes, in squares without one. Nothing on a gridless map. */
function footprintLabel(grid: Grid | undefined, size: CreatureSize): string
{
    if (grid?.type === 'none')
        return '';

    if (grid?.type === 'hex')
    {
        const count = footprint(grid, { q: 0, r: 0 }, size).length;

        return count === 1 ? '1 hex' : `${count} hexes`;
    }

    const across = cellsAcross(size);

    return `${across}×${across}`;
}

interface SizePickerProps
{
    size: CreatureSize;
    /** The map's grid, to show how much of it each size takes. None on the character forms, which count squares. */
    grid?: Grid;
    /** Saving fails with the message to show, like the conditions, see ConditionPicker. */
    onChange: (size: CreatureSize) => Promise<unknown> | void;
}

/**
 * A creature's size, picked from a list: in a token's Space, see SizeAndAura in AuraPicker.tsx,
 * and on the character and companion forms. A pick shows at once, before its save is back.
 */
export function SizePicker({ size, grid, onChange }: SizePickerProps)
{
    const [held, setHeld] = useState<CreatureSize | null>(null);
    const current = held ?? size;

    const pick = (next: CreatureSize) =>
    {
        setHeld(next);
        void Promise.resolve(onChange(next))
            .catch(fail())
            .finally(() => setHeld(null));
    };

    return (
        <div className="ttrpg-sizes">
            <Dropdown
                label="Size"
                value={current}
                options={sizes.map((choice) => ({ value: choice.id, label: choice.name, detail: footprintLabel(grid, choice.id) || undefined }))}
                onChange={(next) => pick(next as CreatureSize)}
            />
        </div>
    );
}
