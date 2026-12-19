import { faCamera, faUpLong } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState } from 'react';

import { pictureSrc } from '../services/config';

import { Fold } from './Fold';
import { SwitchRow } from './SettingGroup';
import type { TokenPicture } from './usePicture';

interface TokenFaceProps
{
    name: string;
    color: string;
    avatar?: string;
    small?: boolean;
}

/** A token as it looks on the map, see drawToken in map/render.ts: its picture, or its initial. */
export function TokenFace({ name, color, avatar, small }: TokenFaceProps)
{
    // Only the loaded picture says whether it sticks out, see toAvatar in services/images.ts.
    const [out, setOut] = useState(false);

    return (
        <span className={`ttrpg-face${small ? ' ttrpg-face--small' : ''}${out ? ' ttrpg-face--out' : ''}`} style={{ borderColor: color, backgroundColor: `color-mix(in srgb, ${color} 35%, #1e1d1f)` }} aria-hidden="true">
            {avatar ? <img src={pictureSrc(avatar)} alt="" onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => setOut(naturalHeight !== naturalWidth)} /> : name.charAt(0)}
        </span>
    );
}

/** Whether a picked picture sticks out of the token, only there for one that can. */
export function StickOutRow({ picture }: { picture: TokenPicture })
{
    return (
        <Fold open={picture.picked?.cutOut === true}>
            <SwitchRow label="Stick out at the top" icon={faUpLong} on={picture.picked?.out === true} onChange={picture.stickOut} />
        </Fold>
    );
}

interface PicturePickerProps
{
    name: string;
    color: string;
    avatar?: string;
    picture: TokenPicture;
}

/** The token itself as the button that picks its picture, showing what was picked. */
export function PicturePicker({ name, color, avatar, picture }: PicturePickerProps)
{
    return (
        <label className="ttrpg-piece-form__picture" title="Choose a picture">
            <TokenFace name={name} color={color} avatar={picture.picked?.src ?? avatar} />
            <span className="ttrpg-piece-form__camera" aria-hidden="true">
                <FontAwesomeIcon icon={faCamera} />
            </span>
            <input type="file" accept="image/*" className="ttrpg-hidden-input" aria-label="Picture" onChange={(event) => void picture.pick(event.target.files?.[0])} />
        </label>
    );
}
