import { useEffect, useRef, useState } from 'react';

import { toAvatar } from '../services/images';
import { notify } from '../services/notify';

interface Picked
{
    file: File;
    /** The finished picture's address on this screen. */
    src: string;
    /** It has a see-through background, so it can stick out. */
    cutOut: boolean;
    out: boolean;
}

/** A token's picture being picked: cut, shrunk and shown before it is saved. */
export function usePicture()
{
    const [picked, setPicked] = useState<Picked | null>(null);
    const making = useRef<Promise<Blob | null>>(Promise.resolve(null));
    const src = picked?.src;

    useEffect(() => () =>
    {
        if (src)
            URL.revokeObjectURL(src);

    }, [src]);

    const clear = () =>
    {
        making.current = Promise.resolve(null);
        setPicked(null);
    };

    /** Gives whether it can stick out, or null when it cannot be read. */
    const make = (file: File, out: boolean): Promise<boolean | null> =>
    {
        const made = toAvatar(file, out);
        const blob = made.then((avatar) => avatar.blob, () => null);

        making.current = blob;

        return made.then(
            (avatar) =>
            {
                // Another one picked meanwhile wins.
                if (making.current === blob)
                    setPicked({ file, src: URL.createObjectURL(avatar.blob), cutOut: avatar.cutOut, out });

                return avatar.cutOut;
            },
            () =>
            {
                if (making.current === blob)
                    clear();

                notify('That picture could not be read. Pick another one.');

                return null;
            },
        );
    };

    return {
        picked,
        clear,
        pick: (file: File | undefined) => (file ? make(file, false) : Promise.resolve(null)),
        stickOut: (out: boolean) => picked && void make(picked.file, out),
        /** What to upload, once it is ready, or null without one. */
        blob: () => making.current,
    };
}

export type TokenPicture = ReturnType<typeof usePicture>;
