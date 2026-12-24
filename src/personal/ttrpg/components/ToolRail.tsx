import {
    faArrowPointer,
    faBorderAll,
    faDragon,
    faDrawPolygon,
    faEraser,
    faLocationDot,
    faMap,
    faNoteSticky,
    faPlus,
    faRotateLeft,
    faRotateRight,
    faSmog,
    faTree,
    faVectorSquare,
    type IconDefinition,
} from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState, type ReactNode } from 'react';

import type { Sheet, ToolId } from '../map/tools';

import { Drawer } from './Drawer';
import { typing, useKeydown } from './useKeys';

/** The edit tools, with the key that picks each one. Space also picks Move around, see ToolRail. */
const tools: { id: ToolId; label: string; key: string; icon: IconDefinition }[] = [
    { id: 'select', label: 'Move around', key: 'v', icon: faArrowPointer },
    { id: 'pick', label: 'Select', key: 'b', icon: faVectorSquare },
    { id: 'walls', label: 'Walls and doors', key: 'w', icon: faDrawPolygon },
    { id: 'erase', label: 'Erase', key: 'e', icon: faEraser },
    { id: 'props', label: 'Props', key: 'p', icon: faTree },
    { id: 'mist', label: 'Mist', key: 'i', icon: faSmog },
    { id: 'monsters', label: 'Monsters', key: 'm', icon: faDragon },
    { id: 'notes', label: 'Notes', key: 'n', icon: faNoteSticky },
    { id: 'spawn', label: 'Spawn point', key: 's', icon: faLocationDot },
    { id: 'align', label: 'Grid', key: 'g', icon: faBorderAll },
];

/** The rail's drawers, by when a map needs them: moving about, building the room, filling it. */
const groups: { name: string; tools: ToolId[]; icon?: IconDefinition }[] = [
    { name: 'Pick', tools: ['select', 'pick'] },
    { name: 'Build', tools: ['walls', 'erase', 'props', 'mist'] },
    { name: 'Place', tools: ['monsters', 'notes', 'spawn'], icon: faPlus },
];

const grid = tools[tools.length - 1];

interface ToolRailProps
{
    tool: ToolId;
    onTool: (tool: ToolId) => void;
    canUndo: boolean;
    canRedo: boolean;
    onUndo: () => void;
    onRedo: () => void;
    /** The sheet open on a phone, null on a wider screen. */
    sheet: Sheet | null;
    onSheet: (sheet: Sheet | null) => void;
    /** Opens the tray on a phone, see TrayButton in Tray.tsx. */
    tray: ReactNode;
}

/**
 * The slim column of edit tools on the left: three drawers of tools and Grid, with undo and redo as
 * one stacked control below. A drawer shows the tool picked in it, or else its own icon or
 * its first tool's. On a phone it is a bar at the bottom, with a button for the map list. A
 * button pressed again there shuts the sheet it opened and keeps its tool.
 */
export function ToolRail({ tool, onTool, canUndo, canRedo, onUndo, onRedo, sheet, onSheet, tray }: ToolRailProps)
{
    const [open, setOpen] = useState<string | null>(null);

    const pick = (id: ToolId) =>
    {
        setOpen(null);
        onTool(id);
    };

    // A plain letter picks a tool, and Space Move around, unless it is typed into a field or held
    // with Ctrl or Cmd.
    useKeydown((event) =>
    {
        if (event.ctrlKey || event.metaKey || event.altKey || typing(event))
            return;

        // Not passed on, or Space would also press the button that has focus.
        if (event.key === ' ')
        {
            event.preventDefault();
            pick('select');

            return;
        }

        const picked = tools.find((entry) => entry.key === event.key.toLowerCase());

        if (picked)
            pick(picked.id);

    });

    return (
        <nav className="ttrpg-panel ttrpg-rail" aria-label="Tools">
            <button
                type="button"
                className="ttrpg-icon-button ttrpg-rail__sheet"
                aria-expanded={sheet === 'map'}
                aria-label="Map"
                title="Map"
                onClick={() => onSheet(sheet === 'map' ? null : 'map')}
            >
                <FontAwesomeIcon icon={faMap} />
            </button>
            {groups.map((group) =>
            {
                const inGroup = tools.filter((entry) => group.tools.includes(entry.id));
                const picked = inGroup.find((entry) => entry.id === tool);

                return (
                    <Drawer
                        key={group.name}
                        icon={(picked ?? group).icon ?? inGroup[0].icon}
                        label={group.name}
                        side
                        open={open === group.name}
                        onOpen={(next) =>
                        {
                            // On a phone the sheet it opened shuts first, or the map list makes way.
                            setOpen(next && !(sheet === 'tool' && picked) ? group.name : null);

                            if (next)
                                onSheet(null);
                        }}
                        pressed={Boolean(picked)}
                    >
                        {inGroup.map((entry) => (
                            <button
                                key={entry.id}
                                type="button"
                                className="ttrpg-segment"
                                aria-pressed={tool === entry.id}
                                onClick={() => pick(entry.id)}
                            >
                                <FontAwesomeIcon icon={entry.icon} />
                                {entry.label}
                                <kbd>{entry.id === 'select' ? 'V' : entry.key.toUpperCase()}</kbd>
                            </button>
                        ))}
                    </Drawer>
                );
            })}
            <button
                type="button"
                className="ttrpg-icon-button"
                aria-pressed={tool === grid.id}
                aria-label={grid.label}
                title={`${grid.label} (G)`}
                onClick={() => (sheet === 'tool' && tool === grid.id ? onSheet(null) : pick(grid.id))}
            >
                <FontAwesomeIcon icon={grid.icon} />
            </button>
            {tray}

            <span className="ttrpg-rail__gap" />

            <div className="ttrpg-rail__history" role="group" aria-label="History">
                <button
                    type="button"
                    className="ttrpg-icon-button"
                    aria-label="Undo"
                    title="Undo (Ctrl+Z)"
                    disabled={!canUndo}
                    onClick={onUndo}
                >
                    <FontAwesomeIcon icon={faRotateLeft} />
                </button>
                <button
                    type="button"
                    className="ttrpg-icon-button"
                    aria-label="Redo"
                    title="Redo (Ctrl+Y)"
                    disabled={!canRedo}
                    onClick={onRedo}
                >
                    <FontAwesomeIcon icon={faRotateRight} />
                </button>
            </div>
        </nav>
    );
}
