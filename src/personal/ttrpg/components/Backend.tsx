import { ConvexAuthProvider } from '@convex-dev/auth/react';
import type { ReactNode } from 'react';

import { client } from '../services/backend';
import { fromConvex } from '../services/notify';

import { Failsafe } from './Failsafe';

/**
 * Gives everything inside it Convex and the sign-in state. It also finishes a Discord
 * sign-in when the page opens with the ?code those send back.
 *
 * A live query that fails throws while rendering, which would take the whole page down. The
 * queries return null for what they expect, see convex/play.ts, so the failsafe is only for the
 * rest, like the deployment being down or an error in the page.
 */
export function Backend({ children }: { children: ReactNode })
{
    return (
        <Failsafe fallback={(error) => <Broken server={fromConvex(error)} />}>
            <ConvexAuthProvider client={client}>{children}</ConvexAuthProvider>
        </Failsafe>
    );
}

function Broken({ server }: { server: boolean })
{
    return (
        <main className="ttrpg-placeholder">
            <p>{server ? 'The server ran into a problem.' : 'Something on this page broke.'}</p>
            <p>
                <button type="button" className="ttrpg-button" onClick={() => window.location.reload()}>
                    Reload
                </button>
            </p>
        </main>
    );
}
