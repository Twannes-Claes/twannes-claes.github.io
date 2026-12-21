import { faCircleHalfStroke, faFeatherPointed, faPalette } from '@fortawesome/free-solid-svg-icons';

import { ringColours, tavrnAccent } from '../map/colours';

import { RingPicker } from './RingPicker';
import { SettingRow } from './SettingGroup';
import { useLook } from './useLook';

/** This screen's look, see useLook.ts: rows of a card in the gear and on the home page. */
export function LookSettings()
{
    const look = useLook();

    return (
        <>
            <SettingRow label="Theme" icon={faCircleHalfStroke}>
                <div className="ttrpg-settings__choices">
                    <button type="button" className="ttrpg-segment" aria-pressed={look.theme === 'dark'} onClick={() => look.setTheme('dark')}>
                        Dark
                    </button>
                    <button type="button" className="ttrpg-segment" aria-pressed={look.theme === 'light'} onClick={() => look.setTheme('light')}>
                        Light
                    </button>
                </div>
            </SettingRow>
            <SettingRow label="Style" icon={faFeatherPointed}>
                <div className="ttrpg-settings__choices">
                    <button type="button" className="ttrpg-segment" aria-pressed={look.style === 'tavrn'} onClick={() => look.setStyle('tavrn')}>
                        Tavrn
                    </button>
                    <button type="button" className="ttrpg-segment" aria-pressed={look.style === 'modern'} onClick={() => look.setStyle('modern')}>
                        Modern
                    </button>
                </div>
            </SettingRow>
            <SettingRow label="Accent colour" icon={faPalette} stacked>
                <RingPicker value={look.accent} onChange={look.setAccent} label="Accent colour" colours={[tavrnAccent, ...ringColours]} />
            </SettingRow>
        </>
    );
}
