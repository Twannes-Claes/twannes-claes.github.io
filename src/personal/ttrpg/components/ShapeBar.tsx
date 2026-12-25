/** Tells the tool on the map, which keeps the corners itself, see MapTool.key. No keyboard has these keys. */
const press = (key: 'Done' | 'Cancel') => window.dispatchEvent(new KeyboardEvent('keydown', { key }));

interface ShapeBarProps
{
    /** What the finger does next. */
    hint: string;
    /** There are corners enough to finish. Missing where the finger itself finishes, like a circle. */
    ready?: boolean;
    onDone?: () => void;
    /** Null takes the button away, where there is nothing to cancel. */
    onCancel?: (() => void) | null;
    /** Whether lines are kept straight, as with Shift. Missing where they cannot be. */
    straight?: boolean;
    onStraight?: (straight: boolean) => void;
}

/** What a finger draws or lines up on the map, with its buttons, in the place of the tool's panel or the dock. */
export function ShapeBar({ hint, ready, onDone = () => press('Done'), onCancel = () => press('Cancel'), straight, onStraight }: ShapeBarProps)
{
    return (
        <section className="ttrpg-panel ttrpg-shape" aria-label="Drawing">
            <span key={hint} className="ttrpg-group__hint">{hint}</span>
            {straight !== undefined && (
                <button type="button" role="switch" aria-checked={straight} className="ttrpg-segment" onClick={() => onStraight?.(!straight)}>
                    Straight
                    <span className="ttrpg-switch" aria-hidden="true" />
                </button>
            )}
            {onCancel && (
                <button type="button" className="ttrpg-segment" onClick={onCancel}>
                    Cancel
                </button>
            )}
            {ready !== undefined && (
                <button type="button" className="ttrpg-segment ttrpg-segment--confirm" disabled={!ready} onClick={onDone}>
                    Done
                </button>
            )}
        </section>
    );
}
