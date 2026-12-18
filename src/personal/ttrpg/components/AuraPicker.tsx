import { faBullseye, faExpand } from '@fortawesome/free-solid-svg-icons';
import { useState } from 'react';

import type { CreatureSize, Grid, Token } from '../types';

import { maxAura } from '../content/limits';
import { cleanAura } from '../map/size';
import { fail } from '../services/notify';

import { SettingRow } from './SettingGroup';
import { SizePicker } from './SizePicker';

/** The usual sizes in feet, 0 for none. */
const common = [0, 5, 10, 15, 30];

interface AuraPickerProps
{
    /** In feet, missing for none. */
    aura?: number;
    /** Hears 0 for none. Fails with the message to show. */
    onChange: (feet: number) => Promise<unknown>;
}

/**
 * The ring around a token that moves with it: none, a common size, or any number typed, saved on
 * Enter or on leaving the field. A pick shows at once, before its save is back.
 */
export function AuraPicker({ aura = 0, onChange }: AuraPickerProps)
{
    const [held, setHeld] = useState<number | null>(null);
    const current = held ?? aura;

    const pick = (feet: number) =>
    {
        if (feet === current)
            return;

        setHeld(feet);
        void onChange(feet)
            .catch(fail('That did not save. Check the connection and try again.'))
            .finally(() => setHeld(null));
    };

    return (
        <SettingRow label="Aura" icon={faBullseye} hint="Feet from the token's edge" stacked>
            <div className="ttrpg-settings__choices">
                {common.map((feet) => (
                    <button key={feet} type="button" className="ttrpg-segment" aria-pressed={current === feet} onClick={() => pick(feet)}>
                        {feet || 'None'}
                    </button>
                ))}
                <input
                    // Keyed, so a size picked beside it or on another screen fills it anew.
                    key={current}
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={maxAura}
                    step={5}
                    aria-label="Aura in feet"
                    placeholder="0"
                    defaultValue={current || ''}
                    onFocus={(event) => event.target.select()}
                    onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
                    onBlur={(event) =>
                    {
                        const feet = cleanAura(Number(event.target.value)) ?? 0;

                        event.target.value = feet ? String(feet) : '';
                        pick(feet);
                    }}
                />
            </div>
        </SettingRow>
    );
}

interface SizeAndAuraProps
{
    token: Token;
    /** See SizePicker. */
    grid?: Grid;
    onSize: (size: CreatureSize) => Promise<unknown>;
    onAura: (feet: number) => Promise<unknown>;
}

/** A token's Space, its size and its aura, as rows for a card: in its menu, the Players list and the phone's Me tab. */
export function SizeAndAura({ token, grid, onSize, onAura }: SizeAndAuraProps)
{
    return (
        <>
            <SettingRow label="Size" icon={faExpand} stacked>
                <SizePicker size={token.size} grid={grid} onChange={onSize} />
            </SettingRow>
            <AuraPicker aura={token.aura} onChange={onAura} />
        </>
    );
}
