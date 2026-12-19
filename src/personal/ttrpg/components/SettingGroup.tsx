import type { IconDefinition } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { ReactNode } from 'react';

import { Fold } from './Fold';
import { FoldTitle } from './FoldTitle';
import { useStored } from './useStored';

interface SettingGroupProps
{
    title: string;
    /** Its title folds it, and it starts open or shut. It then stays as it was left, kept in the browser. */
    folds?: 'open' | 'shut';
    /** Said small beside the title of one that folds. */
    aside?: ReactNode;
    children: ReactNode;
}

/** A named card of settings, like Look or Screen in the gear, see Settings.tsx. */
export function SettingGroup({ title, folds, aside, children }: SettingGroupProps)
{
    const [open, setOpen] = useStored(`ttrpg-group-${title}`, folds !== 'shut');
    const card = <div className="ttrpg-group__card">{children}</div>;

    if (folds)
    {
        return (
            <section className="ttrpg-group ttrpg-group--folds" aria-label={title}>
                <h3 className="ttrpg-group__title">
                    <FoldTitle title={title} aside={aside} open={open} onOpen={setOpen} />
                </h3>
                <Fold open={open}>{card}</Fold>
            </section>
        );
    }

    return (
        <section className="ttrpg-group" aria-label={title}>
            <h3 className="ttrpg-group__title">{title}</h3>
            {card}
        </section>
    );
}

export interface RowLabelProps
{
    label: string;
    /** A muted glyph before the name. */
    icon?: IconDefinition;
    /** What it does, small under the name, so no tooltip is needed. */
    hint?: string;
}

/** A row's name, with its icon before it and its hint under it, also a slider's, see FogPanel.tsx. */
export function RowLabel({ label, icon, hint }: RowLabelProps)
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
    /** A label rather than a box, for a field, so a press on the name focuses it. */
    field?: boolean;
    children: ReactNode;
}

/** One setting in a card: its name on the left and its control on the right. */
export function SettingRow({ label, icon, hint, stacked = false, field = false, children }: SettingRowProps)
{
    const Row = field ? 'label' : 'div';

    return (
        <Row className={`ttrpg-group__row${stacked ? ' ttrpg-group__row--stacked' : ''}`}>
            <RowLabel label={label} icon={icon} hint={hint} />
            {children}
        </Row>
    );
}

interface SwitchRowProps extends RowLabelProps
{
    on: boolean;
    onChange: (on: boolean) => void;
    disabled?: boolean;
}

/** A setting that is on or off: the whole row is the switch, with its knob on the right. */
export function SwitchRow({ label, icon, hint, on, onChange, disabled }: SwitchRowProps)
{
    return (
        <button type="button" role="switch" aria-checked={on} className="ttrpg-group__row ttrpg-group__row--switch" disabled={disabled} onClick={() => onChange(!on)}>
            <RowLabel label={label} icon={icon} hint={hint} />
            <span className="ttrpg-switch" aria-hidden="true" />
        </button>
    );
}
