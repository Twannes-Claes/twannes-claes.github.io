import { useEffect, useEffectEvent, type RefObject } from 'react';

import { useMediaQuery } from '../../../shared/hooks/useMediaQuery';

/** Whether a field opens ready to type in. Not on a touch screen, where the keyboard would jump up. */
export const typesAtOnce = typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches;

/** Whether a finger is the main pointer, so hints name gestures rather than keys. */
export const useTouchScreen = () => useMediaQuery('(pointer: coarse)');

/** Whether the screen is a phone's, upright or on its side, as in the phone's layout in styles/ttrpg.css. */
export const usePhone = () => useMediaQuery('(width < 640px), (height < 480px)');

/** Whether a key went to a field, where it is text rather than a shortcut. */
export function typing(event: KeyboardEvent): boolean
{
    return (
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLSelectElement ||
        event.target instanceof HTMLTextAreaElement
    );
}

/**
 * Hears every key pressed on the page while active. The listener is added once and always calls
 * the latest handler, so a handler made fresh on each render does not add and remove it.
 */
export function useKeydown(handler: (event: KeyboardEvent) => void, active = true)
{
    const onKey = useEffectEvent(handler);

    useEffect(() =>
    {
        if (!active)
            return;

        const keydown = (event: KeyboardEvent) => onKey(event);

        window.addEventListener('keydown', keydown);

        return () => window.removeEventListener('keydown', keydown);
    }, [active]);
}

/**
 * Calls onClose on a press outside the element, for a panel or a drawer. A press on a button that
 * is open, which carries aria-expanded, does not count, so it can close what it opened itself, and
 * nor does one in the confirm dialog, like Remove on a player, or in a row's own menu. A player's bar swaps the panel itself,
 * and closing it on the way down would light Map up until the finger lifts.
 */
export function usePressOutside(element: RefObject<HTMLElement | null>, onClose: () => void, active = true)
{
    const pressed = useEffectEvent((event: MouseEvent) =>
    {
        const target = event.target instanceof Element ? event.target : null;

        if (target && !element.current?.contains(target) && !target.closest('[aria-expanded="true"], .ttrpg-tabbar--me, .ttrpg-item-menu, dialog'))
            onClose();

    });

    useEffect(() =>
    {
        if (!active)
            return;

        const press = (event: MouseEvent) => pressed(event);

        // A right click too, which puts a tool away on the map and should shut a drawer with it.
        document.addEventListener('pointerdown', press);
        document.addEventListener('contextmenu', press);

        return () =>
        {
            document.removeEventListener('pointerdown', press);
            document.removeEventListener('contextmenu', press);
        };
    }, [active]);
}
