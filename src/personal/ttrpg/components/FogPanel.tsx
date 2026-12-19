import { faClockRotateLeft, faCloud, faDoorOpen, faFeather, faHourglassHalf, faSmog, faWind } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { CSSProperties } from 'react';

import type { FogSettings } from '../types';

import { defaultFogSettings } from '../map/fog';

import { Popover } from './Popover';
import { RowLabel, type RowLabelProps } from './SettingGroup';

interface FogPanelProps
{
    settings: FogSettings;
    /** Every step of a slider, so the map shows it at once. */
    onChange: (settings: FogSettings) => void;
    /** When a slider is let go: saved, and sent to every screen. */
    onCommit: () => void;
    /** Back to the default look. */
    onReset: () => void;
    /** Covers the map again, as if nobody has seen it. */
    onResetFog: () => void;
    onClose: () => void;
}

interface SliderProps extends RowLabelProps
{
    /** The value in words beside the track, like 1.2 s or 40%. */
    shown: string;
    value: number;
    min: number;
    max: number;
    step: number;
    onChange: (value: number) => void;
}

/** One slider in a card of settings, its track and value under its name, see SettingGroup.tsx. */
export function Slider({ label, icon, hint, shown, value, min, max, step, onChange }: SliderProps)
{
    const along = (at: number) => `${((at - min) / (max - min)) * 100}%`;
    // The track fills from nothing, which is in the middle for one that goes both ways, like the sky.
    const from = Math.max(min, 0);

    return (
        <label className="ttrpg-group__row ttrpg-group__row--stacked">
            <RowLabel label={label} icon={icon} hint={hint} />
            <span className="ttrpg-settings__line">
                <input
                    type="range"
                    min={min}
                    max={max}
                    step={step}
                    value={value}
                    style={{ '--from': along(Math.min(from, value)), '--fill': along(Math.max(from, value)) } as CSSProperties}
                    onChange={(event) => onChange(event.target.valueAsNumber)}
                />
                <span className="ttrpg-settings__value">{shown}</span>
            </span>
        </label>
    );
}

const percent = (value: number) => `${Math.round(value * 100)}%`;

const fields = Object.keys(defaultFogSettings) as (keyof FogSettings)[];

const defaultLook = `Clears in ${(defaultFogSettings.fade / 1000).toFixed(1)} s, softness ${percent(defaultFogSettings.softness)}, seen rooms ${percent(defaultFogSettings.memory)}, far haze ${percent(defaultFogSettings.haze)}, smoke ${percent(defaultFogSettings.smoke)}.`;

/**
 * How the fog looks, and resetting what the party has seen, opened from the play dock. Moving a
 * slider shows on this screen at once, letting go saves it for the session, so the phones and
 * every reload look the same.
 */
export function FogPanel({ settings, onChange, onCommit, onReset, onResetFog, onClose }: FogPanelProps)
{
    const set = (change: Partial<FogSettings>) => onChange({ ...settings, ...change });

    return (
        <Popover title="Fog of war" className="ttrpg-dock-panel" onClose={onClose}>
            <div className="ttrpg-popover__body ttrpg-settings" onPointerUp={onCommit} onKeyUp={onCommit}>
                <div className="ttrpg-group__card">
                    <Slider
                        label="Clears in"
                        icon={faHourglassHalf}
                        hint="How fast sight opens and closes"
                        shown={`${(settings.fade / 1000).toFixed(1)} s`}
                        value={settings.fade}
                        min={0}
                        max={2000}
                        step={50}
                        onChange={(fade) => set({ fade })}
                    />
                    <Slider
                        label="Softness"
                        icon={faFeather}
                        hint="The edges of sight"
                        shown={percent(settings.softness)}
                        value={settings.softness}
                        min={0}
                        max={1}
                        step={0.05}
                        onChange={(softness) => set({ softness })}
                    />
                    <Slider
                        label="Seen rooms"
                        icon={faDoorOpen}
                        hint="How much of them still shows"
                        shown={percent(settings.memory)}
                        value={settings.memory}
                        min={0}
                        max={1}
                        step={0.05}
                        onChange={(memory) => set({ memory })}
                    />
                    <Slider
                        label="Far haze"
                        icon={faSmog}
                        hint="Far from the players"
                        shown={percent(settings.haze)}
                        value={settings.haze}
                        min={0}
                        max={0.8}
                        step={0.05}
                        onChange={(haze) => set({ haze })}
                    />
                    <Slider
                        label="Smoke"
                        icon={faWind}
                        hint="Over what is not in sight"
                        shown={percent(settings.smoke)}
                        value={settings.smoke}
                        min={0}
                        max={1}
                        step={0.05}
                        onChange={(smoke) => set({ smoke })}
                    />
                </div>
            </div>
            <div className="ttrpg-popover__foot">
                <button
                    type="button"
                    className="ttrpg-segment ttrpg-segment--block"
                    title={defaultLook}
                    disabled={fields.every((field) => settings[field] === defaultFogSettings[field])}
                    onClick={onReset}
                >
                    <FontAwesomeIcon icon={faClockRotateLeft} />
                    Default look
                </button>
                <button
                    type="button"
                    className="ttrpg-segment ttrpg-segment--block"
                    title="Cover the whole map"
                    onClick={onResetFog}
                >
                    <FontAwesomeIcon icon={faCloud} />
                    Reset fog of war
                </button>
            </div>
        </Popover>
    );
}
