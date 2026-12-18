import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
/** What could not be saved, so it holds until the page reloads even when storage is blocked. */
const unsaved = new Map<string, string>();

function subscribe(onChange: () => void): () => void
{
    listeners.add(onChange);
    // Another tab changing it changes this one too.
    window.addEventListener('storage', onChange);

    return () =>
    {
        listeners.delete(onChange);
        window.removeEventListener('storage', onChange);
    };
}

function read(key: string): string | null
{
    try
    {
        return unsaved.get(key) ?? localStorage.getItem(key);
    }
    catch
    {
        // Blocked storage: the fallback.
        return null;
    }
}

function write(key: string, value: string)
{
    try
    {
        localStorage.setItem(key, value);
    }
    catch
    {
        // Blocked or full storage.
        unsaved.set(key, value);
    }

    for (const listener of listeners)
        listener();

}

function parse<T>(text: string | null, fallback: T): T
{
    try
    {
        return text === null ? fallback : (JSON.parse(text) as T);
    }
    catch
    {
        // A broken value counts as none.
        return fallback;
    }
}

/**
 * State this browser remembers, like a folded card or paused music, so it is still so on the next
 * visit. The fallback until it was ever set, and while the page is prerendered.
 */
export function useStored<T>(key: string, fallback: T)
{
    const text = useSyncExternalStore(subscribe, () => read(key), () => null);

    return [parse(text, fallback), (value: T) => write(key, JSON.stringify(value))] as const;
}
