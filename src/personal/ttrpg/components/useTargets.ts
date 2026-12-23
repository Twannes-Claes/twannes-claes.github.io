import { useState } from 'react';

import type { Mark, SpellElement } from '../types';

/** Picking tokens for an attack or a heal, in the GM's editor and on a phone alike, see HitSheet. */
export function useTargets()
{
    // The tokens picked, or null when not picking.
    const [targets, setTargets] = useState<string[] | null>(null);
    // The token picked to hit as, over the one whose turn it is.
    const [chosen, setChosen] = useState<string | null>(null);
    // The line, circle or cone the targets came from, for an element to play in with the damage.
    const [area, setArea] = useState<Mark>();

    const start = (ids: string[], from?: Mark) =>
    {
        setTargets(ids);
        setChosen(null);
        setArea(from);
    };

    const toggle = (id: string) =>
        setTargets((picked) => picked && (picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id]));

    const drop = (id: string) => setTargets((picked) => picked && picked.filter((other) => other !== id));

    /** The element as a spell in the area, or undefined without either. */
    const spellOf = (element?: SpellElement) => area && element && { kind: area.kind, from: area.from, to: area.to, element };

    return { targets, chosen, area, start, toggle, drop, choose: setChosen, spellOf, stop: () => setTargets(null) };
}
