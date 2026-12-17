import { faArrowUp, faBolt, faCheck, faEye, faHeart, faHeartCirclePlus, faHeartPulse, faShield, faShieldHalved } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useActionState } from 'react';

import type { Stats, Token } from '../types';

import { healthState } from '../map/health';
import { unhurried } from '../services/busy';
import { fail } from '../services/notify';

import { Spinner } from './Feedback';
import { StatBox } from './StatBox';

interface StatsFormProps
{
    token: Token;
    /** Fails with the message to show, see friendly in SessionEditor.tsx. */
    onSave: (stats: Stats) => Promise<void>;
}

/**
 * A token's numbers as small chips under its name in a list: HP coloured by how hurt it is, temp HP
 * as a blue +4 and AC behind a shield, as the map shows them, and Passive Perception. Nothing for a token without them.
 * Brief, without Passive Perception, for the initiative order, where it is no use in a fight.
 */
export function StatChips({ token, brief = false }: { token: Token; brief?: boolean })
{
    if (token.hp === undefined || token.maxHp === undefined)
        return null;

    return (
        <span className="ttrpg-chips">
            <span className={`ttrpg-chip ttrpg-chip--${healthState(token.hp, token.maxHp)}`} title="Hit points">
                {token.hp}/{token.maxHp}
            </span>
            {Boolean(token.tempHp) && (
                <span className="ttrpg-chip ttrpg-chip--temp" title="Temp HP">
                    +{token.tempHp}
                </span>
            )}
            <span className="ttrpg-chip ttrpg-chip--ac" title="Armour Class">
                <FontAwesomeIcon icon={faShield} />
                {token.ac ?? 0}
            </span>
            {!brief && (
                <span className="ttrpg-chip" title="Passive Perception">
                    PP {token.perception ?? 0}
                </span>
            )}
        </span>
    );
}

/**
 * A token's numbers to change: the game master's for any token, a player's for their own. A
 * token without numbers starts empty and gets them on saving.
 */
export function StatsForm({ token, onSave }: StatsFormProps)
{
    const [, save, saving] = useActionState((_: void, form: FormData) =>
    {
        const number = (field: string) => Number(form.get(field));
        const maxHp = number('maxHp');
        const initiative = String(form.get('initiative') ?? '').trim();

        return unhurried(onSave({
            // An empty HP field means full health, the usual reason to leave it.
            hp: form.get('hp') === '' ? maxHp : number('hp'),
            maxHp,
            tempHp: number('tempHp'),
            ac: number('ac'),
            perception: number('perception'),
            // Empty leaves it out, as a monster's comes from its stat block.
            ...(initiative === '' ? {} : { initiative: Number(initiative) }),
            elevation: number('elevation'),
        }))
            .catch(fail());
    }, undefined);

    return (
        // Keyed on the numbers, so a change from elsewhere, like a hit, fills the fields anew.
        <form
            key={[token.hp, token.maxHp, token.tempHp, token.ac, token.perception, token.initiative, token.elevation].join()}
            action={save}
            className="ttrpg-stats-form"
            // Selected on a tap, so the number typed replaces the old one.
            onFocus={(event) => event.target instanceof HTMLInputElement && event.target.select()}
        >
            <div className="ttrpg-stat-boxes ttrpg-stat-boxes--small">
                <StatBox icon={faHeartPulse} label="HP">
                    <input name="hp" type="number" inputMode="numeric" min={0} max={9999} defaultValue={token.hp} />
                </StatBox>
                <StatBox icon={faHeart} label="Max HP">
                    <input name="maxHp" type="number" inputMode="numeric" min={1} max={9999} defaultValue={token.maxHp} required />
                </StatBox>
                <StatBox icon={faHeartCirclePlus} label="Temp HP">
                    <input name="tempHp" type="number" inputMode="numeric" min={0} max={999} defaultValue={token.tempHp ?? 0} />
                </StatBox>
                <StatBox icon={faShieldHalved} label="AC" title="Armour class">
                    <input name="ac" type="number" inputMode="numeric" min={0} max={50} defaultValue={token.ac ?? 10} />
                </StatBox>
                <StatBox icon={faEye} label="Perception" title="Passive Perception">
                    <input name="perception" type="number" inputMode="numeric" min={0} max={50} defaultValue={token.perception ?? 10} />
                </StatBox>
                {token.kind === 'player' && (
                    <StatBox icon={faBolt} label="Initiative" title="Added to initiative rolls">
                        <input name="initiative" type="number" inputMode="numeric" min={-20} max={30} placeholder="+0" defaultValue={token.initiative} />
                    </StatBox>
                )}
                <StatBox icon={faArrowUp} label="Elevation" title="Feet off the ground">
                    <input name="elevation" type="number" inputMode="numeric" min={0} max={9999} step={5} placeholder="0" defaultValue={token.elevation} />
                </StatBox>
            </div>
            <button type="submit" className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm" disabled={saving}>
                {saving ? <Spinner /> : <FontAwesomeIcon icon={faCheck} />}
                {saving ? 'Saving' : 'Save'}
            </button>
        </form>
    );
}
