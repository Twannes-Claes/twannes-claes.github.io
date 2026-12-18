import { faComments, faDice, faMap, faUser, type IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ReactNode } from 'react';

/** What a player's screen shows over the map: nothing but the map's tools, or one panel. */
export type PlayTab = 'map' | 'dice' | 'chat' | 'me';

const tabs: { id: PlayTab; label: string; icon: IconDefinition }[] = [
    { id: 'map', label: 'Map', icon: faMap },
    { id: 'dice', label: 'Dice', icon: faDice },
    { id: 'chat', label: 'Chat', icon: faComments },
    { id: 'me', label: 'Me', icon: faUser },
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
    /** The map's tools, like the ruler, in a row above the bar while Map is picked. */
    children: ReactNode;
}

/**
 * The bar at the bottom of a player's screen and the Player view in the GM's own window, like a phone app's: Map,
 * Dice, Chat and Me. Each tab but Map opens its panel above the bar, and pressing the open tab
 * again goes back to the map.
 */
export function TabBar({ tab, onTab, chatUnread, me = false, hidden = false, children }: TabBarProps)
{
    const shown = tabs.filter((entry) => me || entry.id !== 'me');

    return (
        <>
            {tab === 'map' && <div className={`ttrpg-panel ttrpg-corner ttrpg-corner--left ttrpg-tabbar__tools${hidden ? ' ttrpg-hidden' : ''}`}>{children}</div>}
            <nav className={`ttrpg-panel ttrpg-tabbar${hidden ? ' ttrpg-hidden' : ''}`} aria-label="Views">
                {shown.map((entry) => (
                    <button
                        key={entry.id}
                        type="button"
                        className="ttrpg-tabbar__tab"
                        aria-pressed={tab === entry.id}
                        aria-expanded={entry.id === 'map' ? undefined : tab === entry.id}
                        onClick={() => onTab(tab === entry.id ? 'map' : entry.id)}
                    >
                        <FontAwesomeIcon icon={entry.icon} />
                        {entry.label}
                        {entry.id === 'chat' && chatUnread && <span className="ttrpg-chat__dot" aria-label="Unread" />}
                    </button>
                ))}
            </nav>
        </>
    );
}
