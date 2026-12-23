import { faCamera, faPaw, faTextHeight, faUpLong } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useId, useState, type CSSProperties } from 'react';

import type { CutOut, Token } from '../types';

import { inColour } from '../map/colours';
import { fitOut, outline, placed, tallest } from '../map/cutOut';
import { squareOf, type Placing } from '../map/placing';
import { pictureSrc } from '../services/config';

import { Slider } from './FogPanel';
import { Fold } from './Fold';
import { PicturePlacer } from './PicturePlacer';
import { SwitchRow } from './SettingGroup';
import type { TokenPicture } from './usePicture';

/** A picture sticking out of its token, around the hole, see map/cutOut.ts. */
function StandingPicture({ src, cutOut }: { src: string; cutOut: CutOut })
{
    const id = useId();
    const { middle, top, height } = placed(cutOut);
    // Wider than any picture that is this tall, so the height alone sizes it.
    const width = height * 40;

    return (
        <svg viewBox="-1 -1 2 2">
            <clipPath id={id}>
                <path d={outline} />
            </clipPath>
            <g clipPath={`url(#${id})`}>
                <image href={src} x={middle - width / 2} y={top} width={width} height={height} />
            </g>
        </svg>
    );
}

/** A whole picture behind the hole, so only the square it is placed in shows. */
function PlacedPicture({ src, placing }: { src: string; placing: Placing })
{
    const { left, top, side } = squareOf(placing);
    const share = (pixels: number) => `${(pixels / side) * 100}%`;

    return (
        <span className="ttrpg-face__placed">
            <img src={src} alt="" style={{ left: share(-left), top: share(-top), width: share(placing.width), height: share(placing.height) }} />
        </span>
    );
}

interface TokenFaceProps
{
    name: string;
    color: string;
    avatar?: string;
    cutOut?: CutOut;
    /** While a new picture is being placed, before it is cut. */
    placing?: Placing;
    small?: boolean;
}

/** A token as it looks on the map, see drawToken in map/render.ts: its picture, or its initial. */
export function TokenFace({ name, color, avatar, cutOut, placing, small }: TokenFaceProps)
{
    // Without a saved figure only the loaded picture says whether it sticks out, see bakedCutOut in
    // map/cutOut.ts.
    const [baked, setBaked] = useState(false);
    const src = avatar && pictureSrc(avatar);
    const standing = cutOut !== undefined && cutOut.out > 0;

    return (
        <span className={`ttrpg-face${small ? ' ttrpg-face--small' : ''}${baked && !cutOut ? ' ttrpg-face--out' : ''}`} style={{ '--ttrpg-ring': color } as CSSProperties} aria-hidden="true">
            {!src && name.charAt(0)}
            {src && placing && <PlacedPicture src={src} placing={placing} />}
            {src && standing && <StandingPicture src={src} cutOut={cutOut} />}
            {src && !placing && !standing && <img src={src} alt="" onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => setBaked(naturalHeight !== naturalWidth)} />}
        </span>
    );
}

/** A token's name in a row, in its ring colour. A companion has its player's, so a paw tells it apart. */
export function TokenName({ token }: { token: Token })
{
    return (
        <span className="ttrpg-row__who">
            <span className="ttrpg-row__name" style={inColour(token.color)}>{token.name}</span>
            {token.summonOf && <FontAwesomeIcon icon={faPaw} className="ttrpg-row__companion" title="Companion" />}
        </span>
    );
}

interface PictureProps
{
    name: string;
    color: string;
    picture: TokenPicture;
}

/** The token with its picture, and the pop-up that places a new one. */
export function PictureFace({ name, color, picture: { src, cutOut, placer } }: PictureProps)
{
    return (
        <>
            <TokenFace name={name} color={color} avatar={src} cutOut={cutOut ?? undefined} />
            {placer && <PicturePlacer color={color} placer={placer} />}
        </>
    );
}

/** Whether a token's picture sticks out of it and how far, greyed out for one that cannot. */
export function StickOutRow({ picture: { cutOut, stickOut } }: { picture: TokenPicture })
{
    const fit = cutOut ? fitOut(cutOut) : 1;
    // A wide figure starts lower, as all of it shows then.
    const lowest = Math.min(1, fit);
    const out = cutOut?.out || fit;

    return (
        <>
            <SwitchRow
                label="Stick out at the top"
                icon={faUpLong}
                hint="For a picture with a see-through background"
                on={cutOut !== null && cutOut.out > 0}
                disabled={!cutOut}
                onChange={(on) => stickOut(on ? fit : 0)}
            />
            <Fold open={cutOut !== null && cutOut.out > 0}>
                <Slider
                    label="How far"
                    icon={faTextHeight}
                    shown={`${Math.round(((out - lowest) / (tallest - lowest)) * 100)}%`}
                    value={out}
                    min={lowest}
                    max={tallest}
                    step={0.01}
                    onChange={stickOut}
                />
            </Fold>
        </>
    );
}

/** The token itself as the button that picks its picture, showing what was picked. */
export function PicturePicker({ name, color, picture }: PictureProps)
{
    return (
        <label className="ttrpg-piece-form__picture" title="Choose a picture">
            <PictureFace name={name} color={color} picture={picture} />
            <span className="ttrpg-piece-form__camera" aria-hidden="true">
                <FontAwesomeIcon icon={faCamera} />
            </span>
            <input
                type="file"
                accept="image/*"
                className="ttrpg-hidden-input"
                aria-label="Picture"
                onChange={(event) =>
                {
                    picture.pick(event.target.files?.[0]);
                    // So the same file can be picked again, for another companion.
                    event.target.value = '';
                }}
            />
        </label>
    );
}
