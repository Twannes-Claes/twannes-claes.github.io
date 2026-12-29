import { useEffect } from 'react';

interface PictureProps {
    /** Empty when the wiki has no picture. */
    src: string;
    alt?: string;
    loading?: 'lazy';
    /** The picture has arrived, or there is none to wait for. */
    onReady?: () => void;
}

function Placeholder({ onReady }: Pick<PictureProps, 'onReady'>)
{
    useEffect(() => onReady?.(), [onReady]);

    return <span className="sky-card__placeholder">?</span>;
}

/** A picture from the wiki, or a question mark without one. */
export function Picture({ src, alt = '', loading, onReady }: PictureProps)
{
    if (!src)
        return <Placeholder onReady={onReady} />;

    return (
        <img
            src={src}
            alt={alt}
            loading={loading}
            referrerPolicy="no-referrer"
            draggable={false}
            onLoad={onReady}
            onError={onReady}
        />
    );
}
