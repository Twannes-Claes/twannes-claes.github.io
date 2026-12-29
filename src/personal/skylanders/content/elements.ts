import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import {
    faBolt,
    faDroplet,
    faFire,
    faGear,
    faGem,
    faHandFist,
    faLeaf,
    faMoon,
    faMountain,
    faSkull,
    faStar,
    faSun,
    faWandSparkles,
    faWind,
} from '@fortawesome/free-solid-svg-icons';

import type { ItemKind } from '../types';

export interface Element
{
    name: string;
    color: string;
    /** For small spots, like the search list. */
    icon: IconDefinition;
    /** Its symbol from the games, for the medals, a path for wikiImage in cutouts.ts. */
    symbol?: string;
}

/** In the order the games list them, which is also the order of the filters. */
export const elements: Element[] = [
    { name: 'Magic', color: '#b05cf0', icon: faWandSparkles, symbol: '7/72/MagicSymbolSkylanders.png' },
    { name: 'Tech', color: '#f39a1f', icon: faGear, symbol: 'd/d7/TechSymbolSkylanders.png' },
    { name: 'Water', color: '#2f93f0', icon: faDroplet, symbol: '4/4f/WaterSymbolSkylanders.png' },
    { name: 'Fire', color: '#f0472d', icon: faFire, symbol: '9/9c/FireSymbolSkylanders.png' },
    { name: 'Earth', color: '#b07a3c', icon: faMountain, symbol: 'f/f8/EarthSymbolSkylanders.png' },
    { name: 'Air', color: '#7fd8f7', icon: faWind, symbol: 'f/f3/AirSymbolSkylanders.png' },
    { name: 'Life', color: '#63c93c', icon: faLeaf, symbol: 'e/ee/LifeSymbolSkylanders.png' },
    { name: 'Undead', color: '#9aa0bd', icon: faSkull, symbol: '1/18/UndeadSymbolSkylanders.png' },
    { name: 'Light', color: '#ffd84a', icon: faSun, symbol: 'c/cd/LightSymbolSkylanders.png' },
    { name: 'Dark', color: '#6b53a3', icon: faMoon, symbol: '9/98/DarkSymbolSkylanders.png' },
    { name: 'Kaos', color: '#e0369a', icon: faBolt, symbol: 'd/dc/KaosSymbolSkylanders.png' },
];

/** For figures the wiki gives no element, and all of them in the filters. Gold. */
export const unknownElement: Element = { name: '', color: '#f5c542', icon: faStar };

/**
 * Giants are a size class, not an element, and still have an element of their own. They get a
 * filter like an element's.
 */
export const giant: Element = { name: 'Giants', color: '#5ee0b0', icon: faHandFist };

/**
 * Magic items and adventure packs have no element. They share one copper look instead, with a
 * filter like an element's.
 */
export const magicItem: Element = { name: 'Items', color: '#e07b53', icon: faGem };

/** The element's look, or the items' one for a magic item or adventure pack. */
export function elementFor(name: string, item?: ItemKind): Element
{
    if (item)
        return magicItem;

    return elements.find((element) => element.name === name) ?? unknownElement;
}
