import { faComments, faDice, faHeartPulse, faMap, faPen, faRulerHorizontal, faUpDownLeftRight, faUser, type IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useRef, useState } from 'react';
import type { Pen } from '../types';

import { PenStrip, type Sketch } from './DrawPicker';
import { MeasureChoices, type Measure } from './RulerPicker';
import { useKeydown, usePressOutside } from './useKeys';

/** What a player's screen shows over the map: nothing but the map's tool, or one panel. */
export type PlayTab = 'map' | 'dice' | 'chat' | 'me';

const tabs: { id: PlayTab; label: string; icon: IconDefinition }[] = [
    { id: 'map', label: 'Map', icon: faMap },
    { id: 'dice', label: 'Dice', icon: faDice },
    { id: 'chat', label: 'Chat', icon: faComments },
    { id: 'me', label: 'Me', icon: faUser },
];

/** What a press on the map does, picked under Map. */
const tools: { label: string; icon: IconDefinition; tool: 'measure' | 'draw' | null }[] = [
    { label: 'Move', icon: faUpDownLeftRight, tool: null },
    { label: 'Ruler', icon: faRulerHorizontal, tool: 'measure' },
    { label: 'Draw', icon: faPen, tool: 'draw' },
];

interface TabBarProps
{
    tab: PlayTab;
    onTab: (tab: PlayTab) => void;
    chatUnread: boolean;
    /** Whether there is a Me tab, a player's own token and settings, see PlayerView.tsx. */
    me?: boolean;
    /** Faded out after a while without the mouse, see useIdle. */
    hidden?: boolean;
    /** The tool on now, the ruler's, the pen's or any other, which is plain Map. */
    tool: string;
    onTool: (next: Measure | Sketch | null) => void;
    pen: Pen;
    onPen: (pen: Pen) => void;
    /** The colour a line gets with none picked. */
    colour: string;
    onHit: () => void;
    hitDisabled?: boolean;
}

/**
 * The bar at the bottom of a player's screen and the Player view in the GM's own window, like a phone app's: Map,
 * Dice, Chat and Me. Each tab but Map opens its panel above the bar, and pressing the open tab
 * again goes back to the map. Pressing Map there offers the map's tools, and the one picked takes
 * Map's place in the bar, with its own choices above it. So one thing is on, and one panel open.
 */
export function TabBar({ tab, onTab, chatUnread, me = false, hidden = false, tool, onTool, pen, onPen, colour, onHit, hitDisabled = false }: TabBarProps)
{
    const [picking, setPicking] = useState(false);
    const picker = useRef<HTMLDivElement>(null);
    const ruler = tool === 'measure' || tool === 'line' || tool === 'area' || tool === 'cone';
    const draw = tool === 'draw' || tool === 'rub-out';
    const current = tools[ruler ? 1 : draw ? 2 : 0];
    const open = picking && tab === 'map';
    const above = `ttrpg-panel ttrpg-tabbar__tools${hidden ? ' ttrpg-hidden' : ''}`;

    usePressOutside(picker, () => setPicking(false), open);
    useKeydown((event) =>
    {
        if (event.key === 'Escape')
            setPicking(false);

    }, open);

    const press = (id: PlayTab) =>
    {
        const opens = id === 'map' && tab === 'map' && !picking;

        // The tool goes away as the choice opens, so a drag beside it moves the map, not the pen.
        if (opens)
            onTool(null);

        setPicking(opens);
        onTab(tab === id ? 'map' : id);
    };

    return (
        <>
            {open && (
                <div key="tools" ref={picker} className={above} role="group" aria-label="Map tools">
                    {tools.map((entry) => (
                        <button
                            key={entry.label}
                            type="button"
                            className="ttrpg-segment"
                            aria-pressed={entry === current}
                            onClick={() =>
                            {
                                setPicking(false);
                                onTool(entry.tool);
                            }}
                        >
                            <FontAwesomeIcon icon={entry.icon} />
                            {entry.label}
                        </button>
                    ))}
                    <button type="button" className="ttrpg-segment" disabled={hitDisabled} onClick={onHit}>
                        <FontAwesomeIcon icon={faHeartPulse} />
                        Hit / Heal
                    </button>
                </div>
            )}
            {tab === 'map' && !picking && ruler && (
                <div key="ruler" className={above} role="group" aria-label="Ruler">
                    <MeasureChoices tool={tool} onMeasure={onTool} />
                </div>
            )}
            {tab === 'map' && !picking && draw && (
                <div key="draw" className={above} role="group" aria-label="Draw">
                    <PenStrip tool={tool} onSketch={onTool} pen={pen} onPen={onPen} colour={colour} />
                </div>
            )}
            <nav className={`ttrpg-panel ttrpg-tabbar${me ? ' ttrpg-tabbar--me' : ''}${hidden ? ' ttrpg-hidden' : ''}`} aria-label="Views">
                {tabs.filter((entry) => me || entry.id !== 'me').map((entry) =>
                {
                    const { icon, label } = entry.id === 'map' && current.tool ? current : entry;

                    return (
                        <button
                            key={entry.id}
                            type="button"
                            className="ttrpg-tabbar__tab"
                            aria-pressed={tab === entry.id}
                            aria-expanded={entry.id === 'map' ? open : tab === entry.id}
                            onClick={() => press(entry.id)}
                        >
                            {/* Faded in afresh as another tool takes Map's place. */}
                            <span key={label} className="ttrpg-tabbar__face">
                                <FontAwesomeIcon icon={icon} />
                                {label}
                            </span>
                            {entry.id === 'chat' && chatUnread && <span className="ttrpg-chat__dot" aria-label="Unread" />}
                        </button>
                    );
                })}
            </nav>
        </>
    );
}
