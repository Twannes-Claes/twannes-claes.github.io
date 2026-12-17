import { faCompress, faExpand } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';

import { useFullscreen } from './useScreen';

/**
 * Full screen, in the bottom right corner of every play screen with a map. Rendered after the
 * dock, the tab bar and the tray, which it steps above in styles/ttrpg.css, because a CSS anchor
 * must come before what it places.
 */
export function FullscreenCorner({ hidden }: { hidden: boolean })
{
    const { fullscreen, toggle } = useFullscreen();
    const label = fullscreen ? 'Leave full screen' : 'Full screen';

    return (
        <div className={`ttrpg-panel ttrpg-corner${hidden ? ' ttrpg-hidden' : ''}`}>
            <button type="button" className="ttrpg-segment" aria-label={label} title={label} onClick={toggle}>
                <FontAwesomeIcon icon={fullscreen ? faCompress : faExpand} />
            </button>
        </div>
    );
}
