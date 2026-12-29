/*
 * Plays the catchphrase recordings from the wiki, see services/wiki.ts. One at a time, so adding
 * a figure or pressing a speaker while another is talking stops the first.
 */

/** One for everything, as an iPhone only lets an element talk on its own once a tap made it play. */
let audio: HTMLAudioElement | undefined;
/** Goes up with every line, so an earlier one that ends late does not count. */
let turn = 0;
const listeners = new Set<(playing: string | null) => void>();

/** A moment of nothing, to play on a tap. */
const silence =
    'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA==';

function announce(playing: string | null)
{
    for (const listener of listeners)
        listener(playing);

}

/** Call this on a tap that a voice will follow on its own, see above. */
export function readyVoice()
{
    if (audio)
        return;

    audio = new Audio(silence);
    audio.play().catch(() => {});
}

/** Stops whatever is playing and says this line instead. */
export function playVoice(url: string)
{
    if (!url)
        return;

    const mine = ++turn;

    const done = () =>
    {
        if (turn === mine)
            announce(null);

    };

    audio ??= new Audio();
    audio.src = url;
    audio.volume = 0.85;
    audio.onended = done;
    announce(url);
    // A browser that blocks sound until the page is used just stays quiet, as does a broken file.
    audio.play().catch(done);
}

export function stopVoice()
{
    turn++;
    audio?.pause();
    announce(null);
}

/** Tells a speaker button which recording is playing, so it can show it is talking. */
export function watchVoice(listener: (playing: string | null) => void): () => void
{
    listeners.add(listener);

    return () => listeners.delete(listener);
}
