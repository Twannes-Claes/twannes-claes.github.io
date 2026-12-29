import { faPause, faPlay, faVolumeHigh } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';

import type { Project } from '../content/types';

import { TiltButton } from '../../shared/components/TiltButton';
import { useMediaQuery } from '../../shared/hooks/useMediaQuery';
import { usePictureTransition } from '../hooks/usePictureTransition';

const YOUTUBE = 'https://www.youtube-nocookie.com';

function subscribeToLoad(onChange: () => void)
{
    window.addEventListener('load', onChange);

    return () => window.removeEventListener('load', onChange);
}

const isLoaded = () => document.readyState === 'complete';
const isLoadedServer = () => false;

interface YouTubePlayerProps
{
    /** The video's address in the player, with its options. */
    src: string;
    title: string;
}

/** The YouTube player is black until its video runs, so it only fades in over the picture then. */
function YouTubePlayer({ src, title }: YouTubePlayerProps)
{
    const frame = useRef<HTMLIFrameElement>(null);
    const [visible, setVisible] = useState(false);

    useEffect(() =>
    {
        const onMessage = ({ origin, source, data }: MessageEvent) =>
        {
            if (origin === YOUTUBE && source === frame.current?.contentWindow && /"playerState":1\b/.test(data))
                setVisible(true);

        };

        window.addEventListener('message', onMessage);

        return () => window.removeEventListener('message', onMessage);
    }, []);

    const onLoad = () =>
    {
        // Asks the player to report its state, which it keeps to itself otherwise.
        frame.current?.contentWindow?.postMessage('{"event":"listening"}', YOUTUBE);

        // Shown anyway after a while, so a browser that blocks autoplay still gets the play button.
        setTimeout(() => setVisible(true), 4000);
    };

    return (
        <iframe
            ref={frame}
            title={title}
            src={src}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
            onLoad={onLoad}
            className={`absolute inset-0 h-full w-full border-0 transition-opacity duration-300 ${visible ? '' : 'opacity-0'}`}
        />
    );
}

/**
 * The big clip or picture on top of a project. Only the still picture is prerendered. What moves
 * starts after the page has loaded, so it never holds up the first paint.
 */
export function ProjectClip({ project }: { project: Project })
{
    const loaded = useSyncExternalStore(subscribeToLoad, isLoaded, isLoadedServer);
    const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
    const pictureTransition = usePictureTransition(project.slug);
    const video = useRef<HTMLVideoElement>(null);
    const [playing, setPlaying] = useState(false);
    const [watching, setWatching] = useState(false);

    const { picture, footage, fullVideo, youtubeId, start = 0 } = project.clip;
    const { title } = project;
    const watchUrl = fullVideo ?? (youtubeId && `https://youtu.be/${youtubeId}`);
    const autoplaysYouTube = loaded && !footage && !reducedMotion && !watching;

    const toggle = () =>
    {
        if (playing)
            video.current?.pause();
        else
            video.current?.play();

    };

    const watch = (event: MouseEvent) =>
    {
        event.preventDefault();
        setWatching(true);
    };

    // Kept low enough that the title and line still show under it on a laptop.
    const size = footage || youtubeId
        ? 'aspect-video max-w-[calc(55svh*16/9)]'
        : 'aspect-3/2 max-w-[calc(55svh*3/2)]';

    return (
        <div className={`accent-slab mx-auto w-full ${size}`}>
            <div className="project-picture gallery-img h-full" style={pictureTransition}>
                {/* Stays under the video, so there is a picture while it loads or if it is gone. */}
                <img src={picture} alt="" fetchPriority="high" className="h-full object-cover" />

                {footage && loaded && !watching && (
                    <video
                        ref={video}
                        src={footage}
                        autoPlay={!reducedMotion}
                        muted
                        loop
                        playsInline
                        aria-hidden
                        onPlay={() => setPlaying(true)}
                        onPause={() => setPlaying(false)}
                        className="absolute inset-0 h-full w-full object-cover"
                    />
                )}

                {/* YouTube only loops a single video when it is also its own playlist. */}
                {youtubeId && autoplaysYouTube && (
                    <YouTubePlayer
                        title={`${title} video`}
                        src={`${YOUTUBE}/embed/${youtubeId}?autoplay=1&mute=1&loop=1&playlist=${youtubeId}&start=${start}&playsinline=1&rel=0&enablejsapi=1`}
                    />
                )}
                {fullVideo && watching && (
                    <video
                        src={fullVideo}
                        autoPlay
                        controls
                        playsInline
                        aria-label={`${title} video`}
                        className="absolute inset-0 h-full w-full"
                    />
                )}
                {youtubeId && watching && (
                    <YouTubePlayer
                        title={`${title} video`}
                        src={`${YOUTUBE}/embed/${youtubeId}?autoplay=1&playsinline=1&rel=0&enablejsapi=1`}
                    />
                )}
            </div>

            {watchUrl && !watching && !autoplaysYouTube && (
                <TiltButton className="clip-button absolute! bottom-4 left-4 z-1 max-[768px]:bottom-2 max-[768px]:left-2">
                    {/* A plain link without JavaScript. */}
                    <a href={watchUrl} onClick={watch}>
                        <FontAwesomeIcon icon={faVolumeHigh} />
                        Watch the video
                    </a>
                </TiltButton>
            )}

            {footage && loaded && !watching && (
                <TiltButton className="clip-button button--icon absolute! right-4 bottom-4 z-1 max-[768px]:right-2 max-[768px]:bottom-2" magnitude={12}>
                    <button
                        type="button"
                        aria-label={playing ? 'Pause clip' : 'Play clip'}
                        onClick={toggle}
                    >
                        <FontAwesomeIcon icon={playing ? faPause : faPlay} />
                    </button>
                </TiltButton>
            )}
        </div>
    );
}
