import {
    faBorderAll,
    faBorderNone,
    faArrowsUpDownLeftRight,
    faClockRotateLeft,
    faCrosshairs,
    faEye,
    faHexagonNodes,
    faRulerCombined,
    faTableCells,
    faUpRightFromSquare,
    type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useRef, useState, type CSSProperties } from 'react';

import type { Grid } from '../types';

import { defaultGrid } from '../content/scenarios';
import { changeGrid, wrapOffset } from '../map/grid';

import { Fold } from './Fold';
import { RowLabel, SettingRow } from './SettingGroup';

type GridKind = 'none' | 'square' | 'pointy' | 'flat';

function kindOf(grid: Grid): GridKind
{
    if (grid.type === 'hex')
        return grid.hexOrientation;

    return grid.type;
}

function withKind(grid: Grid, kind: GridKind): Grid
{
    if (kind === 'pointy' || kind === 'flat')
        return { ...grid, type: 'hex', hexOrientation: kind };

    return { ...grid, type: kind };
}

/**
 * The grid types as symbols, with the name as the tip. Font Awesome's free set has no plain
 * hexagon, so both hexes use the one with dots on its corners, the flat one turned a quarter.
 */
const kinds: { id: GridKind; icon: IconDefinition; title: string; turned?: boolean }[] = [
    { id: 'square', icon: faBorderAll, title: 'Square cells' },
    { id: 'pointy', icon: faHexagonNodes, title: 'Hexes with a point on top' },
    { id: 'flat', icon: faHexagonNodes, title: 'Hexes with a flat top', turned: true },
    { id: 'none', icon: faBorderNone, title: 'No grid' },
];

/** The ways a diagonal step can cost, labelled with what a walk of three costs. */
function diagonalRules(feet: number): { id: NonNullable<Grid['diagonals']>; label: string; title: string }[]
{
    return [
        { id: 'alternate', label: `${feet}, ${feet * 2}, ${feet} ft`, title: 'Every second diagonal step costs double' },
        { id: 'equal', label: `${feet} ft each`, title: 'Every diagonal step costs one cell' },
    ];
}

/** How finely the offset fields move, and how far under a cell they stop. */
const offsetStep = 0.5;

interface NumberFieldProps
{
    label: string;
    /** Given, the field is a row of a card of settings, its name with this before it. */
    icon?: IconDefinition;
    value: number;
    step: number;
    min?: number;
    /** merge is true for every change of a drag after the first, so the drag undoes as one. */
    onChange: (value: number, merge: boolean) => void;
}

/**
 * A number field whose name drags like a slider, as in Unity: a step per pixel left or right,
 * ten with Shift. A click on the name without moving still focuses the field.
 */
function NumberField({ label, icon, value, step, min = -Infinity, onChange }: NumberFieldProps)
{
    const drag = useRef<{ x: number; from: number; moved: boolean; pressed: boolean } | null>(null);
    // The text as typed while the field has focus, so it can be emptied or half typed; a whole
    // number in it still changes the grid at once.
    const [draft, setDraft] = useState<string | null>(null);
    // The value when the field got focus, which an emptied field goes back to.
    const before = useRef(value);

    return (
        <label className={icon && 'ttrpg-group__row'}>
            <span
                className="ttrpg-settings__scrub"
                // No text selection while dragging; the click that focuses the field still comes.
                onPointerDown={(event) =>
                {
                    if (event.button !== 0)
                        return;

                    event.preventDefault();
                    event.currentTarget.setPointerCapture(event.pointerId);
                    drag.current = { x: event.clientX, from: value, moved: false, pressed: true };
                }}
                onPointerMove={(event) =>
                {
                    const current = drag.current;
                    const pixels = current ? event.clientX - current.x : 0;

                    // A few pixels of wobble is still a click.
                    if (!current?.pressed || (!current.moved && Math.abs(pixels) < 3))
                        return;

                    const merge = current.moved;

                    current.moved = true;
                    const raw = current.from + pixels * step * (event.shiftKey ? 10 : 1);

                    onChange(Math.max(min, Math.round(raw / step) * step), merge);
                }}
                onPointerUp={() =>
                {
                    if (drag.current)
                        drag.current.pressed = false;

                }}
                onClick={(event) =>
                {
                    if (drag.current?.moved)
                        event.preventDefault();

                }}
            >
                {icon ? <RowLabel label={label} icon={icon} /> : label}
            </span>
            <input
                type="number"
                min={Number.isFinite(min) ? min : undefined}
                step={step}
                value={draft ?? Number(value.toFixed(2))}
                onChange={(event) =>
                {
                    setDraft(event.target.value);

                    if (Number.isFinite(event.target.valueAsNumber))
                        onChange(Math.max(min, event.target.valueAsNumber), false);

                }}
                onFocus={() =>
                {
                    before.current = value;
                }}
                onBlur={(event) =>
                {
                    // Typing over "25" passes through "2" on the way to empty, so go back to
                    // what was there before, folded into the same undo step.
                    if (!Number.isFinite(event.target.valueAsNumber))
                        onChange(before.current, true);

                    setDraft(null);
                }}
            />
        </label>
    );
}

