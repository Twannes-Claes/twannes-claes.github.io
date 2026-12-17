import { faChevronDown } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState, type ReactNode } from 'react';

import { Fold } from './Fold';

interface CardProps
{
    title: string;
    /** Said small beside the title, so a folded card still tells what is in it. */
    aside?: string;
    /** Folded at first, for what is worth a look now and then rather than every visit. */
    folded?: boolean;
    children: ReactNode;
}

/** A card of the home page, see pages/Dashboard.tsx, whose title folds it away and back. */
export function Card({ title, aside, folded = false, children }: CardProps)
{
    const [open, setOpen] = useState(!folded);

    return (
        <section className="ttrpg-panel ttrpg-card ttrpg-card--folds" aria-label={title}>
            <h2>
                <button type="button" className="ttrpg-card__toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
                    {title}
                    {aside && <span className="ttrpg-card__aside">{aside}</span>}
                    <FontAwesomeIcon icon={faChevronDown} className="ttrpg-card__chevron" />
                </button>
            </h2>
            <Fold open={open}>{children}</Fold>
        </section>
    );
}
