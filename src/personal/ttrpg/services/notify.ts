/*
 * The one way the app tells people something: a short toast under the top bar, like "Too many
 * tries". A module rather than a React context, so a promise's catch, a service such as
 * kickPlayer in services/confirm.ts or a map tool can call it without a hook or a prop. ToastHost
 * in components/Feedback.tsx shows it. A new message takes the old one's place.
 */

export interface Notice
{
    text: string;
    kind: 'error' | 'done';
}

/** Long enough to read an error and act on it, a moment for a confirmation. */
const showFor = { error: 6000, done: 2500 };

let notice: Notice | null = null;
let timer = 0;
const listeners = new Set<() => void>();

function show(next: Notice | null)
{
    notice = next;
    window.clearTimeout(timer);

    if (next)
        timer = window.setTimeout(() => show(null), showFor[next.kind]);

    for (const listener of listeners)
        listener();

}

/** Shows a message, an error unless it says it is done. */
export function notify(text: string, kind: Notice['kind'] = 'error')
{
    show({ text, kind });
}

export function dismiss()
{
    show(null);
}

/** For useSyncExternalStore in ToastHost. */
export function subscribe(listener: () => void)
{
    listeners.add(listener);

    return () => listeners.delete(listener);
}

export function currentNotice()
{
    return notice;
}

/**
 * The words of an error meant for people: a ConvexError's text from convex/, such as a rate
 * limit, or a plain Error the app threw itself. Convex's own server errors and browser errors
 * read like code, so they get the fallback. By name rather than instanceof ConvexError, so the
 * demo does not load Convex for it.
 */
export function explain(reason: unknown, fallback = 'That did not go through. Try again.'): string
{
    if (!(reason instanceof Error))
        return fallback;

    if (reason.name === 'ConvexError')
    {
        const { data } = reason as Error & { data?: unknown };

        return typeof data === 'string' ? data : fallback;
    }

    return reason.constructor === Error && !reason.message.startsWith('[CONVEX') ? reason.message : fallback;
}

/** A catch handler that shows what went wrong, as .catch(fail('That did not save.')). */
export function fail(fallback?: string)
{
    return (reason: unknown) => notify(explain(reason, fallback));
}

/** What a call gives, or its failure as a message the page can show, see explain. */
export function explained<T>(call: Promise<T>, fallback?: string): Promise<T>
{
    return call.catch((reason: unknown) =>
    {
        throw new Error(explain(reason, fallback));
    });
}

/** Whether a promise nobody caught failed on the server, which ToastHost then shows. */
export function fromConvex(reason: unknown)
{
    return reason instanceof Error && (reason.name === 'ConvexError' || reason.message.startsWith('[CONVEX'));
}