interface GridPanelProps
{
    grid: Grid;
    onChange: (grid: Grid, merge?: boolean) => void;
    /** Lines it up on the map itself, by finger, see lineUpTool in map/tools.ts. */
    onLineUp?: () => void;
}

/** The grid's settings, shown with the Grid tool. Size and offset line it up with the picture. */
export function GridPanel({ grid, onChange, onLineUp }: GridPanelProps)
{
    // Under one repeat of the grid, so an offset never reads as more than what lines it up.
    const shown = wrapOffset(grid);
    const set = (change: Partial<Grid>, merge = false) => onChange(changeGrid(grid, change, offsetStep), merge);
    // True while the Lines slider is held, so one slide, or one held arrow key, undoes as one.
    const sliding = useRef(false);
    const letGo = () =>
    {
        sliding.current = false;
    };

    return (
        <section className="ttrpg-panel ttrpg-properties ttrpg-settings" aria-label="Grid">
            <h2>Grid</h2>

            {onLineUp && (
                <button type="button" className="ttrpg-segment ttrpg-segment--block" disabled={grid.type === 'none' || !grid.visible} onClick={onLineUp}>
                    <FontAwesomeIcon icon={faCrosshairs} />
                    Line up on the map
                </button>
            )}
            <div className="ttrpg-group__card">
                <SettingRow label="Type" icon={faTableCells}>
                    <div className="ttrpg-settings__choices">
                        {kinds.map((choice) => (
                            <button
                                key={choice.id}
                                type="button"
                                className="ttrpg-segment"
                                aria-pressed={kindOf(grid) === choice.id}
                                aria-label={choice.title}
                                title={choice.title}
                                // The type already on is no change, so it adds no step to undo.
                                onClick={() => kindOf(grid) !== choice.id && onChange(withKind(grid, choice.id))}
                            >
                                <FontAwesomeIcon icon={choice.icon} rotation={choice.turned ? 90 : undefined} />
                            </button>
                        ))}
                    </div>
                </SettingRow>
                <Fold open={grid.type === 'square'}>
                    <SettingRow label="Diagonals" icon={faUpRightFromSquare} stacked>
                        <div className="ttrpg-settings__choices">
                            {diagonalRules(grid.feetPerCell).map((choice) => (
                                <button
                                    key={choice.id}
                                    type="button"
                                    className="ttrpg-segment"
                                    aria-pressed={(grid.diagonals ?? 'alternate') === choice.id}
                                    title={choice.title}
                                    onClick={() => (grid.diagonals ?? 'alternate') !== choice.id && set({ diagonals: choice.id })}
                                >
                                    {choice.label}
                                </button>
                            ))}
                        </div>
                    </SettingRow>
                </Fold>
                {/* Only kept above 0, so typing 7 on the way to 70 does not jump to a bigger minimum. */}
                <NumberField label="Cell size" icon={faRulerCombined} value={grid.size} step={0.5} min={1} onChange={(size, merge) => set({ size }, merge)} />
                <SettingRow label="Offset" icon={faArrowsUpDownLeftRight} stacked>
                    <div className="ttrpg-settings__pair">
                        <NumberField label="X" value={shown.offsetX} step={offsetStep} onChange={(offsetX, merge) => set({ offsetX }, merge)} />
                        <NumberField label="Y" value={shown.offsetY} step={offsetStep} onChange={(offsetY, merge) => set({ offsetY }, merge)} />
                    </div>
                </SettingRow>
                <SettingRow label="Lines" icon={faBorderAll}>
                    <div className="ttrpg-settings__line">
                        <input
                            type="range"
                            aria-label="How strong the lines are"
                            min={0}
                            max={1}
                            step={0.05}
                            value={grid.opacity}
                            style={{ '--fill': `${grid.opacity * 100}%` } as CSSProperties}
                            // Hidden lines have no strength to set.
                            disabled={!grid.visible}
                            onChange={(event) =>
                            {
                                set({ opacity: event.target.valueAsNumber }, sliding.current);
                                sliding.current = true;
                            }}
                            onPointerUp={letGo}
                            onKeyUp={letGo}
                            onBlur={letGo}
                        />
                        <span className="ttrpg-settings__value">{`${Math.round(grid.opacity * 100)}%`}</span>
                        <button
                            type="button"
                            className="ttrpg-icon-button ttrpg-icon-button--small"
                            aria-pressed={grid.visible}
                            aria-label="Show the grid"
                            title={grid.visible ? 'Hide the grid' : 'Show the grid'}
                            onClick={() => set({ visible: !grid.visible })}
                        >
                            <FontAwesomeIcon icon={faEye} />
                        </button>
                    </div>
                </SettingRow>
            </div>
            <button
                type="button"
                className="ttrpg-segment ttrpg-segment--block"
                disabled={(Object.keys(defaultGrid) as (keyof Grid)[]).every((field) => shown[field] === defaultGrid[field])}
                // The diagonal rule is a game rule, not part of lining the grid up, so it stays.
                onClick={() => set({ ...defaultGrid, diagonals: grid.diagonals })}
            >
                <FontAwesomeIcon icon={faClockRotateLeft} />
                Default grid
            </button>
        </section>
    );
}
