import { faChevronDown, faEyeSlash, faGaugeHigh, faGear, faHand, faKeyboard, faUpRightAndDownLeftFromCenter } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState, type CSSProperties, type ReactNode } from 'react';

import { Fold } from './Fold';
import { LookSettings } from './LookSettings';
import { Popover } from './Popover';
import { SettingGroup, SettingRow, SwitchRow } from './SettingGroup';
import { largestScale, smallestScale, type ScreenSettings } from './useScreenSettings';

/** How long player view waits without the mouse before it hides its controls. */
const hideChoices = [
    { after: 3000, label: '3 s' },
    { after: 10000, label: '10 s' },
    { after: 30000, label: '30 s' },
    { after: 0, label: 'Never' },
];

/** Every shortcut, by where it works. A key cap per key, "or" between two that do the same. */
const shortcuts: { title: string; keys: [string, string][] }[] = [
    {
        title: 'Edit tools',
        keys: [
            ['V or Space', 'Move around'],
            ['B', 'Select'],
            ['W', 'Walls and doors'],
            ['E', 'Erase'],
            ['P', 'Props'],
            ['M', 'Monsters'],
            ['S', 'Spawn point'],
            ['G', 'Grid'],
            ['Ctrl+Z', 'Undo'],
            ['Ctrl+Y', 'Redo'],
        ],
    },
    {
        title: 'Placing',
        keys: [
            ['Alt', 'Hold for no snapping'],
            ['Esc', 'Stop drawing or placing'],
            ['Del', 'Remove the picked prop'],
        ],
    },
    {
        title: 'Map',
        keys: [
            ['Wheel', 'Zoom'],
            ['Middle drag', 'Pan with any tool'],
            ['Right click', 'Cancel or drop the tool'],
        ],
    },
    {
        title: 'GM view',
        keys: [
            ['Long press', 'Ping a spot for everyone'],
            ['Longer press', 'Call everyone to a spot'],
            ['Enter', 'Move along the path'],
            ['Esc', 'Cancel the path'],
            ['Alt', 'Drag a monster freely'],
        ],
    },
];

/** On a phone: what a finger does on the map, in place of the keys. */
const gestures: { title: string; keys: [string, string][] }[] = [
    {
        title: 'On the map',
        keys: [
            ['Drag token', 'Draw your path'],
            ['Drag', 'Look around'],
            ['Pinch', 'Zoom'],
            ['Long press', 'Ping a spot for everyone'],
        ],
    },
];

interface SettingsProps
{
    settings: ScreenSettings;
    onChange: (settings: ScreenSettings) => void;
    /** On a player's phone: no controls to hide, and gestures rather than keys. */
    phone?: boolean;
    /** Settings of the page's own, above the screen's, like a player's picture. */
    children?: ReactNode;
    /** The game master's settings for every screen at the table, in a tab beside this screen's. */
    table?: ReactNode;
    /** The bar the gear is on has faded out, see useIdle: the panel steps aside with it. */
    hidden?: boolean;
    /** Opened from outside rather than by its own gear, like the Me tab, see TabBar.tsx. */
    open?: boolean;
    onOpen?: (open: boolean) => void;
    /** Last, under the keys: a way to send a bug or an idea, see Report.tsx. Not in the demo. */
    feedback?: ReactNode;
}

/**
 * The gear beside the modes: this screen's settings in named cards, see useScreenSettings.ts, and
 * every shortcut folded away under Keys, or on a phone every gesture. With table, a Table tab
 * beside them for the whole table, whose cards the caller gives.
 */
