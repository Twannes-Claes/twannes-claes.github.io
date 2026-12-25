import {
    faBed,
    faBroom,
    faCloud,
    faComments,
    faDice,
    faDiceD20,
    faDragon,
    faDrawPolygon,
    faDungeon,
    faEye,
    faEyeSlash,
    faForwardStep,
    faCircle,
    faListCheck,
    faMap,
    faMusic,
    faNoteSticky,
    faObjectGroup,
    faRulerHorizontal,
    faPen,
    faHeartPulse,
    faShapes,
    faSnowflake,
    faUpDownLeftRight,
    type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState, type ReactNode } from 'react';

import type { Pen, Scenario } from '../types';

import { highlight } from '../map/colours';

import { ChatButton } from './ChatPanel';
import { DrawPicker, PenStrip } from './DrawPicker';
import { Drawer, Strip } from './Drawer';
import { Dropdown } from './Dropdown';
import { HitButton } from './HitSheet';
import { MeasureChoices, RulerPicker, SnapSwitch, SnapTile } from './RulerPicker';
import { SettingRow } from './SettingGroup';
import { usePhone, useTouchScreen } from './useKeys';

/** What a press on the map does in play mode, besides drawing paths and dragging monsters. */
export type PlayTool = 'open-doors' | 'measure' | 'line' | 'area' | 'cone' | 'reveal' | 'reveal-circle' | 'hide' | 'hide-circle' | 'draw' | 'rub-out';

/** Reveal's tool for a choice in its pop-out: uncover or hide, with a polygon or a circle. */
function fogTool(hide: boolean, circle: boolean): PlayTool
{
    if (hide)
        return circle ? 'hide-circle' : 'hide';

    return circle ? 'reveal-circle' : 'reveal';
}

/** What a press on the map does, picked in the bar on a phone, each with the tool it starts in. */
const phoneTools: { label: string; icon: IconDefinition; tool: PlayTool }[] = [
    { label: 'Move', icon: faUpDownLeftRight, tool: 'open-doors' },
    { label: 'Ruler', icon: faRulerHorizontal, tool: 'measure' },
    { label: 'Draw', icon: faPen, tool: 'draw' },
    { label: 'Reveal', icon: faObjectGroup, tool: 'reveal' },
];

interface PlayDockProps
{
    tool: PlayTool;
    onTool: (tool: PlayTool) => void;
    /** How the next line looks, and the GM's colour it starts in, see DrawPicker.tsx. */
    pen: Pen;
    onPen: (pen: Pen) => void;
    /** Whether areas and Reveal keep to the grid, for a finger, which has no Alt. */
    snap: boolean;
    onSnap: (snap: boolean) => void;
    frozen: boolean;
    onFreeze: () => void;
    /** The maps of the session, to switch between. Players follow. */
    scenarios: Scenario[];
    activeId: string;
    onScenario: (id: string) => void;
    /** Faded out after a while without the mouse, so the table screen shows only the map. */
    hidden: boolean;
    /** Opens or closes the monsters, see Monsters.tsx. Only while a saved session is live. */
    onMonsters?: () => void;
    monstersOpen?: boolean;
    /** Opens the tray on a phone, see TrayButton in Tray.tsx. */
    tray: ReactNode;
    /** Opens or closes the fog: how it looks, and resetting it, see FogPanel.tsx. */
    onFog: () => void;
    fogOpen: boolean;
    /** Whether this screen shows the GM's note pins, see NotePins.tsx. */
    notesShown: boolean;
    onNotesShown: (shown: boolean) => void;
    /** Starts picking targets for an attack or a heal, see HitSheet.tsx. */
    onHit: () => void;
    /** Clears what killed monsters left on the map. Only while there is some, see Decal. */
    onClearDecals?: () => void;
    /** Asks, then gives every player a rest, see rest in convex/play.ts. */
    onRest: () => void;
    /** Opens or closes the initiative, see InitiativePanel.tsx. */
    onInitiative: () => void;
    initiativeOpen: boolean;
    /** Passes the turn on, only while the turns of a fight run. */
    onNextTurn?: () => void;
    /** Opens or closes the group check, see CheckPanel.tsx. */
    onCheck: () => void;
    checkOpen: boolean;
    /** Opens or closes the music, see MusicPanel.tsx. */
    onMusic: () => void;
    musicOpen: boolean;
    /** Opens or closes the dice, see DicePanel.tsx. */
    onDice?: () => void;
    diceOpen?: boolean;
    /** Opens or closes the chat, see ChatPanel.tsx, with a dot while something is unread. */
    onChat?: () => void;
    chatOpen?: boolean;
    chatUnread?: boolean;
    /** Opening a drawer shuts the tool's pop-out and the dock panel, which sit in its spot. */
    onDrawer: () => void;
}

