import type { ReactNode } from 'react';

import { Fold } from './Fold';
import { FoldTitle } from './FoldTitle';
import { useStored } from './useStored';

interface CardProps
{
    title: string;
    /** Said small beside the title, so a folded card still tells what is in it. */
    aside?: string;
    /** Folded until opened, for what is worth a look now and then rather than every visit. */
    folded?: boolean;
    children: ReactNode;
}

/**
 * A card of the home page, see pages/Dashboard.tsx, whose title folds it away and back, and which
 * stays as it was left, kept in the browser.
 */
export function Card({ title, aside, folded = false, children }: CardProps)
{
    const [open, setOpen] = useStored(`ttrpg-card-${title}`, !folded);

    return (
        <section className="ttrpg-panel ttrpg-card ttrpg-card--folds" aria-label={title}>
            <h2>
                <FoldTitle title={title} aside={aside} open={open} onOpen={setOpen} />
            </h2>
            <Fold open={open}>{children}</Fold>
        </section>
    );
}
