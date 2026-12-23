import { faMinus, faPlus } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, useState, type ComponentProps } from 'react';

interface NumberFieldProps extends ComponentProps<'input'>
{
    /** A bonus, which shows a plus from 0 up. */
    signed?: boolean;
}

/**
 * A whole number to type, with a minus and a plus in it on a touch screen, so a small change
 * needs no keyboard. A mouse has the browser's own arrows.
 */
export function NumberField({ signed = false, ...props }: NumberFieldProps)
{
    const input = useRef<HTMLInputElement>(null);
    const held = useRef(0);
    const [typed, setTyped] = useState<string>();
    const shown = String(props.value ?? typed ?? props.defaultValue ?? '');
    const plus = signed && shown !== '' && !shown.startsWith('-');

    const step = (up: boolean) =>
    {
        if (up)
            input.current?.stepUp();
        else
            input.current?.stepDown();

        // Set from code, which tells nobody, so onChange would not hear of it.
        input.current?.dispatchEvent(new Event('input', { bubbles: true }));
    };

    const release = () => window.clearInterval(held.current);

    // Held down it keeps counting, for more than a few.
    const hold = (up: boolean) =>
    {
        release();
        held.current = window.setTimeout(() =>
        {
            held.current = window.setInterval(() => step(up), 80);
        }, 400);
    };

    useEffect(() => release, []);

    // A form with an action resets itself once sent, which fires no input event.
    useEffect(() =>
    {
        const form = input.current?.form;
        const forget = () => setTyped(undefined);

        form?.addEventListener('reset', forget);

        return () => form?.removeEventListener('reset', forget);
    }, []);

    // After the field, as a label around them belongs to the first control in it. Out of a screen
    // reader's way, which changes the field itself.
    const end = (up: boolean) => (
        <button
            type="button"
            className={`ttrpg-number__step${up ? ' ttrpg-number__step--up' : ''}`}
            tabIndex={-1}
            aria-hidden="true"
            disabled={props.disabled}
            onClick={() => step(up)}
            onPointerDown={() => hold(up)}
            onPointerUp={release}
            onPointerLeave={release}
            onPointerCancel={release}
            onContextMenu={(event) => event.preventDefault()}
        >
            <FontAwesomeIcon icon={up ? faPlus : faMinus} />
        </button>
    );

    return (
        <span className={`ttrpg-number${plus ? ' ttrpg-number--plus' : ''}`} onInput={() => setTyped(input.current?.value)}>
            <input
                ref={input}
                type="number"
                inputMode="numeric"
                placeholder={signed ? '+0' : undefined}
                // The plus is already there, and typed as well it would make the number invalid.
                onBeforeInput={(event) => signed && event.data === '+' && event.preventDefault()}
                {...props}
            />
            {/* A number input drops a plus, so it lies over it, placed by the same figures unseen. */}
            {plus && (
                <span className="ttrpg-number__sign" aria-hidden="true">
                    <span>+</span>
                    <span>{shown}</span>
                </span>
            )}
            {end(false)}
            {end(true)}
        </span>
    );
}