interface BarButtonProps
{
    label: string;
    icon: IconDefinition;
    /** Whether what it opens is open. Missing where it opens nothing of its own. */
    open?: boolean;
    onClick: () => void;
    children?: ReactNode;
}

/** An icon in the bar on a phone, tinted while its panel is open. */
function BarButton({ label, icon, open, onClick, children }: BarButtonProps)
{
    return (
        <button type="button" className="ttrpg-icon-button" aria-label={label} title={label} aria-expanded={open} onClick={onClick}>
            <FontAwesomeIcon icon={icon} />
            {children}
        </button>
    );
}

/**
 * The game master's controls in the GM view, at the bottom. What a turn needs comes first: the
 * ruler, Draw, Reveal and Hit / Heal, then the initiative, dice, chat, music and Monsters. The rest
 * waits in the Table drawer: the map, fog, notes, blood, Check, Freeze and Rest.
 * Ruler and Reveal toggle, and pressing the one that is on goes back to opening doors with a
 * click. While Reveal is on, its pop-out picks uncover or hide, and a polygon or a circle, for a
 * torch thrown or a spell of light.
 *
 * On a phone it is one bar of icons in the place and look of Edit's, see ToolRail.tsx: the map's
 * tools, Hit / Heal, the initiative, Next, dice, chat and the tray, with Monsters and music in Table too.
 * What a button opens stands on the bar, one at a time, and pressing it again shuts that.
 */
