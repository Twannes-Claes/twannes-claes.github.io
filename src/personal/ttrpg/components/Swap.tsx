import { Fragment, useState, type ReactNode } from 'react';

import { Fold } from './Fold';

interface SwapProps
{
    open: boolean;
    /** What is there while shut, like the row or the button that opens it. */
    instead: ReactNode;
    /** A form, which starts anew each time it opens. */
    children: ReactNode;
}

/** A form that opens in the place of what it changes: one folds away as the other folds open. */
export function Swap({ open, instead, children }: SwapProps)
{
    const [was, setWas] = useState(open);
    // Keys the form, so it starts over on opening yet folds shut as it was left.
    const [times, setTimes] = useState(open ? 1 : 0);

    if (open !== was)
    {
        setWas(open);

        if (open)
            setTimes(times + 1);

    }

    return (
        <div className="ttrpg-swap">
            <Fold open={!open}>{instead}</Fold>
            <Fold open={open}>{times > 0 && <Fragment key={times}>{children}</Fragment>}</Fold>
        </div>
    );
}
