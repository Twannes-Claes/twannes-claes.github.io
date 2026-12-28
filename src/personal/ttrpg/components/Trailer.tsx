import { faFilm, faPlay, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useRef, useState } from 'react';

import { RowLabel } from './SettingGroup';

/** From youtube-nocookie.com, which sets no cookies until it plays. */
const video = 'https://www.youtube-nocookie.com/embed/pbomM-Dzvwo?autoplay=1&playsinline=1&rel=0';

/**
 * The trailer as a row of the home page, which plays it in a dialog. Nothing comes from YouTube
 * before that press.
 */
export function Trailer()
{
    const dialog = useRef<HTMLDialogElement>(null);
    const [playing, setPlaying] = useState(false);

    const play = () =>
    {
        dialog.current?.showModal();
        setPlaying(true);
    };

    const close = () => dialog.current?.close();

    return (
        <div>
            <button type="button" className="ttrpg-group__row ttrpg-group__row--action" onClick={play}>
                <RowLabel label="Watch the trailer" icon={faFilm} hint="See what Tavrn does." />
                <span className="ttrpg-trailer__still">
                    <FontAwesomeIcon icon={faPlay} />
                </span>
            </button>
            {/* Stays on the page while shut: moved to fade out, as Shell.tsx does, the video would start over. */}
            <dialog
                ref={dialog}
                className="ttrpg-confirm ttrpg-trailer"
                aria-label="Trailer"
                onClose={() => setPlaying(false)}
                onClick={(event) =>
                {
                    if (event.target === event.currentTarget)
                        close();
                }}
            >
                <div className="ttrpg-confirm__card">
                    <header className="ttrpg-popover__header">
                        <h2>Trailer</h2>
                        <button type="button" className="ttrpg-icon-button ttrpg-icon-button--small" aria-label="Close" title="Close (Esc)" onClick={close}>
                            <FontAwesomeIcon icon={faXmark} />
                        </button>
                    </header>
                    <div className="ttrpg-trailer__video">
                        {playing && <iframe src={video} aria-label="Tavrn trailer" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen />}
                    </div>
                </div>
            </dialog>
        </div>
    );
}
