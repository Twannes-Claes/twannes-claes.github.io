import type { ReactNode } from 'react';

/**
 * Part of a panel that comes and goes with a choice, like a tab's content or the pen's settings:
 * it glides open and shut and fades, rather than popping in. What is inside stays on the page
 * while shut, unseen and inert, so it has something to fold away. Several side by side, one open,
 * make tabs whose panel glides to the new height.
 */
export function Fold({ open, children }: { open: boolean; children: ReactNode })
{
    return (
        <div className={`ttrpg-fold${open ? '' : ' ttrpg-fold--shut'}`} inert={!open}>
            <div className="ttrpg-fold__inner">{children}</div>
        </div>
    );
}
