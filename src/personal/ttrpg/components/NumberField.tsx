import { faMinus, faPlus } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useEffect, useRef, type ComponentProps } from 'react';

/**
 * A whole number to type, with a minus and a plus in it on a touch screen, so a small change
 * needs no keyboard. A mouse has the browser's own arrows.
 */
export function NumberField(props: ComponentProps<'input'>)
{
    const input = useRef<HTMLInputElement>(null);
    const held = useRef(0);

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
        <span className="ttrpg-number">
            <input ref={input} type="number" inputMode="numeric" {...props} />
            {end(false)}
            {end(true)}
        </span>
    );
}
