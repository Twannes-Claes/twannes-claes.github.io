import type { MouseEvent, PointerEvent } from 'react';

/*
 * How a card follows the pointer. Written straight to CSS variables rather than state, so
 * following the mouse never re-renders React. styles/card.css reads them.
 */

/** Degrees the card leans towards the pointer at its edges. */
const maxTilt = 7;

/** Tilts the card towards a mouse pointer. */
export function tilt(event: PointerEvent<HTMLLIElement>)
{
    if (event.pointerType !== 'mouse')
        return;

    const card = event.currentTarget;
    const box = card.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;

    card.style.setProperty('--rx', `${(0.5 - y) * maxTilt * 2}deg`);
    card.style.setProperty('--ry', `${(x - 0.5) * maxTilt * 2}deg`);
}

/** Soft white most of the time, now and then a warm gold or a pale portal blue. */
const glintColours = ['255 255 255', '255 255 255', '255 255 255', '255 232 160', '205 238 255'];

function between(min: number, max: number): number
{
    return min + Math.random() * (max - min);
}

/** Rolls a new look for the portrait glint in card.css, so no two hovers match. */
export function glint(event: PointerEvent<HTMLLIElement>)
{
    const card = event.currentTarget;
    // Mostly left to right, the way light usually catches a card, sometimes the other way.
    const reversed = Math.random() < 0.3;

    card.style.setProperty('--glint-angle', `${between(95, 140)}deg`);
    card.style.setProperty('--glint-width', `${between(7, 18)}%`);
    card.style.setProperty('--glint-strength', `${between(0.35, 0.7)}`);
    card.style.setProperty('--glint-duration', `${between(0.9, 1.5)}s`);
    card.style.setProperty('--glint-from', reversed ? '100%' : '-100%');
    card.style.setProperty('--glint-to', reversed ? '-100%' : '100%');
    card.style.setProperty(
        '--glint-rgb',
        glintColours[Math.floor(Math.random() * glintColours.length)],
    );
}

function straighten(card: HTMLElement)
{
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
}

export function untilt(event: PointerEvent<HTMLLIElement>)
{
    straighten(event.currentTarget);
}

/**
 * Straightens the card behind a button that opens a dialog. The modal makes the card inert, so
 * it never hears the pointer leave and would keep its tilt after the dialog closes.
 */
export function straightenCard(event: MouseEvent<HTMLButtonElement>)
{
    const card = event.currentTarget.closest('li');

    if (card)
        straighten(card);

}
