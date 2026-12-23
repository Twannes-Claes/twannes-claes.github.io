import { useSyncExternalStore } from 'react';

const noChange = () => () => undefined;

/**
 * Whether this is the prerendered page or the first render over it, which cannot use the address
 * yet: React throws the page away and starts over when that render differs from the HTML.
 */
export function usePrerendered(): boolean
{
    return useSyncExternalStore(noChange, () => false, () => true);
}
