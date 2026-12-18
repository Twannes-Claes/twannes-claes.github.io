import { faBug, faLightbulb, faPaperPlane } from '@fortawesome/free-solid-svg-icons';
import type { FunctionArgs } from 'convex/server';
import { useState } from 'react';

import type { api } from '../convex/_generated/api';

import { fail, notify } from '../services/notify';

import { Spinner } from './Feedback';
import { RowLabel, SettingRow } from './SettingGroup';
import { useLook } from './useLook';

/** A bug or an idea, with where it was sent from filled in here, see send in convex/feedback.ts. */
export type Report = FunctionArgs<typeof api.feedback.send>;
type ReportKind = Report['kind'];

const kinds = [
    { kind: 'bug', label: 'Bug' },
    { kind: 'idea', label: 'Idea' },
] as const;

interface ReportFormProps
{
    onSend: (report: Report) => Promise<unknown>;
    /** The player's token name, as a player's Discord name is unknown. */
    as?: string;
}

/**
 * A bug or an idea for the owner, on the home page, see Account.tsx, and in the gear, see
 * ReportGroup. The page, screen size and look go along, so the owner can find a bug again. Read in
 * the Admin card.
 */
export function ReportForm({ onSend, as }: ReportFormProps)
{
    const { style, theme } = useLook();
    const [kind, setKind] = useState<ReportKind>('bug');
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);

    const send = () =>
    {
        const context = { page: `${location.pathname}${location.search}`, width: innerWidth, height: innerHeight, style, theme, as };

        setBusy(true);
        onSend({ kind, text, context })
            .then(() =>
            {
                setText('');
                notify(kind === 'bug' ? 'Bug sent. Thank you.' : 'Idea sent. Thank you.', 'done');
            })
            .catch(fail('It did not send. Try again.'))
            .finally(() => setBusy(false));
    };

    return (
        <div className="ttrpg-group__card">
            <SettingRow label="Kind" icon={kind === 'bug' ? faBug : faLightbulb}>
                <div className="ttrpg-settings__choices">
                    {kinds.map((choice) => (
                        <button
                            key={choice.kind}
                            type="button"
                            className="ttrpg-segment"
                            aria-pressed={kind === choice.kind}
                            onClick={() => setKind(choice.kind)}
                        >
                            {choice.label}
                        </button>
                    ))}
                </div>
            </SettingRow>
            {/* 1000 letters, as send in convex/feedback.ts allows. */}
            <textarea
                className="ttrpg-group__text"
                rows={3}
                maxLength={1000}
                aria-label="Note"
                placeholder={kind === 'bug' ? 'What went wrong?' : 'What would help?'}
                value={text}
                onChange={(event) => setText(event.target.value)}
            />
            <button type="button" className="ttrpg-group__row ttrpg-group__row--action" disabled={busy || !text.trim()} onClick={send}>
                <RowLabel label="Send" icon={faPaperPlane} hint="To the app's maker" />
                {busy && <Spinner />}
            </button>
        </div>
    );
}

/** The form under its own heading, at the bottom of the gear, see Settings.tsx. */
export function ReportGroup(props: ReportFormProps)
{
    return (
        <section className="ttrpg-group" aria-label="Feedback">
            <h3 className="ttrpg-group__title">Feedback</h3>
            <ReportForm {...props} />
        </section>
    );
}
