import '../styles/ttrpg.css';
import '../styles/tavrn.css';

import { useSearchParams } from 'react-router-dom';

import mark from '../icon/tavrn.svg?no-inline';
import { Loading } from '../components/Feedback';
import { Shell } from '../components/Shell';
import { useModule } from '../components/useModule';
import { usePrerendered } from '../components/usePrerendered';
import { convexUrl } from '../services/config';

/** Loaded on demand with Convex, see components/useModule.ts. */
function loadPlayer()
{
    return import('../components/PlayerView');
}

/** Never names the session, as the prerendered page cannot see the address. */
const invite = { title: 'You are invited to a table', description: 'Join the session on Tavrn.' };

/**
 * Where the QR code leads: players type the password, make their character and move it from
 * their phone. Phones load this page, so it never imports the editor. The session id is in ?s=,
 * see Editor.tsx. With ?table it is the Player view the GM opens on the table screen: the map as
 * the players see it, with no token of its own.
 */
export default function Join()
{
    const [search] = useSearchParams();
    const prerendered = usePrerendered();
    const session = search.get('s');
    const table = search.has('table');
    const title = table ? 'Player view' : 'Join';
    // The prerendered page cannot see the address, so it waits rather than asking for a scan.
    const waiting = session || prerendered;
    const loaded = useModule(loadPlayer, Boolean(session && convexUrl));

    if (session && loaded)
    {
        return (
            <Shell title={title} preview={invite}>
                <loaded.PlayerView key={session} sessionId={session} table={table} />
            </Shell>
        );
    }

    return (
        <Shell title={title} preview={invite}>
            <main className="ttrpg-placeholder">
                <img src={mark} alt="" className="ttrpg-mark" />
                <h1>Join a session</h1>
                {waiting ? <Loading>Connecting</Loading> : <p>Scan the QR code on the table to join.</p>}
            </main>
        </Shell>
    );
}
