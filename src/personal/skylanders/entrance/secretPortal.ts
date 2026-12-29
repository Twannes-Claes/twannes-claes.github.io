import './entrance.css';

import { startLight } from './light';

/*
 * How the page goes over into the Skylanders one, see useSecretEntrance.ts: a Portal of Power lights up
 * under it, pulls it in and flashes white, and the new page is there when the flash clears. Drawn
 * straight onto the body rather than through React, because it has to outlive the theme toggle.
 */

/** The page rumbles, lifts off and is gone into the portal after this long. */
const pullMs = 1450;
/** The flash starts before the page is quite gone. */
const flashDelayMs = 1350;
const flashMs = 400;
const clearMs = 900;
/** Clears anyway after this long, so a page that never shows cannot leave the screen white. */
const waitLimitMs = 4000;
/** How far down the screen the portal is. */
const portalAt = 0.68;

function layer<Tag extends 'div' | 'canvas'>(tag: Tag, className: string): HTMLElementTagNameMap[Tag]
{
    const element = document.createElement(tag);

    element.className = className;
    element.setAttribute('aria-hidden', 'true');

    return element;
}

/**
 * Resolves once something matching the selector is on the page and has had a frame to paint.
 * Checked on timers rather than animation frames, which a hidden tab never fires, so switching
 * tabs mid-way cannot leave the portal stuck over the page.
 */
function painted(selector: string): Promise<void>
{
    const start = performance.now();

    return new Promise((resolve) =>
    {
        function check()
        {
            if (!document.querySelector(selector) && performance.now() - start < waitLimitMs)
            {
                window.setTimeout(check, 50);

                return;
            }

            // Whichever comes first, a painted frame or a moment's wait.
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
            window.setTimeout(resolve, 100);
        }

        check();
    });
}

/** Shakes the page, tips it over and pulls it down into the portal, as one sheet the size of the screen. */
function pullIn(page: HTMLElement): Animation
{
    const above = window.scrollY - page.offsetTop;
    const below = page.offsetHeight - above - window.innerHeight;
    const sheet = `inset(${Math.max(0, above)}px 0 ${Math.max(0, below)}px`;

    // Around the portal, so shrinking takes it there.
    page.style.transformOrigin = `50% ${above + window.innerHeight * portalAt}px`;

    return page.animate(
        [
            { offset: 0, transform: 'none', clipPath: `${sheet} round 0)` },
            { offset: 0.07, transform: 'translate(-5px, 2px) rotate(-0.3deg)' },
            { offset: 0.14, transform: 'translate(6px, -2px) rotate(0.3deg)' },
            { offset: 0.21, transform: 'translate(-6px, 0) rotate(-0.4deg)' },
            { offset: 0.28, transform: 'none', easing: 'cubic-bezier(0.3, 0, 0.2, 1)' },
            {
                offset: 0.58,
                transform: 'translateY(-3vh) rotate(-3deg) scale(0.72)',
                easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)',
            },
            {
                offset: 1,
                transform: 'rotate(24deg) scale(0.02, 0)',
                clipPath: `${sheet} round 60px)`,
            },
        ],
        { duration: pullMs, fill: 'forwards' },
    );
}

/** Pulls the page into the portal, calls enter behind the flash, and clears once the new page is up. */
export function openSecretPortal(enter: () => void)
{
    const root = document.documentElement;
    const page = document.getElementById('root')!;
    const dark = layer('div', 'secret-dark');
    const canvas = layer('canvas', 'secret-light');
    const flash = layer('div', 'secret-flash');

    root.classList.add('pulled-in');
    document.body.append(dark, canvas, flash);

    const pull = pullIn(page);

    const stopLight = startLight(canvas, (time) =>
    {
        // Opens behind the lifting page, then swells into the flash.
        const open = Math.min(1, Math.max(0, time - 0.3) / 0.6);
        const swell = Math.max(0, time - 1.3) * 2.5;
        const width = Math.min(window.innerWidth * 0.36, 420) * (1 - (1 - open) ** 3) * (1 + swell);

        return {
            x: window.innerWidth / 2,
            y: window.innerHeight * portalAt,
            width,
            height: width * 0.23,
            power: open,
        };
    });

    flash.animate([{ opacity: 0 }, { opacity: 1 }], {
        delay: flashDelayMs,
        duration: flashMs,
        easing: 'ease-in',
        fill: 'both',
    });

    window.setTimeout(() =>
    {
        // Back to how it was, as a transform left on it would pin the fixed layers of the new page.
        stopLight();
        pull.cancel();
        page.style.transformOrigin = '';
        root.classList.remove('pulled-in');
        dark.remove();
        canvas.remove();
        enter();

        painted('.sky').then(() =>
        {
            flash.animate([{ opacity: 1 }, { opacity: 0 }], {
                duration: clearMs,
                easing: 'ease-out',
                fill: 'forwards',
            });
            window.setTimeout(() => flash.remove(), clearMs);
        });
    }, flashDelayMs + flashMs);
}
