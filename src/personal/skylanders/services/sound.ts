import { useSyncExternalStore } from 'react';

import { stopVoice } from './voice';

/* The page's own little sounds, and whether it makes any. */

const storageKey = 'skylanders-sound';
const listeners = new Set<() => void>();
let context: AudioContext | undefined;
let on: boolean | undefined;

function read(): boolean
{
    if (on === undefined)
    {
        try
        {
            on = localStorage.getItem(storageKey) !== 'off';
        }
        catch
        {
            // Storage blocked, so it is on again every visit.
            on = true;
        }
    }

    return on;
}

function subscribe(listener: () => void): () => void
{
    listeners.add(listener);

    return () => listeners.delete(listener);
}

/** Whether sound is on, kept for the next visit. */
export function useSound(): boolean
{
    return useSyncExternalStore(subscribe, read, () => true);
}

export function setSound(next: boolean)
{
    on = next;

    if (!next)
        stopVoice();

    try
    {
        localStorage.setItem(storageKey, next ? 'on' : 'off');
    }
    catch
    {
        // Only lasts for this visit then.
    }

    listeners.forEach((listener) => listener());
}

/** Sound is on, and someone has used the page, before which browsers keep it quiet. */
export function mayPlay(): boolean
{
    return read() && navigator.userActivation?.hasBeenActive !== false;
}

/** A short note gliding from one pitch to another. */
function note(from: number, to: number, delay = 0)
{
    if (!mayPlay())
        return;

    context ??= new AudioContext();

    const start = context.currentTime + delay;
    const tone = context.createOscillator();
    const volume = context.createGain();

    tone.type = 'triangle';
    tone.frequency.setValueAtTime(from, start);
    tone.frequency.exponentialRampToValueAtTime(to, start + 0.09);
    volume.gain.setValueAtTime(0.12, start);
    volume.gain.exponentialRampToValueAtTime(0.001, start + 0.22);
    tone.connect(volume).connect(context.destination);
    tone.start(start);
    tone.stop(start + 0.24);
}

export function pickSound()
{
    note(420, 840);
}

/** The thump of a figure on the portal, deeper for a Giant. */
export function landSound(giant: boolean, delay: number)
{
    note(giant ? 95 : 160, giant ? 45 : 90, delay);
}
