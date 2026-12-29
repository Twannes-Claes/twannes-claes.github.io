import { faVolumeHigh } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useState } from 'react';

import { playVoice, stopVoice, watchVoice } from '../services/voice';

interface VoiceButtonProps
{
    name: string;
    voice: string;
    catchphrase: string;
}

/** Says the figure's catchphrase, and stops it when pressed while talking. */
export function VoiceButton({ name, voice, catchphrase }: VoiceButtonProps)
{
    const [playing, setPlaying] = useState(false);

    useEffect(() => watchVoice((current) => setPlaying(current === voice)), [voice]);

    const toggle = () =>
    {
        if (playing)
            stopVoice();
        else
            playVoice(voice);

    };

    const label = catchphrase ? `${name} says "${catchphrase}"` : `Hear ${name}`;

    return (
        <button
            type="button"
            // The label is the styled .sky-tip from pieces.css, to the left over the card.
            className={`sky-card__voice sky-tip sky-tip--left${playing ? ' sky-card__voice--playing' : ''}`}
            onClick={toggle}
            aria-label={playing ? 'Stop' : label}
            aria-pressed={playing}
            data-tip={catchphrase ? `"${catchphrase}"` : `Hear ${name}`}
        >
            <FontAwesomeIcon icon={faVolumeHigh} />
            {/* Rings sent out while it talks. Elements, since ::after holds the label. */}
            {playing && (
                <>
                    <span className="sky-card__voice-ring" aria-hidden="true" />
                    <span className="sky-card__voice-ring" aria-hidden="true" />
                </>
            )}
        </button>
    );
}
