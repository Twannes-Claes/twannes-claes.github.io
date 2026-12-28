import { faBell, faDiceD20, faDoorClosed, faDroplet, faHeartCrack, faHeartPulse, faPalette, faSkull, faUserSecret } from '@fortawesome/free-solid-svg-icons';

import type { TableSettings } from '../types';

import { gameSystems } from '../content/systems';

import { RingPicker } from './RingPicker';
import { SettingGroup, SettingRow, SwitchRow } from './SettingGroup';

interface TableRulesProps
{
    settings: TableSettings;
    onChange: (change: Partial<TableSettings>) => void;
}

/** What the GM sets for every screen, in the editor's settings. How the fog looks is in FogPanel.tsx. */
export function TableRules({ settings: { system, upNext, secretSaves, sharedHealth, doorIcons, blood, privateWhispers, gmColor }, onChange }: TableRulesProps)
{
    return (
        <>
            <SettingGroup title="Rules">
                <SettingRow label="Game system" icon={faDiceD20} hint="Its conditions and rules" stacked>
                    <div className="ttrpg-settings__choices">
                        {gameSystems.map((choice) => (
                            <button
                                key={choice.id}
                                type="button"
                                className="ttrpg-segment"
                                aria-pressed={system === choice.id}
                                onClick={() => onChange({ system: choice.id })}
                            >
                                {choice.name}
                            </button>
                        ))}
                    </div>
                </SettingRow>
                <SwitchRow label="Warn who is up next" icon={faBell} hint="A heads-up for the next player" on={upNext} onChange={(on) => onChange({ upNext: on })} />
                <SwitchRow label="Players see death saves" icon={faSkull} hint="Shown on every screen" on={!secretSaves} onChange={(shown) => onChange({ secretSaves: !shown })} />
                <SwitchRow label="Players see each other's HP" icon={faHeartPulse} hint="And AC, under their tokens" on={sharedHealth} onChange={(on) => onChange({ sharedHealth: on })} />
                <SwitchRow label="Doors light up" icon={faDoorClosed} hint="When a player comes near" on={doorIcons} onChange={(on) => onChange({ doorIcons: on })} />
            </SettingGroup>
            <SettingGroup title="Blood">
                <SwitchRow label="On the ground" icon={faDroplet} hint="Trails and pools" on={blood.ground} onChange={(ground) => onChange({ blood: { ...blood, ground } })} />
                <SwitchRow label="On tokens" icon={faHeartCrack} hint="Red on hurt tokens" on={blood.wounds} onChange={(wounds) => onChange({ blood: { ...blood, wounds } })} />
            </SettingGroup>
            <SettingGroup title="Chat">
                <SwitchRow label="Read players' whispers" icon={faUserSecret} hint="Between players, in your chat" on={!privateWhispers} onChange={(seen) => onChange({ privateWhispers: !seen })} />
                <SettingRow label="GM colour" icon={faPalette} hint="Your chat, pings and lines" stacked>
                    <RingPicker value={gmColor} onChange={(color) => onChange({ gmColor: color })} label="GM colour" />
                </SettingRow>
            </SettingGroup>
        </>
    );
}
