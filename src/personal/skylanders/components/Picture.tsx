interface PictureProps
{
    /** Empty when the wiki has no picture. */
    src: string;
    alt?: string;
    loading?: 'lazy';
}

/** A picture from the wiki, or a question mark without one. */
export function Picture({ src, alt = '', loading }: PictureProps)
{
    if (!src)
        return <span className="sky-card__placeholder">?</span>;

    return <img src={src} alt={alt} loading={loading} referrerPolicy="no-referrer" />;
}
