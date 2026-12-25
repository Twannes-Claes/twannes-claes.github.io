import { faCheck, faTriangleExclamation, faXmark, type IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { createContext, use, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { currentNotice, dismiss, explain, fromConvex, notify, subscribe } from '../services/notify';

import { Fold } from './Fold';

/** A small turning ring, for anything that is on its way. */
export function Spinner()
{
    return <span className="ttrpg-spinner" aria-hidden="true" />;
}

/** The one way to say the app is waiting: a spinner and a few words, for a page, a list or a panel. */
export function Loading({ children }: { children: ReactNode })
{
    return (
        <p className="ttrpg-loading" role="status">
            <Spinner />
            {children}
        </p>
    );
}

/** Loading for a whole page, which after a while says that the connection is why. */
export function Opening({ children }: { children: ReactNode })
{
    const [slow, setSlow] = useState(false);

    useEffect(() =>
    {
        const timer = window.setTimeout(() => setSlow(true), 5000);

        return () => window.clearTimeout(timer);
    }, []);

    return (
        <>
            <Loading>{children}</Loading>
            <Fold open={slow}>
                <p role="status">{slow && 'The connection is slow or gone. Still trying.'}</p>
                <p>
                    <button type="button" className="ttrpg-button" onClick={() => window.location.reload()}>
                        Reload
                    </button>
                </p>
            </Fold>
        </>
    );
}

interface ToastProps
{
    /** Busy shows a spinner, info the icon it is given. */
    kind: 'error' | 'done' | 'busy' | 'info';
    icon?: IconDefinition;
    /** Adds a close button. */
    onClose?: () => void;
    /** A button for what it is about, like End turn. */
    action?: ReactNode;
    children: ReactNode;
}

/** One message in the toast column: something that went wrong, that worked, or that is running. */
export function Toast({ kind, icon, onClose, action, children }: ToastProps)
{
    let mark: ReactNode = icon && <FontAwesomeIcon icon={icon} />;

    if (kind === 'busy')
        mark = <Spinner />;
    else if (kind === 'error')
        mark = <FontAwesomeIcon icon={faTriangleExclamation} />;
    else if (kind === 'done')
        mark = <FontAwesomeIcon icon={faCheck} />;

    return (
        <div className={`ttrpg-panel ttrpg-toast ttrpg-toast--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
            {mark}
            <span>{children}</span>
            {action}
            {onClose && (
                <button type="button" className="ttrpg-icon-button ttrpg-icon-button--small" aria-label="Dismiss" onClick={onClose}>
                    <FontAwesomeIcon icon={faXmark} />
                </button>
            )}
        </div>
    );
}

const ToastColumn = createContext<HTMLElement | null>(null);

/**
 * The one toast column, mounted once in the Shell: the message from notify in services/notify.ts,
 * under the screen's own Toasts. A manual popover, so it sits in the top layer over an open
 * dialog too, raised again with each message. Convex errors nobody caught, such as a rate limit
 * on a mutation fired and forgotten, show here as well.
 */
export function ToastHost({ children }: { children: ReactNode })
{
    const [column, setColumn] = useState<HTMLDivElement | null>(null);
    const notice = useSyncExternalStore(subscribe, currentNotice, () => null);

    useEffect(() =>
    {
        const heard = (event: PromiseRejectionEvent) =>
        {
            if (!fromConvex(event.reason))
                return;

            event.preventDefault();
            notify(explain(event.reason));
        };

        window.addEventListener('unhandledrejection', heard);

        return () => window.removeEventListener('unhandledrejection', heard);
    }, []);

    useEffect(() =>
    {
        if (!column)
            return;

        // Shown again to come out on top of a dialog opened since.
        if (column.matches(':popover-open'))
            column.hidePopover();

        column.showPopover();
    }, [column, notice]);

    // How far the column reaches down, so a panel at the top opens under the toasts, see
    // .ttrpg-start in styles/ttrpg.css. A top layer box cannot be an anchor for the page. The 16 is
    // the column starting 4px under that panel's top, and a 12px gap under the toasts.
    useEffect(() =>
    {
        const root = column?.closest<HTMLElement>('.ttrpg');

        if (!column || !root)
            return;

        const observer = new ResizeObserver(() =>
        {
            const height = column.offsetHeight;

            root.style.setProperty('--ttrpg-toasts', height ? `${height + 16}px` : '0px');
        });

        observer.observe(column);

        return () => observer.disconnect();
    }, [column]);

    return (
        <ToastColumn value={column}>
            {children}
            <div ref={setColumn} className="ttrpg-toasts" popover="manual">
                {notice && (
                    <Toast kind={notice.kind} onClose={dismiss}>
                        {notice.text}
                    </Toast>
                )}
            </div>
        </ToastColumn>
    );
}

/** A screen's standing toasts, like Your turn or a busy upload, shown in the one column. */
export function Toasts({ children }: { children: ReactNode })
{
    const column = use(ToastColumn);

    return column && createPortal(children, column);
}
