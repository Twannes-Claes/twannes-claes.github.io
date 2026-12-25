import '@fontsource/skranji/700.css';

import { faHouse } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Link, useNavigation, type Location } from 'react-router-dom';
import { Head } from 'vite-react-ssg';

import { LinkPreview } from '../../../shared/components/LinkPreview';
import { site } from '../../../shared/site';
import homeScreenIcon from '../icon/home-screen.png';
import previewPicture from '../icon/link-preview.jpg';
import tabIcon from '../icon/tavrn.svg?no-inline';
import '../services/randomId';

import { ConfirmHost } from './Confirm';
import { Loading, ToastHost } from './Feedback';
import { TooltipHost } from './Tooltip';
import { useLook } from './useLook';

/**
 * Modern's mouse pointer: an arrow in the accent with a white edge, so it shows on any map and in
 * either theme. Built from the accent, so it follows the one picked. Tavrn inks its own, see
 * styles/ttrpg.css.
 */
function cursorOf(accent: string)
{
    const arrow = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><path d="M3 2 L3 19 L7.5 14.8 L10.5 21.5 L14 20 L11 13.4 L17 13.2 Z" fill="${accent}" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>`;

    return `url("data:image/svg+xml,${encodeURIComponent(arrow)}") 3 2, auto`;
}

/** The browser's own bar around the page, in the app's background: --ttrpg-bg in styles/ttrpg.css. */
const barColours = {
    tavrn: { dark: '#271611', light: '#f0e3c4' },
    modern: { dark: '#1e1d1f', light: '#fcf8ec' },
};

/** The card of a shared link, for a page without words of its own. */
const appPreview = { title: 'Tavrn', description: 'Battle maps for the table.' };

/** What pops in, each with an animation of its own in styles/ttrpg.css. */
const popsIn = [
    '.ttrpg-pop__menu',
    '.ttrpg-toast',
    '.ttrpg-sheet',
    '.ttrpg-popover',
    '.ttrpg-properties',
    '.ttrpg-shape',
    '.ttrpg-tip',
    '.ttrpg-confirm',
    '.ttrpg-tray',
    '.ttrpg-qr',
    '.ttrpg-corner',
    '.ttrpg-saved',
    '.ttrpg-music__idle',
    '.ttrpg-hit-log__entry',
    '.ttrpg-hit-log__empty',
    '.ttrpg-token-menu',
    '.ttrpg-spells',
    '.ttrpg-hit__half',
    '.ttrpg-rail',
    '.ttrpg-dock',
    '.ttrpg-tabbar',
    '.ttrpg-tabbar__tools',
    '.ttrpg-scenarios',
    '.ttrpg-weather',
    '.ttrpg-moment',
    '.ttrpg-glides',
    '.ttrpg-card',
].join(', ');

/**
 * Lets whatever pops in pop out the same way. React takes it off the page at once, so it is put
 * back where it was, inert and marked ttrpg-leaving, which plays its way in backwards, and taken
 * off again once that ends. What is inside it plays backwards too, as putting it back starts
 * every animation in it again. One watcher on the root rather than a closing state in every
 * component. A dialog is shown as a modal again, since leaving the page closed it.
 */
function useLeaving(root: RefObject<HTMLDivElement | null>)
{
    useEffect(() =>
    {
        const observer = new MutationObserver((records) =>
        {
            for (const { target, addedNodes, removedNodes, nextSibling } of records)
            {
                // Rows that come with their list stand still, only one added to it later glides in.
                for (const node of addedNodes)
                {
                    if (!(node instanceof HTMLElement))
                        continue;

                    for (const row of node.querySelectorAll<HTMLElement>('.ttrpg-glides'))
                        row.dataset.still = '';

                }

                for (const node of removedNodes)
                {
                    // Still on the page when React only moved it, as in a list put in a new order.
                    if (!(node instanceof HTMLElement) || node.isConnected || !target.isConnected)
                        continue;

                    if (!node.matches(popsIn) || node.classList.contains('ttrpg-leaving'))
                        continue;

                    if (node instanceof HTMLDialogElement)
                        node.close();

                    node.classList.add('ttrpg-leaving');
                    target.insertBefore(node, nextSibling?.parentNode === target ? nextSibling : null);

                    if (node instanceof HTMLDialogElement)
                        node.showModal();

                    node.inert = true;
                    const [leave] = node.getAnimations();
                    const gone = () => node.remove();

                    // None with reduced motion, see styles/ttrpg.css.
                    if (leave)
                        leave.finished.then(gone, gone);
                    else
                        gone();

                }
            }
        });

        if (root.current)
            observer.observe(root.current, { childList: true, subtree: true });

        return () => observer.disconnect();
    }, [root]);
}

/** What the wait for a page says, in the words that page goes on with. */
function openingText({ pathname, search }: Location)
{
    if (pathname !== '/tavrn/edit')
        return 'Loading';

    return new URLSearchParams(search).has('demo') ? 'Opening the demo map' : 'Opening the session';
}

interface ShellProps
{
    /** The tab title, without the app name, which is added after it. */
    title: string;
    /** The sessions page itself, which has no house button, as that leads there. */
    home?: boolean;
    /** What a link to the page says in a chat, where the app's own name and line do not fit. */
    preview?: { title: string; description: string };
    children: ReactNode;
}

/**
 * The frame every TTRPG page sits in: the noindex head, the app's root class that
 * styles/ttrpg.css scopes everything under, the house button, the dialog that asks before
 * anything is deleted, the toasts and the tooltips. While the router downloads the next page, a
 * cover over this one says so. The app is not linked from the portfolio and is private, so search
 * engines are kept out.
 */
export function Shell({ title, home = false, preview = appPreview, children }: ShellProps)
{
    const root = useRef<HTMLDivElement>(null);

    const { theme, style, accent } = useLook();
    const { location: opening } = useNavigation();

    useLeaving(root);

    return (
        <div
            ref={root}
            className="ttrpg"
            data-theme={theme}
            data-style={style}
            style={
                {
                    '--ttrpg-accent': accent,
                    '--ttrpg-cursor': style === 'modern' ? cursorOf(accent) : undefined,
                } as CSSProperties
            }
            // One press is enough: another, also with Enter, would start the navigation over.
            onClickCapture={(event) =>
            {
                if (!opening)
                    return;

                event.preventDefault();
                event.stopPropagation();
            }}
            // A number field takes e and + for exponents, which no number in the app has.
            onKeyDownCapture={(event) =>
            {
                if (event.target instanceof HTMLInputElement && event.target.type === 'number' && ['e', 'E', '+'].includes(event.key))
                    event.preventDefault();

            }}
        >
            <Head>
                <title>{`${title} | Tavrn`}</title>
                <meta name="robots" content="noindex, nofollow" />
                <meta name="theme-color" content={barColours[style][theme]} />
                <link rel="icon" type="image/svg+xml" href={tabIcon} sizes="any" />
                <link rel="apple-touch-icon" href={homeScreenIcon} />
                {/* Here and not in index.html, so only Tavrn can be installed, never the portfolio. */}
                <link rel="manifest" href="/tavrn/manifest.webmanifest" />
            </Head>
            {/* No url, as some sites link to that instead, which drops the session from a join link. */}
            <LinkPreview {...preview} image={site.url + previewPicture} />

            {opening && (
                <div className="ttrpg-placeholder ttrpg-placeholder--still ttrpg-opening">
                    <Loading>{openingText(opening)}</Loading>
                </div>
            )}

            {!home && (
                <Link to="/tavrn" className="ttrpg-home" aria-label="Back to the sessions" title="Sessions">
                    <FontAwesomeIcon icon={faHouse} />
                </Link>
            )}

            <ToastHost>{children}</ToastHost>
            <ConfirmHost />
            <TooltipHost />
        </div>
    );
}
