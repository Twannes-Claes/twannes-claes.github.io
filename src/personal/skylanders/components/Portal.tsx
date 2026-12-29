import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { cutoutOf, wikiImage } from '../content/cutouts';
import { elements } from '../content/elements';
import { startLight } from '../entrance/light';
import { landOn, showWorld } from '../services/world';

import { useTurns } from './useTurns';

interface PortalProps {
    /** How bright it shines, 0 to 1. */
    charge: number;
    /** Shakes as it appears. */
    failed: boolean;
}

/** One figure of every element, and how far the green lamps on the photo turn to get its colour. */
const visitors = [
    { title: 'Spyro', element: 'Magic', lamps: 175 },
    { title: 'Eruptor', element: 'Fire', lamps: 285 },
    { title: 'Gill Grunt', element: 'Water', lamps: 125 },
    { title: 'Stealth Elf', element: 'Life', lamps: 30 },
    { title: 'Trigger Happy', element: 'Tech', lamps: 310 },
    { title: 'Chop Chop', element: 'Undead', lamps: 140 },
];

function rgb(name: string): number[]
{
    const { color } = elements.find((element) => element.name === name)!;

    return [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
}

const colours = visitors.map(({ element }) => rgb(element));

/**
 * The real Portal of Power that came with the games, with light bursting out. Figures take turns on
 * it, and like the toy it lights up in the colour of the one that lands, along with the world.
 */
export function Portal({ charge, failed }: PortalProps)
{
    const { shown } = useTurns(visitors.length);
    /** The visitor that has its picture and came down. */
    const [landed, setLanded] = useState(-1);
    const box = useRef<HTMLDivElement>(null);
    const canvas = useRef<HTMLCanvasElement>(null);
    const goal = useRef(charge);
    const colour = useRef<number[]>(undefined);
    const power = useRef(0);
    const { title, lamps } = visitors[shown];

    useEffect(() =>
    {
        goal.current = charge;
    }, [charge]);

    useEffect(() =>
    {
        const portal = box.current!;
        const light = canvas.current!;

        // Comes on from dark, also after a wrong password, as it is mounted again then.
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches)
            power.current = 0.8;

        return startLight(light, () =>
        {
            power.current += (0.7 + goal.current * 0.5 - power.current) * 0.045;

            // Where the white plate is on the picture.
            return {
                x: light.clientWidth / 2,
                y: -light.offsetTop + portal.clientHeight * 0.27,
                width: portal.clientWidth * 0.27,
                height: portal.clientWidth * 0.062,
                power: power.current,
                colour: colour.current,
            };
        });
    }, []);

    const land = () =>
    {
        colour.current = colours[shown];
        // A flash as it touches down.
        power.current = 1.6;
        setLanded(shown);
        showWorld(visitors[shown].element);
        landOn(1 - box.current!.getBoundingClientRect().bottom / window.innerHeight, 0);
    };

    return (
        <div
            ref={box}
            className={`sky-portal${failed ? ' sky-portal--error' : ''}`}
            style={{ '--lamps': `${landed < 0 ? 110 : lamps}deg` } as CSSProperties}
            aria-hidden="true"
        >
            <img
                className="sky-portal__stone"
                src={wikiImage('2/29/Portal-of-Power.jpg', 578)}
                alt=""
                referrerPolicy="no-referrer"
            />
            <canvas ref={canvas} />
            <img
                key={shown}
                className="sky-portal__visitor"
                data-in={landed === shown || undefined}
                src={wikiImage(cutoutOf(title), 480)}
                alt=""
                referrerPolicy="no-referrer"
                draggable={false}
                onLoad={land}
            />
        </div>
    );
}
