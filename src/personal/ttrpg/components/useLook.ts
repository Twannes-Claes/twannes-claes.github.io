import { useSyncExternalStore } from 'react';

import { colourPattern, defaultAccent, paintAccent, paintTokens, tavrnAccent } from '../map/colours';

/*
 * How the app looks on this screen, dark or light, the style and the accent colour, picked by
 * each person for their own phone or screen and kept in their browser, never on the server. Shell.tsx
 * puts it on the app's root and the stylesheets do the rest. Changed in LookSettings.tsx.
 */

export type Theme = 'dark' | 'light';
/** Tavrn is the default. Another style is one more stylesheet beside styles/tavrn.css. */
export type Style = 'tavrn' | 'modern';

const themeKey = 'ttrpg-theme';
const styleKey = 'ttrpg-style';
const accentKey = 'ttrpg-accent';
/** What was picked this visit, so a pick holds even when storage is blocked. */
const picked: Record<string, string> = {};
const listeners = new Set<() => void>();

function subscribe(onChange: () => void): () => void
{
    listeners.add(onChange);
    // Another tab picking a look changes this one too.
    window.addEventListener('storage', onChange);

    return () =>
    {
        listeners.delete(onChange);
        window.removeEventListener('storage', onChange);
    };
}

function read(key: string): string | null
{
    if (key in picked)
        return picked[key];

    try
    {
        return localStorage.getItem(key);
    }
    catch
    {
        // Blocked storage: the default look.
        return null;
    }
}

function write(key: string, value: string)
{
    picked[key] = value;

    try
    {
        localStorage.setItem(key, value);
    }
    catch
    {
        // Blocked storage: the pick holds until the page reloads.
    }

    paintMap();
    listeners.forEach((listener) => listener());
}

function readTheme(): Theme
{
    return read(themeKey) === 'light' ? 'light' : 'dark';
}

function readStyle(): Style
{
    // Anything else a browser still holds, such as a style that is gone, is the default.
    return read(styleKey) === 'modern' ? 'modern' : 'tavrn';
}

/** Six-digit hex only, as map/colours.ts lifts it and adds see-through to it. */
function readColour(key: string, fallback: string): string
{
    const stored = read(key);

    return stored && colourPattern.test(stored) ? stored : fallback;
}

/** The style's own accent until someone picks one. */
const readAccent = () => readColour(accentKey, readStyle() === 'tavrn' ? tavrnAccent : defaultAccent);

function paintMap()
{
    paintAccent(readAccent());
    paintTokens(readStyle() === 'tavrn', readTheme() === 'light');
}

// The map draws with the picked look from its first frame, before any component renders.
if (typeof window !== 'undefined')
    paintMap();

/** This screen's theme, style and accent. The prerender has no storage, so it shows the default look. */
export function useLook()
{
    const theme = useSyncExternalStore(subscribe, readTheme, () => 'dark' as Theme);
    const style = useSyncExternalStore(subscribe, readStyle, () => 'tavrn' as Style);
    const accent = useSyncExternalStore(subscribe, readAccent, () => tavrnAccent);

    return {
        theme,
        style,
        accent,
        setTheme: (next: Theme) => write(themeKey, next),
        setStyle: (next: Style) => write(styleKey, next),
        setAccent: (next: string) => write(accentKey, next),
    };
}
