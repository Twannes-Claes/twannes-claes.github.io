import { useState } from 'react';

import type { Scenario } from '../types';

import { momentFor } from '../content/moments';

export interface Moment
{
    kind: 'map' | 'fight';
    title: string;
    /** The map it plays on, or goes to. */
    map: Pick<Scenario, 'id' | 'background'>;
}

/**
 * The moment playing on this screen, for TitleMoment.tsx, and a way to end it. Worked out while
 * rendering, so the title is there in the same paint as the change it is about.
 */
export function useMoment(map: Pick<Scenario, 'id' | 'name' | 'background'> | null, rolling: boolean): { moment: Moment | null; endMoment: () => void }
{
    const now = { map: map ? map.id : null, rolling };
    const [was, setWas] = useState(now);
    const [moment, setMoment] = useState<Moment | null>(null);

    if (was.map !== now.map || was.rolling !== now.rolling)
    {
        const kind = momentFor(was, now);

        setWas(now);

        if (map && kind)
            setMoment({ kind, title: kind === 'map' ? map.name : 'Roll initiative!', map });

    }

    return { moment, endMoment: () => setMoment(null) };
}
