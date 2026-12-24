import { useEffect } from 'react';

import { slip } from '../map/geometry';

/** How long a finger holds a tile before it lifts, in milliseconds. Shorter, a swipe scrolls. */
const holdTime = 200;

/** How far above the finger a tile lands on the map, in pixels, so the finger does not cover the spot. */
const above = 40;

/** Whether a swipe lifts a tile at once: off the tray or a library, when nothing scrolls that way. */
function swipesOff(tile: Element, across: number, down: number): boolean
{
    if (!tile.closest('.ttrpg-tray__list, .ttrpg-library'))
        return false;

    const sideways = Math.abs(across) > Math.abs(down);

    for (let box = tile.parentElement; box; box = box.parentElement)
    {
        const { overflowX, overflowY } = getComputedStyle(box);
        const more = sideways ? box.scrollWidth - box.clientWidth : box.scrollHeight - box.clientHeight;

        if (more > 1 && /auto|scroll/.test(sideways ? overflowX : overflowY))
            return false;

    }

    return true;
}

interface Drag
{
    tile: Element;
    x: number;
    y: number;
    /** Runs until the tile lifts. */
    timer: number;
    /** What it carries, once lifted. */
    data: DataTransfer | null;
    /** What it is held over, and whether that takes it. */
    over: Element | null;
    taken: boolean;
}

/**
 * Lets a finger drag every draggable tile on the page: hold, then move. Browsers leave their own
 * drag to the mouse or make it slow by touch, so this sends the same drag events, and the tiles and
 * what they drop on need nothing of their own. On the tray and the libraries a swipe is enough.
 */
export function useTouchDrag()
{
    useEffect(() =>
    {
        let drag: Drag | null = null;

        const send = (target: Element, type: string) =>
            target.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: drag?.data, clientX: drag?.x, clientY: drag?.y }));

        const lift = () =>
        {
            if (!drag)
                return;

            window.clearTimeout(drag.timer);
            drag.data = new DataTransfer();
            send(drag.tile, 'dragstart');
        };

        const start = (event: TouchEvent) =>
        {
            const tile = event.target instanceof Element ? event.target.closest('[draggable="true"]') : null;

            if (!tile || drag || event.touches.length > 1)
                return;

            const { clientX: x, clientY: y } = event.touches[0];
            const timer = window.setTimeout(lift, holdTime);

            drag = { tile, x, y, timer, data: null, over: null, taken: false };
        };

        const move = (event: TouchEvent) =>
        {
            if (!drag)
                return;

            const { clientX, clientY } = event.touches[0];

            if (!drag.data)
            {
                const across = clientX - drag.x;
                const down = clientY - drag.y;

                if (Math.hypot(across, down) <= slip)
                    return;

                if (!swipesOff(drag.tile, across, down))
                {
                    end();

                    return;
                }

                lift();
            }

            // Keeps the panel under it from scrolling along.
            event.preventDefault();

            const under = document.elementFromPoint(clientX, clientY);

            drag.x = clientX;
            drag.y = under instanceof HTMLCanvasElement ? clientY - above : clientY;

            if (drag.over && drag.over !== under)
                send(drag.over, 'dragleave');

            drag.over = under;
            // Whoever takes a drag says so by cancelling the event.
            drag.taken = under !== null && !send(under, 'dragover');
        };

        const end = (event?: TouchEvent) =>
        {
            if (!drag)
                return;

            window.clearTimeout(drag.timer);

            if (drag.data)
            {
                // No click after it, which would open the tile.
                if (event?.cancelable)
                    event.preventDefault();

                if (drag.over)
                    send(drag.over, drag.taken && event?.type === 'touchend' ? 'drop' : 'dragleave');

                send(drag.tile, 'dragend');
            }

            drag = null;
        };

        // A long press also starts the browser's own drag or menu, which would take the touch away.
        const own = (event: Event) =>
        {
            if (!drag || !event.isTrusted)
                return;

            event.preventDefault();
            event.stopPropagation();
        };

        document.addEventListener('touchstart', start, { passive: true });
        document.addEventListener('touchmove', move, { passive: false });
        document.addEventListener('touchend', end);
        document.addEventListener('touchcancel', end);
        document.addEventListener('dragstart', own, true);
        document.addEventListener('contextmenu', own, true);

        return () =>
        {
            end();
            document.removeEventListener('touchstart', start);
            document.removeEventListener('touchmove', move);
            document.removeEventListener('touchend', end);
            document.removeEventListener('touchcancel', end);
            document.removeEventListener('dragstart', own, true);
            document.removeEventListener('contextmenu', own, true);
        };
    }, []);
}
