import { useEffect, useRef, useState } from 'react';

import type { CutOut } from '../types';

import { shifted, type Placing } from '../map/placing';
import { pictureSrc } from '../services/config';
import { readCutOut, toAvatar, type Avatar } from '../services/images';
import { notify } from '../services/notify';

type Made = Pick<Avatar, 'blob' | 'cutOut'>;

interface Picked
{
    file: File;
    blob: Blob;
    /** The finished picture's address on this screen. */
    src: string;
}

/** A picture just picked, waiting to be placed in its token. */
interface Asked
{
    file: File;
    /** Cut to its middle, for when it is not moved. */
    made: Avatar;
    src: string;
    placing: Placing;
}

/** A token's picture being changed: a new one picked, cut and shown before it is saved, or how far it sticks out. */
export function usePicture({ avatar, cutOut: saved }: { avatar?: string; cutOut?: CutOut } = {})
{
    const [picked, setPicked] = useState<Picked | null>(null);
    const [cutOut, setCutOut] = useState<CutOut | null>(saved ?? null);
    const [moved, setMoved] = useState(false);
    const [asked, setAsked] = useState<Asked | null>(null);
    const making = useRef<Promise<Made | null>>(Promise.resolve(null));
    const src = picked?.src;
    const askedSrc = asked?.src;
    const unread = avatar !== undefined && !saved && !picked;

    useEffect(() => () =>
    {
        if (src)
            URL.revokeObjectURL(src);

    }, [src]);

    useEffect(() => () =>
    {
        if (askedSrc)
            URL.revokeObjectURL(askedSrc);

    }, [askedSrc]);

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
        setAsked(null);
        setMoved(false);
    };

    const finish = (file: File, { blob, cutOut: figure }: Avatar) =>
    {
        setPicked({ file, blob, src: URL.createObjectURL(blob) });
        setCutOut(figure);
    };

    /** Cuts a picture, and hands it on once it is ready. */
    const cut = (file: File, onCut: (picture: Avatar) => void, placing?: Placing) =>
    {
        const made = toAvatar(file, placing).catch(() => null);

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

            onCut(picture);
        });
    };

    const pick = (file: File | undefined) =>
    {
        if (!file)
            return;

        cut(file, (made) =>
        {
            if (made.placing)
                setAsked({ file, made, src: URL.createObjectURL(file), placing: made.placing });
            else
                finish(file, made);

        });
    };

    const placer = asked && {
        src: asked.src,
        placing: asked.placing,
        /** Drags or zooms it. */
        move: (change: Parameters<typeof shifted>[1]) => setAsked((current) => current && { ...current, placing: shifted(current.placing, change) }),
        use: () =>
        {
            const { file, made, placing } = asked;

            setAsked(null);

            if (placing === made.placing)
                finish(file, made);
            else
                cut(file, (picture) => finish(file, picture), placing);

        },
        /** Back to the picture from before. */
        cancel: () =>
        {
            making.current = Promise.resolve(picked && { blob: picked.blob, cutOut });
            setAsked(null);
        },
    };

    return {
        picked,
        pick,
        clear,
        /** What to show: the one picked, or the one it has. */
        src: src ?? avatar,
        /** The figure in it, or null when it cannot stick out. */
        cutOut,
        /** While a new picture is being placed. */
        placer,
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
export type Placer = NonNullable<TokenPicture['placer']>;
