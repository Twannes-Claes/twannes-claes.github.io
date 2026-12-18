import { Component, type ReactNode } from 'react';

interface FailsafeProps
{
    /** Shown in place of what broke. retry puts it back on the page from scratch. */
    fallback: (error: unknown, retry: () => void) => ReactNode;
    children: ReactNode;
}

/**
 * Keeps what breaks inside it from taking the rest of the page down. React only catches errors from
 * a render or an effect in a class, and writes the real one to the console itself.
 */
export class Failsafe extends Component<FailsafeProps, { broken: { error: unknown } | null }>
{
    state = { broken: null as { error: unknown } | null };

    static getDerivedStateFromError(error: unknown)
    {
        return { broken: { error } };
    }

    render()
    {
        const { broken } = this.state;

        return broken ? this.props.fallback(broken.error, () => this.setState({ broken: null })) : this.props.children;
    }
}
