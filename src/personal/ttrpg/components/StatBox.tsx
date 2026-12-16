import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ReactNode } from 'react';

interface StatBoxProps
{
    icon: IconDefinition;
    label: string;
    title?: string;
    /** The number field. */
    children: ReactNode;
}

/**
 * One number as a box on a sheet: its icon and name on top, the number large under them. In a
 * character's form and a token's numbers, see CharacterList.tsx and StatsForm.tsx.
 */
export function StatBox({ icon, label, title, children }: StatBoxProps)
{
    return (
        <label className="ttrpg-stat-box" title={title}>
            <span className="ttrpg-stat-box__name">
                <FontAwesomeIcon icon={icon} />
                {label}
            </span>
            {children}
        </label>
    );
}
