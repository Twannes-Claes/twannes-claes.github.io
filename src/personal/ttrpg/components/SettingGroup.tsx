import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ReactNode } from 'react';

/** A named card of settings, like Look or Screen in the gear, see Settings.tsx. */
export function SettingGroup({ title, children }: { title: string; children: ReactNode })
{
    return (
        <section className="ttrpg-group" aria-label={title}>
            <h3 className="ttrpg-group__title">{title}</h3>
            <div className="ttrpg-group__card">{children}</div>
        </section>
    );
}

interface RowLabelProps
{
    label: string;
    /** In a soft tile before the name. */
    icon?: IconDefinition;
    /** What it does, small under the name, so no tooltip is needed. */
    hint?: string;
}

/** A row's name, with its icon before it and its hint under it. */
function RowLabel({ label, icon, hint }: RowLabelProps)
{
    return (
        <span className="ttrpg-group__label">
            {icon && (
                <span className="ttrpg-group__icon" aria-hidden="true">
                    <FontAwesomeIcon icon={icon} />
                </span>
            )}
            <span className="ttrpg-group__words">
                {label}
                {hint && <span className="ttrpg-group__hint">{hint}</span>}
            </span>
        </span>
    );
}

interface SettingRowProps extends RowLabelProps
{
    /** The control under its name rather than beside it, for a wide one like the ring colours. */
    stacked?: boolean;
    children: ReactNode;
}

/** One setting in a card: its name on the left and its control on the right. */
export function SettingRow({ label, icon, hint, stacked = false, children }: SettingRowProps)
{
    return (
        <div className={`ttrpg-group__row${stacked ? ' ttrpg-group__row--stacked' : ''}`}>
            <RowLabel label={label} icon={icon} hint={hint} />
            {children}
        </div>
    );
}

interface SwitchRowProps extends RowLabelProps
{
    on: boolean;
    onChange: (on: boolean) => void;
}

/** A setting that is on or off: the whole row is the switch, with its knob on the right. */
export function SwitchRow({ label, icon, hint, on, onChange }: SwitchRowProps)
{
    return (
        <button type="button" role="switch" aria-checked={on} className="ttrpg-group__row ttrpg-group__row--switch" onClick={() => onChange(!on)}>
            <RowLabel label={label} icon={icon} hint={hint} />
            <span className="ttrpg-switch" aria-hidden="true" />
        </button>
    );
}
