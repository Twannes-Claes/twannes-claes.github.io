import type { Sound } from '../types';

import { maxSoundBytes, maxSoundSeconds, soundTypes } from '../content/limits';

import { pictureSrc } from './config';

/*
 * The GM's quick sounds, see Music in PLAN.md: checked here before one is kept, and played in this
 * tab only.
 */

/** How long a sound file plays, in seconds. Fails for one this browser cannot play. */
function lengthOf(file: File): Promise<number>
{
    const address = URL.createObjectURL(file);

    return new Promise<number>((resolve, reject) =>
    {
        const audio = new Audio();

        audio.onloadedmetadata = () => resolve(audio.duration);
        audio.onerror = () => reject(new Error(`${file.name} could not be played. Pick another file.`));
        audio.src = address;
    }).finally(() => URL.revokeObjectURL(address));
}

/** Fails with the message to show for a file that cannot be a quick sound. */
export async function checkSound(file: File)
{
    if (!soundTypes.includes(file.type))
        throw new Error(`${file.name} is not an MP3, M4A, OGG or WAV.`);

    if (file.size > maxSoundBytes)
        throw new Error(`${file.name} is over 2 MB.`);

    if ((await lengthOf(file)) > maxSoundSeconds)
        throw new Error(`${file.name} is longer than ${maxSoundSeconds} seconds.`);
}

/**
 * Plays a sound over the music and any sound still going, as loud as volume, out of 100. It loads on
 * the press.
 */
export function playSound(sound: Sound, volume: number): Promise<void>
{
    const audio = new Audio(pictureSrc(sound.src));

    audio.volume = volume / 100;

    return audio.play();
}
