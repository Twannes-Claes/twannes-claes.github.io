import type { ComponentProps } from 'react';

interface ButtonProps extends ComponentProps<'button'>
{
    /** Gold when left out. */
    tone?: 'blue' | 'red';
    small?: boolean;
}

/** The chunky button. */
export function Button({ tone, small, ...props }: ButtonProps)
{
    return (
        <button
            type="button"
            className={`sky-btn${tone ? ` sky-btn--${tone}` : ''}${small ? ' sky-btn--small' : ''}`}
            {...props}
        />
    );
}