export function Settings({ settings, onChange, phone = false, children, table, hidden = false, open: openFromOutside, onOpen, feedback }: SettingsProps)
{
    const [ownOpen, setOwnOpen] = useState(false);
    const open = openFromOutside ?? ownOpen;
    const setOpen = onOpen ?? setOwnOpen;
    const [tab, setTab] = useState<'editor' | 'table'>('editor');
    const [keysOpen, setKeysOpen] = useState(false);
    const set = (change: Partial<ScreenSettings>) => onChange({ ...settings, ...change });
    // The size while the slider is held. It only zooms once let go, or the slider would grow
    // and shrink under the pointer.
    const [draft, setDraft] = useState<number | null>(null);
    const shown = draft ?? settings.scale;
    const settle = () =>
    {
        if (draft !== null)
            set({ scale: draft });

        setDraft(null);
    };

    return (
        <>
            {!onOpen && (
                <button
                    type="button"
                    className="ttrpg-segment"
                    aria-label="Settings and shortcuts"
                    aria-pressed={open}
                    aria-expanded={open}
                    title="Settings and shortcuts"
                    onClick={() => setOpen(!open)}
                >
                    <FontAwesomeIcon icon={faGear} />
                </button>
            )}

            {open && !hidden && (
                <Popover title="Settings" className={phone ? 'ttrpg-dock-panel' : 'ttrpg-start'} dismissOnOutside closeButton={false} onClose={() => setOpen(false)}>
                    <div className="ttrpg-popover__body ttrpg-settings">
                        {table && (
                            <div className="ttrpg-settings__choices" role="tablist" aria-label="Settings for">
                                <button
                                    type="button"
                                    role="tab"
                                    className="ttrpg-segment"
                                    aria-selected={tab === 'editor'}
                                    onClick={() => setTab('editor')}
                                >
                                    This screen
                                </button>
                                <button
                                    type="button"
                                    role="tab"
                                    className="ttrpg-segment"
                                    aria-selected={tab === 'table'}
                                    title="Every screen at the table"
                                    onClick={() => setTab('table')}
                                >
                                    Table
                                </button>
                            </div>
                        )}
                        {table && (
                            <Fold open={tab === 'table'}>
                                <div className="ttrpg-groups">{table}</div>
                            </Fold>
                        )}
                        <Fold open={!table || tab === 'editor'}>
                            <div className="ttrpg-groups">
                                {children}
                                <SettingGroup title="Look">
                                    <LookSettings />
                                </SettingGroup>
                                <SettingGroup title="Screen">
                                    <SettingRow label="Control size" icon={faUpRightAndDownLeftFromCenter} hint="Buttons and panels here" stacked>
                                        <div className="ttrpg-settings__line">
                                            <input
                                                type="range"
                                                aria-label="Control size"
                                                min={smallestScale}
                                                max={largestScale}
                                                step={0.05}
                                                value={shown}
                                                style={{ '--fill': `${((shown - smallestScale) / (largestScale - smallestScale)) * 100}%` } as CSSProperties}
                                                onChange={(event) => setDraft(event.target.valueAsNumber)}
                                                onPointerUp={settle}
                                                onKeyUp={settle}
                                                onBlur={settle}
                                            />
                                            <span className="ttrpg-settings__value">{`${Math.round(shown * 100)}%`}</span>
                                        </div>
                                    </SettingRow>
                                    {!phone && (
                                        <SettingRow label="Hide controls" icon={faEyeSlash} hint="In Player view, when idle" stacked>
                                            <div className="ttrpg-settings__choices">
                                                {hideChoices.map((choice) => (
                                                    <button
                                                        key={choice.after}
                                                        type="button"
                                                        className="ttrpg-segment"
                                                        aria-pressed={settings.hideAfter === choice.after}
                                                        onClick={() => set({ hideAfter: choice.after })}
                                                    >
                                                        {choice.label}
                                                    </button>
                                                ))}
                                            </div>
                                        </SettingRow>
                                    )}
                                    <SwitchRow label="Show frame rate" icon={faGaugeHigh} hint="Frames per second, in a corner" on={settings.frameRate} onChange={(frameRate) => set({ frameRate })} />
                                </SettingGroup>
                                <section className="ttrpg-group" aria-label={phone ? 'Gestures' : 'Keys'}>
                                    <div className="ttrpg-group__card">
                                        <button type="button" className="ttrpg-group__row ttrpg-group__row--fold" aria-expanded={keysOpen} onClick={() => setKeysOpen(!keysOpen)}>
                                            <span className="ttrpg-group__label">
                                                <span className="ttrpg-group__icon" aria-hidden="true">
                                                    <FontAwesomeIcon icon={phone ? faHand : faKeyboard} />
                                                </span>
                                                {phone ? 'Gestures' : 'Keys'}
                                            </span>
                                            <FontAwesomeIcon icon={faChevronDown} />
                                        </button>
                                        <Fold open={keysOpen}>
                                            {(phone ? gestures : shortcuts).map((group) => (
                                                <section key={group.title} className="ttrpg-shortcuts" aria-label={group.title}>
                                                    <h4 className="ttrpg-subhead">{group.title}</h4>
                                                    <dl>
                                                        {group.keys.map(([keys, what]) => (
                                                            <div key={what}>
                                                                <dt>
                                                                    {keys.split(' or ').map((key) => <kbd key={key}>{key}</kbd>)}
                                                                </dt>
                                                                <dd>{what}</dd>
                                                            </div>
                                                        ))}
                                                    </dl>
                                                </section>
                                            ))}
                                        </Fold>
                                    </div>
                                </section>
                                {feedback}
                            </div>
                        </Fold>
                    </div>
                </Popover>
            )}
        </>
    );
}