export function PlayDock({
    tool,
    onTool,
    pen,
    onPen,
    snap,
    onSnap,
    frozen,
    onFreeze,
    scenarios,
    activeId,
    onScenario,
    hidden,
    onMonsters,
    monstersOpen = false,
    tray,
    onFog,
    fogOpen,
    notesShown,
    onNotesShown,
    onHit,
    onClearDecals,
    onRest,
    onInitiative,
    initiativeOpen,
    onNextTurn,
    onCheck,
    checkOpen,
    onMusic,
    musicOpen,
    onDice,
    diceOpen = false,
    onChat,
    chatOpen = false,
    chatUnread = false,
    onDrawer,
}: PlayDockProps)
{
    const [drawer, setDrawer] = useState<'tools' | 'table' | null>(null);
    const touch = useTouchScreen();
    const phone = usePhone();
    const hiding = tool === 'hide' || tool === 'hide-circle';
    const circle = tool === 'reveal-circle' || tool === 'hide-circle';
    const revealing = hiding || circle || tool === 'reveal';

    // Reveal's choices, in its pop-out or on a phone in a strip as low as the ruler's.
    const modes = (
        <>
            <button
                type="button"
                className="ttrpg-segment"
                aria-pressed={!hiding}
                title="Show to players"
                onClick={() => onTool(fogTool(false, circle))}
            >
                <FontAwesomeIcon icon={faEye} />
                Uncover
            </button>
            <button
                type="button"
                className="ttrpg-segment ttrpg-segment--danger"
                aria-pressed={hiding}
                title="Hide again"
                onClick={() => onTool(fogTool(true, circle))}
            >
                <FontAwesomeIcon icon={faEyeSlash} />
                Hide
            </button>
        </>
    );
    const shapes = (
        <>
            <button
                type="button"
                className="ttrpg-segment"
                aria-pressed={!circle}
                onClick={() => onTool(fogTool(hiding, false))}
            >
                <FontAwesomeIcon icon={faDrawPolygon} />
                Polygon
            </button>
            <button
                type="button"
                className="ttrpg-segment"
                aria-pressed={circle}
                onClick={() => onTool(fogTool(hiding, true))}
            >
                <FontAwesomeIcon icon={faCircle} />
                Circle
            </button>
        </>
    );

    const openDrawer = (name: 'tools' | 'table', open: boolean) =>
    {
        setDrawer(open ? name : null);

        if (open)
            onDrawer();

    };

    // A control in a drawer that opens a panel or acts once shuts the drawer, as the panel opens
    // where the drawer was. A switch like Freeze leaves it open, to show the switch flip.
    const thenShut = (act: () => void) => () =>
    {
        setDrawer(null);
        act();
    };

    // The rarer controls, in the Table drawer.
    const table = (
        <>
            {scenarios.length > 1 && (
                <div className="ttrpg-drawer__wide">
                    <Dropdown
                        label="Map"
                        value={activeId}
                        options={scenarios.map((scenario) => ({ value: scenario.id, label: scenario.name }))}
                        onChange={(id) =>
                        {
                            setDrawer(null);
                            onScenario(id);
                        }}
                    />
                </div>
            )}
            <button type="button" className="ttrpg-segment" aria-pressed={fogOpen} title="Fog look and reset" onClick={thenShut(onFog)}>
                <FontAwesomeIcon icon={faCloud} />
                Fog
            </button>
            {/* The notes layer, on or off on this screen. Notes are pinned in Edit. */}
            <button
                type="button"
                className="ttrpg-segment"
                aria-pressed={notesShown}
                title={notesShown ? 'Hide notes' : 'Show notes'}
                onClick={() => onNotesShown(!notesShown)}
            >
                <FontAwesomeIcon icon={faNoteSticky} />
                Notes
            </button>
            <button type="button" className="ttrpg-segment" disabled={!onClearDecals} onClick={onClearDecals && thenShut(onClearDecals)}>
                <FontAwesomeIcon icon={faBroom} />
                Clear blood
            </button>
            <button type="button" className="ttrpg-segment" aria-pressed={checkOpen} title="Ask everyone to roll" onClick={thenShut(onCheck)}>
                <FontAwesomeIcon icon={faListCheck} />
                Check
            </button>
            <button
                type="button"
                className="ttrpg-segment"
                aria-pressed={frozen}
                title={frozen ? 'Let players move' : 'Stop players moving'}
                onClick={onFreeze}
            >
                <FontAwesomeIcon icon={faSnowflake} />
                Freeze
            </button>
            <button type="button" className="ttrpg-segment" onClick={thenShut(onRest)}>
                <FontAwesomeIcon icon={faBed} />
                Rest
            </button>
        </>
    );

    if (phone)
    {
        const measuring = tool === 'measure' || tool === 'line' || tool === 'area' || tool === 'cone';
        const drawing = tool === 'draw' || tool === 'rub-out';
        const current = phoneTools[measuring ? 1 : drawing ? 2 : revealing ? 3 : 0];
        const fromTable = monstersOpen || musicOpen || fogOpen || checkOpen;

        return (
            <nav className={`ttrpg-panel ttrpg-rail${hidden ? ' ttrpg-hidden' : ''}`} aria-label="Game master">
                <Drawer
                    icon={faMap}
                    label="Map tools"
                    side
                    strip
                    open={drawer === 'tools'}
                    // The tool goes away as the choice opens, as with Map in TabBar.tsx.
                    onOpen={(open) =>
                    {
                        if (open)
                            onTool('open-doors');

                        openDrawer('tools', open);
                    }}
                    pressed={tool !== 'open-doors'}
                >
                    {phoneTools.map((entry) => (
                        <button key={entry.label} type="button" className="ttrpg-segment" aria-pressed={entry === current} onClick={thenShut(() => onTool(entry.tool))}>
                            <FontAwesomeIcon icon={entry.icon} />
                            {entry.label}
                        </button>
                    ))}
                </Drawer>
                <BarButton label="Hit / Heal" icon={faHeartPulse} onClick={onHit} />
                <BarButton label="Initiative" icon={faDiceD20} open={initiativeOpen} onClick={onInitiative} />
                {onNextTurn && <BarButton label="Next turn" icon={faForwardStep} onClick={onNextTurn} />}
                {onDice && <BarButton label="Dice" icon={faDice} open={diceOpen} onClick={onDice} />}
                {onChat && (
                    <BarButton label={chatUnread ? 'Chat, unread messages' : 'Chat'} icon={faComments} open={chatOpen} onClick={onChat}>
                        {chatUnread && <span className="ttrpg-chat__dot" />}
                    </BarButton>
                )}
                {tray}
                <Drawer
                    icon={faDungeon}
                    label="Table"
                    side
                    strip
                    open={drawer === 'table'}
                    onOpen={(open) => (open && fromTable ? onDrawer() : openDrawer('table', open))}
                    pressed={false}
                    expanded={fromTable}
                >
                    {onMonsters && (
                        <button type="button" className="ttrpg-segment" onClick={thenShut(onMonsters)}>
                            <FontAwesomeIcon icon={faDragon} />
                            Monsters
                        </button>
                    )}
                    <button type="button" className="ttrpg-segment" onClick={thenShut(onMusic)}>
                        <FontAwesomeIcon icon={faMusic} />
                        Music
                    </button>
                    {table}
                </Drawer>
                {measuring && (
                    <Strip key="ruler" label="Ruler">
                        <MeasureChoices tool={tool} onMeasure={(next) => onTool(next ?? 'open-doors')} />
                        <SnapTile snap={snap} onSnap={onSnap} />
                    </Strip>
                )}
                {drawing && (
                    <Strip key="draw" label="Draw">
                        <PenStrip tool={tool} onSketch={(next) => onTool(next ?? 'open-doors')} pen={pen} onPen={onPen} colour={highlight} />
                    </Strip>
                )}
                {revealing && (
                    <Strip key="reveal" label="Reveal">
                        {modes}
                        <span className="ttrpg-strip__line" />
                        {shapes}
                        <SnapTile snap={snap} onSnap={onSnap} />
                    </Strip>
                )}
            </nav>
        );
    }

    return (
        <div className={`ttrpg-panel ttrpg-dock${hidden ? ' ttrpg-hidden' : ''}`}>
            <div className="ttrpg-dock__group">
                <RulerPicker
                    tool={tool}
                    onMeasure={(next) => onTool(next ?? 'open-doors')}
                    snap={snap}
                    onSnap={onSnap}
                />
                <DrawPicker
                    tool={tool}
                    onSketch={(next) => onTool(next ?? 'open-doors')}
                    pen={pen}
                    onPen={onPen}
                    colour={highlight}
                />
                <span className="ttrpg-pop">
                    <button
                        type="button"
                        className="ttrpg-segment"
                        aria-pressed={revealing}
                        aria-expanded={revealing}
                        title="Drag to uncover"
                        onClick={() => onTool(revealing ? 'open-doors' : 'reveal')}
                    >
                        <FontAwesomeIcon icon={faObjectGroup} />
                        Reveal
                    </button>
                    {revealing && (
                        <span className="ttrpg-panel ttrpg-pop__menu ttrpg-pop__panel" role="group" aria-label="Reveal">
                            <span className="ttrpg-subhead">Reveal</span>
                            <span className="ttrpg-settings__choices">
                                {modes}
                            </span>
                            <span className="ttrpg-group__card">
                                <SettingRow label="Shape" icon={faShapes} stacked>
                                    <span className="ttrpg-settings__choices">
                                        {shapes}
                                    </span>
                                </SettingRow>
                                <SnapSwitch snap={snap} onSnap={onSnap} />
                            </span>
                            <span key={`${circle}`} className="ttrpg-pop__hint">{circle ? 'Drag from the middle out' : touch ? 'Tap each corner, then Done' : 'Click corners, then the first again'}</span>
                        </span>
                    )}
                </span>
                <HitButton onClick={onHit} />
            </div>
            <div className="ttrpg-dock__group">
                <button
                    type="button"
                    className="ttrpg-segment"
                    aria-pressed={initiativeOpen}
                    aria-expanded={initiativeOpen}
                    title="Turn order"
                    onClick={onInitiative}
                >
                    <FontAwesomeIcon icon={faDiceD20} />
                    Initiative
                </button>
                {onNextTurn && (
                    <button type="button" className="ttrpg-segment" title="Pass the turn on" onClick={onNextTurn}>
                        <FontAwesomeIcon icon={faForwardStep} />
                        Next
                    </button>
                )}
                {onDice && (
                    <button type="button" className="ttrpg-segment" aria-pressed={diceOpen} aria-expanded={diceOpen} aria-label="Dice" title="Roll dice" onClick={onDice}>
                        <FontAwesomeIcon icon={faDice} />
                    </button>
                )}
                {onChat && <ChatButton open={chatOpen} unread={chatUnread} onClick={onChat} />}
                <button type="button" className="ttrpg-segment" aria-pressed={musicOpen} aria-expanded={musicOpen} aria-label="Music" title="Music from YouTube" onClick={onMusic}>
                    <FontAwesomeIcon icon={faMusic} />
                </button>
            </div>
            <div className="ttrpg-dock__group">
                {onMonsters && (
                    <button type="button" className="ttrpg-segment" aria-pressed={monstersOpen} title="Add, hide or remove monsters" onClick={thenShut(onMonsters)}>
                        <FontAwesomeIcon icon={faDragon} />
                        Monsters
                    </button>
                )}
                {tray}
                <Drawer
                    icon={faDungeon}
                    label="Table"
                    end
                    title="Map, fog, checks, freeze and rest"
                    open={drawer === 'table'}
                    onOpen={(open) => openDrawer('table', open)}
                    pressed={drawer === 'table' || fogOpen || checkOpen}
                >
                    {table}
                </Drawer>
            </div>
        </div>
    );
}
