import { faHatWizard, faPen, faTv } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { MouseEvent } from 'react';

import type { Live } from '../types';

/**
 * Both play modes show the map in play. The GM view dims the fog and shows every monster, with
 * the GM's controls; the Player view shows only what the players may see, see GM view
 * and Player view in PLAN.md.
 */
export type Mode = 'edit' | 'gm' | 'players';

interface ModeSwitchProps
{
    mode: Mode;
    onMode: (mode: Mode) => void;
    /** A saved session's live play, see MapEditor. Not in the demo. */
    live?: Live;
}

/** Edit, the GM view or the Player view, at the top of the editor. */
export function ModeSwitch({ mode, onMode, live }: ModeSwitchProps)
{
    // A plain click shows the Player view here. Ctrl, Shift or the middle button leave the link to
    // the browser, which opens it in a tab or window of its own, for the table screen.
    const showPlayerView = (event: MouseEvent) =>
    {
        if (event.ctrlKey || event.metaKey || event.shiftKey)
            return;

        event.preventDefault();
        onMode('players');
    };

    return (
        <>
            {live && live.live && (
                <span className="ttrpg-live" role="status" title="Players can join and move">
                    Live
                </span>
            )}
            <button
                type="button"
                className="ttrpg-segment"
                aria-pressed={mode === 'edit'}
                title="Build the map"
                onClick={() => onMode('edit')}
            >
                <FontAwesomeIcon icon={faPen} />
                Edit
            </button>
            <button
                type="button"
                className="ttrpg-segment"
                aria-pressed={mode === 'gm'}
                title={live?.live ? 'Run the live map' : 'Run with test players'}
                onClick={() => onMode('gm')}
            >
                <FontAwesomeIcon icon={faHatWizard} />
                GM view
            </button>
            {/* A link for a saved session, so Ctrl+click opens it for the table screen. The
                demo lives in this tab only, so it has nothing to open there. */}
            {live ? (
                <a
                    href={`${live.joinPath}&table`}
                    className="ttrpg-segment"
                    aria-current={mode === 'players' ? 'true' : undefined}
                    title="Ctrl+click for its own window"
                    onClick={showPlayerView}
                >
                    <FontAwesomeIcon icon={faTv} />
                    Player view
                </a>
            ) : (
                <button
                    type="button"
                    className="ttrpg-segment"
                    aria-pressed={mode === 'players'}
                    title="What the players will see"
                    onClick={() => onMode('players')}
                >
                    <FontAwesomeIcon icon={faTv} />
                    Player view
                </button>
            )}
        </>
    );
}
