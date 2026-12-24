/** Tells the tool on the map, which keeps the corners itself, see MapTool.key. No keyboard has these keys. */
const press = (key: 'Done' | 'Cancel') => window.dispatchEvent(new KeyboardEvent('keydown', { key }));

interface ShapeBarProps
{
    /** There are corners enough to finish. */
    ready: boolean;
}

/** Ends a wall, a mist or a Reveal drawn by finger, corner by corner, in the place of the tool's panel or the dock. */
export function ShapeBar({ ready }: ShapeBarProps)
{
    return (
        <section className="ttrpg-panel ttrpg-shape" aria-label="Drawing">
            <span className="ttrpg-group__hint">Tap the next corner</span>
            <button type="button" className="ttrpg-segment" onClick={() => press('Cancel')}>
                Cancel
            </button>
            <button type="button" className="ttrpg-segment ttrpg-segment--confirm" disabled={!ready} onClick={() => press('Done')}>
                Done
            </button>
        </section>
    );
}
