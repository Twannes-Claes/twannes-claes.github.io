import '../styles/ttrpg.css';
import '../styles/tavrn.css';

import { Link, useSearchParams } from 'react-router-dom';

import { Opening } from '../components/Feedback';
import { MapEditor } from '../components/MapEditor';
import { Shell } from '../components/Shell';
import { useModule } from '../components/useModule';
import { usePrerendered } from '../components/usePrerendered';
import { demoScenario } from '../content/scenarios';
import { convexUrl } from '../services/config';
import { demoStore } from '../services/demo';

/** Loaded on demand with Convex, see components/useModule.ts. */
function loadSession()
{
    return import('../components/SessionEditor');
}

/**
 * The battle map editor, with the GM view the game master runs a session from. The table screen
 * gets the Player view, see pages/Join.tsx. The session id is in ?s= rather than the path,
 * because GitHub Pages only serves prerendered paths. With ?demo it opens the demo
 * map, kept in this tab only, see services/demo.ts. ?debug adds a frame rate display, for
 * checking the table screen and phones.
 */
export default function Editor()
{
    const [search] = useSearchParams();
    const prerendered = usePrerendered();
    const session = search.get('s');
    const demo = search.has('demo');
    const debug = search.has('debug');
    // The prerendered page cannot see the address, so it waits, see Join.tsx.
    const waiting = session || prerendered;
    const loaded = useModule(loadSession, !demo && Boolean(session && convexUrl));

    if (demo && !prerendered)
    {
        return (
            <Shell title="Demo">
                <MapEditor initial={[demoScenario]} library={[]} store={demoStore} debug={debug} />
            </Shell>
        );
    }

    if (session && loaded)
    {
        return (
            <Shell title="Editor">
                {/* Keyed on the session, so opening another one starts fresh. */}
                <loaded.SessionEditor key={session} sessionId={session} debug={debug} />
            </Shell>
        );
    }

    return (
        <Shell title="Editor">
            <main className="ttrpg-placeholder ttrpg-placeholder--still">
                {waiting ? <Opening>Opening the session</Opening> : <p>No session picked.</p>}
                {!waiting && (
                    <p>
                        <Link to="/tavrn" className="ttrpg-link">
                            Your sessions
                        </Link>
                    </p>
                )}
            </main>
        </Shell>
    );
}
