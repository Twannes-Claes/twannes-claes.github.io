import { faMagnifyingGlassPlus } from '@fortawesome/free-solid-svg-icons';
import { useEffect, useEffectEvent, useRef, type PointerEvent } from 'react';
import { createPortal } from 'react-dom';

import { closest } from '../map/placing';

import { Slider } from './FogPanel';
import { TokenFace } from './TokenPicture';
import type { Placer } from './usePicture';

/** The middle of the fingers on a picture, and how far apart they are, 1 for a mouse or one finger. */
function gripOf(points: { x: number; y: number }[])
{
    const [first, second = first] = points;

    return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2, apart: Math.hypot(first.x - second.x, first.y - second.y) || 1 };
}

/** How far one arrow key moves a picture, in token widths. */
const nudge = 0.05;
const nudges: Record<string, { right?: number; down?: number }> = {
    ArrowLeft: { right: -nudge },
    ArrowRight: { right: nudge },
    ArrowUp: { down: -nudge },
    ArrowDown: { down: nudge },
};

/** Asks which part of a picture just picked shows in its token, large and in its own ring. */
export function PicturePlacer({ color, placer: { src, placing, move, use, cancel } }: { color: string; placer: Placer })
{
    const dialog = useRef<HTMLDialogElement>(null);
    const face = useRef<HTMLSpanElement>(null);
    const fingers = useRef(new Map<number, { x: number; y: number }>());
    const wheel = useEffectEvent((event: WheelEvent) =>
    {
        event.preventDefault();
        move({ closer: Math.exp(-event.deltaY * 0.0015) });
    });

    useEffect(() => dialog.current?.showModal(), []);

    // React listens to the wheel passively, which cannot keep the page from scrolling along.
    useEffect(() =>
    {
        const element = face.current;
        const turn = (event: WheelEvent) => wheel(event);

        element?.addEventListener('wheel', turn, { passive: false });

        return () => element?.removeEventListener('wheel', turn);
    }, []);

    const drag = (event: PointerEvent<HTMLSpanElement>) =>
    {
        if (!fingers.current.has(event.pointerId))
            return;

        const before = gripOf([...fingers.current.values()]);

        fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });

        const after = gripOf([...fingers.current.values()]);
        const across = event.currentTarget.firstElementChild?.clientWidth || 1;

        move({ right: (after.x - before.x) / across, down: (after.y - before.y) / across, closer: after.apart / before.apart });
    };

    return createPortal(
        <dialog
            ref={dialog}
            className="ttrpg-confirm"
            aria-label="Place the picture"
            // React hands both on to the form it opened from, where Esc closes it and Enter adds a companion.
            onCancel={(event) =>
            {
                event.preventDefault();
                event.stopPropagation();
                cancel();
            }}
            onKeyDown={(event) => event.stopPropagation()}
        >
            <div className="ttrpg-confirm__card">
                <header className="ttrpg-popover__header">
                    <h2>Place the picture</h2>
                </header>
                <span
                    ref={face}
                    className="ttrpg-placing"
                    role="group"
                    tabIndex={0}
                    aria-label="Move the picture with the arrow keys"
                    onPointerDown={(event) =>
                    {
                        if (event.button !== 0 || fingers.current.size === 2)
                            return;

                        event.currentTarget.setPointerCapture(event.pointerId);
                        fingers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
                    }}
                    onPointerMove={drag}
                    onLostPointerCapture={(event) => fingers.current.delete(event.pointerId)}
                    onKeyDown={(event) =>
                    {
                        const step = nudges[event.key];

                        if (!step)
                            return;

                        event.preventDefault();
                        move(step);
                    }}
                >
                    <TokenFace name="" color={color} avatar={src} placing={placing} />
                </span>
                <div className="ttrpg-group__card">
                    <Slider
                        label="Zoom"
                        icon={faMagnifyingGlassPlus}
                        hint="Drag the picture to move it"
                        shown={`${Math.round(placing.zoom * 100)}%`}
                        value={placing.zoom}
                        min={1}
                        max={closest}
                        step={0.01}
                        onChange={(zoom) => move({ closer: zoom / placing.zoom })}
                    />
                </div>
                <div className="ttrpg-confirm__actions">
                    <button type="button" className="ttrpg-segment ttrpg-segment--block" onClick={cancel}>
                        Cancel
                    </button>
                    <button type="button" className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm" onClick={use}>
                        Use picture
                    </button>
                </div>
            </div>
        </dialog>,
        document.querySelector('.ttrpg') ?? document.body,
    );
}
