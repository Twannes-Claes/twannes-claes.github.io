import { faChevronDown } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ReactNode } from 'react';

interface FoldTitleProps
{
    title: string;
    /** Said small beside the title, so it still tells something while folded. */
    aside?: ReactNode;
    open: boolean;
    onOpen: (open: boolean) => void;
}

/** A heading's text as the button that opens and shuts the Fold under it, see Card.tsx and SettingGroup.tsx. */
export function FoldTitle({ title, aside, open, onOpen }: FoldTitleProps)
{
    return (
        <button type="button" className="ttrpg-fold-title" aria-expanded={open} onClick={() => onOpen(!open)}>
            {title}
            {aside && <span className="ttrpg-fold-title__aside">{aside}</span>}
            <FontAwesomeIcon icon={faChevronDown} className="ttrpg-fold-title__chevron" />
        </button>
    );
}
