import { useEffect, useRef } from 'react';

import { startWorld } from '../services/world';

/** The moving background of the whole page, see services/world.ts. */
export function World()
{
    const back = useRef<HTMLCanvasElement>(null);
    const front = useRef<HTMLCanvasElement>(null);

    useEffect(() => startWorld(back.current!, front.current!), []);

    return (
        <div className="sky-world" aria-hidden="true">
            <canvas ref={back} />
            <canvas ref={front} />
        </div>
    );
}
