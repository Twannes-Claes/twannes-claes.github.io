import { useEffect, useRef, useState } from 'react';

import type { CutOut } from '../types';

import { pictureSrc } from '../services/config';
import { readCutOut, toAvatar } from '../services/images';
import { notify } from '../services/notify';

interface Made
{
    blob: Blob;
    cutOut: CutOut | null;
}

interface Picked
{
    file: File;
    blob: Blob;
    /** The finished picture's address on this screen. */
    src: string;
}

/** A token's picture being changed: a new one picked, cut and shown before it is saved, or how far it sticks out. */
export function usePicture({ avatar, cutOut: saved }: { avatar?: string; cutOut?: CutOut } = {})
{
    const [picked, setPicked] = useState<Picked | null>(null);
    const [cutOut, setCutOut] = useState<CutOut | null>(saved ?? null);
    const [moved, setMoved] = useState(false);
    const making = useRef<Promise<Made | null>>(Promise.resolve(null));
    const src = picked?.src;
    const unread = avatar !== undefined && !saved && !picked;

    useEffect(() => () =>
    {
        if (src)
            URL.revokeObjectURL(src);

    }, [src]);

    // One saved before its figure was, so whether it can stick out is read from the picture itself.
    useEffect(() =>
    {
        if (!unread)
            return;

        let stale = false;

        fetch(pictureSrc(avatar))
            .then((answer) => answer.blob())
            .then(readCutOut)
            .then(
                (found) => stale || setCutOut((current) => current ?? found),
                // Left without the switch, the picture itself is fine.
                () => undefined,
            );

        return () =>
        {
            stale = true;
        };
    }, [avatar, unread]);

    /** Back to the picture it has. */
    const clear = () =>
    {
        making.current = Promise.resolve(null);
        setPicked(null);
        setCutOut(saved ?? null);
        setMoved(false);
    };

    const pick = (file: File | undefined) =>
    {
        if (!file)
            return;

        const made = toAvatar(file).catch(() => null);

        making.current = made;
        void made.then((picture) =>
        {
            // Another one picked meanwhile wins.
            if (making.current !== made)
                return;

            if (!picture)
            {
                clear();
                notify('That picture could not be read. Pick another one.');

                return;
            }

            setPicked({ file, blob: picture.blob, src: URL.createObjectURL(picture.blob) });
            setCutOut(picture.cutOut);
        });
    };

    return {
        picked,
        pick,
        clear,
        /** What to show: the one picked, or the one it has. */
        src: src ?? avatar,
        /** The figure in it, or null when it cannot stick out. */
        cutOut,
        stickOut: (out: number) =>
        {
            if (!cutOut)
                return;

            setCutOut({ ...cutOut, out });
            setMoved(true);
        },
        /** What to save when only how far it sticks out changed, without a new picture. */
        changed: !picked && moved && cutOut ? cutOut : undefined,
        /** What to upload, once it is ready, or null without a new picture. */
        ready: () => making.current.then((made) => made && (made.blob === picked?.blob ? { ...made, cutOut } : made)),
    };
}

export type TokenPicture = ReturnType<typeof usePicture>;
