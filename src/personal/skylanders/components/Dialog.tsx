import { useEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode } from 'react';

import type { SkylanderDetails } from '../types';

import { elementFor } from '../content/elements';

interface DialogProps
{
    /** The figure it is about, which also colours it, or null when it is closed. */
    figure: Pick<SkylanderDetails, 'element' | 'item'> | null;
    /** The id of the title inside. */
    labelledBy: string;
    wide?: boolean;
    /** Focuses the dialog itself, as showModal() focuses the first button, which then looks picked. */
    focusSelf?: boolean;
    /** A click beside the dialog. */
    onBackdrop: () => void;
    /** However it closes, Escape and a figure going back to null alike. */
    onClose: () => void;
    children: ReactNode;
}

/**
 * The frame of every dialog. A native <dialog> shown as a modal, which handles the focus trap and
 * Escape.
 */
export function Dialog({
    figure,
    labelledBy,
    wide,
    focusSelf,
    onBackdrop,
    onClose,
    children,
}: DialogProps)
{
    const ref = useRef<HTMLDialogElement>(null);
    const open = figure !== null;

    useEffect(() =>
    {
        const element = ref.current;

        if (!element)
            return;

        if (open && !element.open)
        {
            element.showModal();

            if (focusSelf)
                element.focus();

        }
        else if (!open && element.open)
            element.close();

    }, [open, focusSelf]);

    // A click on the dialog element itself, rather than its contents, landed on the backdrop.
    const onClick = (event: MouseEvent<HTMLDialogElement>) =>
    {
        if (event.target === event.currentTarget)
            onBackdrop();

    };

    const style = figure
        ? ({ '--el': elementFor(figure.element, figure.item).color } as CSSProperties)
        : undefined;

    return (
        <dialog
            ref={ref}
            className={`sky-dialog${wide ? ' sky-dialog--wide' : ''}`}
            style={style}
            aria-labelledby={labelledBy}
            tabIndex={focusSelf ? -1 : undefined}
            onClick={onClick}
            onClose={onClose}
        >
            {figure && <div className="sky-dialog__body">{children}</div>}
        </dialog>
    );
}
