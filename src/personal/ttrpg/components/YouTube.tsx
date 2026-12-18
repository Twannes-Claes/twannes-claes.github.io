import { useEffect, useEffectEvent, useRef, useState } from 'react';

import { notify } from '../services/notify';

/** The few calls of the YouTube IFrame API used here, see developers.google.com/youtube. */
interface YouTubePlayer
{
    loadVideoById: (video: { videoId: string; startSeconds: number }) => void;
    cueVideoById: (video: { videoId: string; startSeconds: number }) => void;
    getCurrentTime: () => number;
    getPlayerState: () => number;
    playVideo: () => void;
    pauseVideo: () => void;
    stopVideo: () => void;
    seekTo: (seconds: number) => void;
    setVolume: (volume: number) => void;
    mute: () => void;
    unMute: () => void;
    destroy: () => void;
}

interface YouTubeApi
{
    Player: new (
        element: HTMLElement,
        options: {
            width: string;
            height: string;
            playerVars: Record<string, number>;
            events: {
                onReady: () => void;
                onStateChange: (event: { data: number }) => void;
                onAutoplayBlocked: () => void;
                onError: () => void;
            };
        },
    ) => YouTubePlayer;
}

declare global
{
    interface Window
    {
        YT?: YouTubeApi;
        onYouTubeIframeAPIReady?: () => void;
    }
}

let youTube: Promise<YouTubeApi> | null = null;

/** Loads the IFrame API once, for the first player. A failed load is tried again. */
function loadYouTube(): Promise<YouTubeApi>
{
    youTube ??= new Promise((resolve, reject) =>
    {
        // Loaded already, by this page before a reload of this module, and it only calls back once.
        if (window.YT?.Player)
        {
            resolve(window.YT);

            return;
        }

        window.onYouTubeIframeAPIReady = () => resolve(window.YT as YouTubeApi);

        const script = document.createElement('script');

        script.src = 'https://www.youtube.com/iframe_api';
        script.onerror = () =>
        {
            youTube = null;
            script.remove();
            reject(new Error('YouTube did not load.'));
        };

        document.head.append(script);
    });

    return youTube;
}

const ended = 0;
const playing = 1;
const paused = 2;

/** Longer than the pause YouTube reports while it changes videos or jumps through one. */
const pausedFor = 700;

interface YouTubeProps
{
    /** The video in it, or null for none. */
    video: string | null;
    /** Whether a video carries on where it was after none, rather than start over. */
    keepsPlace?: boolean;
    /** Whether it should play, rather than wait where it is. */
    on: boolean;
    loop: boolean;
    /** Goes up by one to start the video over. */
    restarts?: number;
    /** Out of 100. */
    volume: number;
    muted: boolean;
    /** It was played or paused on the video itself, or it ended or could not play. */
    onPlaying?: (playing: boolean) => void;
    className: string;
}

/**
 * A YouTube player that follows its props, see MusicPanel.tsx. Switching back to a video carries on
 * where it was left.
 */
export function YouTube({ video, keepsPlace = false, on, loop, restarts = 0, volume, muted, onPlaying, className }: YouTubeProps)
{
    const host = useRef<HTMLDivElement>(null);
    /** Null until it is ready, as YouTube only gives it its calls, like setVolume, by then. */
    const player = useRef<YouTubePlayer | null>(null);
    const [ready, setReady] = useState(false);
    /** Whether the browser refused to start sound before a press on the page. */
    const [blocked, setBlocked] = useState(false);
    const left = useRef(new Map<string, number>());
    const loaded = useRef<string | null>(null);
    const timer = useRef(0);

    const failed = useEffectEvent(() => notify('YouTube did not load. Check the connection and try again.'));

    const changed = useEffectEvent((state: number) =>
    {
        window.clearTimeout(timer.current);

        if (state === ended && loop)
        {
            player.current?.seekTo(0);
            player.current?.playVideo();
        }
        else if (state === ended)
            onPlaying?.(false);
        else if (state === paused)
            timer.current = window.setTimeout(() => onPlaying?.(false), pausedFor);
        else if (state === playing)
        {
            setBlocked(false);
            onPlaying?.(true);
        }
    });

    const refused = useEffectEvent(() =>
    {
        setBlocked(true);
        notify('Click anywhere to start the music.');
    });

    const broken = useEffectEvent(() =>
    {
        notify('YouTube could not play that link.');
        onPlaying?.(false);
    });

    const follow = useEffectEvent(() =>
    {
        const now = player.current;

        if (!now)
            return;

        if (video === loaded.current)
        {
            const over = now.getPlayerState() === ended;

            // One that ended starts over, and is left alone until then.
            if (video && on && over)
                now.seekTo(0);

            if (video && on)
                now.playVideo();
            else if (video && !over)
                now.pauseVideo();

            return;
        }

        if (loaded.current && (video || keepsPlace) && now.getPlayerState() !== ended)
            left.current.set(loaded.current, now.getCurrentTime());
        else if (loaded.current)
            left.current.delete(loaded.current);

        loaded.current = video;

        if (!video)
        {
            now.stopVideo();

            return;
        }

        const from = { videoId: video, startSeconds: left.current.get(video) ?? 0 };

        if (on)
            now.loadVideoById(from);
        else
            now.cueVideoById(from);

    });

    const restart = useEffectEvent(() =>
    {
        if (ready && restarts > 0)
            player.current?.seekTo(0);

    });

    useEffect(() =>
    {
        let gone = false;
        let made: YouTubePlayer | null = null;
        // The API swaps the element it is given for its iframe, so it gets one React does not own.
        const slot = document.createElement('div');

        const start = () =>
        {
            player.current = made;
            setReady(true);
        };

        host.current?.append(slot);

        loadYouTube()
            .then((api) =>
            {
                if (gone)
                    return;

                made = new api.Player(slot, {
                    width: '100%',
                    height: '100%',
                    playerVars: { playsinline: 1, rel: 0 },
                    events: { onReady: start, onStateChange: (event) => changed(event.data), onAutoplayBlocked: () => refused(), onError: () => broken() },
                });
            })
            .catch(failed);

        return () =>
        {
            gone = true;
            window.clearTimeout(timer.current);
            made?.destroy();
            // A hot reload keeps the state and runs this again, with a new player to wait for.
            player.current = null;
            loaded.current = null;
            setReady(false);
        };
    }, []);

    useEffect(() =>
    {
        if (ready)
            player.current?.setVolume(volume);

    }, [ready, volume]);

    useEffect(() =>
    {
        if (!ready)
            return;

        if (muted)
            player.current?.mute();
        else
            player.current?.unMute();

    }, [ready, muted]);

    useEffect(() =>
    {
        if (ready)
            follow();

    }, [ready, video, on]);

    useEffect(() => restart(), [restarts]);

    // The browser lets sound start once the page is pressed.
    useEffect(() =>
    {
        if (!blocked || !on)
            return;

        const start = () =>
        {
            setBlocked(false);
            player.current?.playVideo();
        };

        window.addEventListener('pointerup', start, true);
        window.addEventListener('keydown', start, true);

        return () =>
        {
            window.removeEventListener('pointerup', start, true);
            window.removeEventListener('keydown', start, true);
        };
    }, [blocked, on]);

    return <div ref={host} className={className} />;
}
