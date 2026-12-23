import { faBug, faCheck, faLightbulb, faPaperPlane } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import type { FunctionArgs } from 'convex/server';
import { useEffect, useState } from 'react';

import type { api } from '../convex/_generated/api';

import { fail, notify } from '../services/notify';

import { Spinner } from './Feedback';
import { Fold } from './Fold';
import { SettingGroup, SettingRow } from './SettingGroup';
import { useLook } from './useLook';

/** A bug or an idea, with where it was sent from filled in here, see send in convex/feedback.ts. */
export type Report = FunctionArgs<typeof api.feedback.send>;
type ReportKind = Report['kind'];

const kinds = [
    { kind: 'bug', label: 'Bug' },
    { kind: 'idea', label: 'Idea' },
] as const;

/** How long the thanks stays, longer than the toast's moment. */
const thanksMs = 5000;

interface ReportFormProps
{
    onSend: (report: Report) => Promise<unknown>;
    /** The player's token name, as a player's Discord name is unknown. */
    as?: string;
}

/**
 * The rows of a card for a bug or an idea for the owner, on the home page, see Account.tsx, and in the gear, see
 * ReportGroup. The page, screen size and look go along, so the owner can find a bug again. Read in
 * the Admin card.
 */
export function ReportForm({ onSend, as }: ReportFormProps)
{
    const { style, theme } = useLook();
    const [kind, setKind] = useState<ReportKind>('bug');
    const [text, setText] = useState('');
    const [busy, setBusy] = useState(false);
    /** Said under the button for a few seconds, as the toast is short and far from it. */
    const [sent, setSent] = useState(false);

    useEffect(() =>
    {
        if (!sent)
            return;

        const timer = setTimeout(() => setSent(false), thanksMs);

        return () => clearTimeout(timer);
    }, [sent]);

    const send = () =>
    {
        const context = { page: `${location.pathname}${location.search}`, width: innerWidth, height: innerHeight, style, theme, as };

        setBusy(true);
        onSend({ kind, text, context })
            .then(() =>
            {
                setText('');
                setSent(true);
                notify(kind === 'bug' ? 'Bug sent. Thank you.' : 'Idea sent. Thank you.', 'done');
            })
            .catch(fail('It did not send. Try again.'))
            .finally(() => setBusy(false));
    };

    return (
        <>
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
                onChange={(event) =>
                {
                    setText(event.target.value);
                    setSent(false);
                }}
            />
            <button type="button" className="ttrpg-segment ttrpg-segment--block ttrpg-segment--confirm" disabled={busy || !text.trim()} onClick={send}>
                {busy ? <Spinner /> : <FontAwesomeIcon icon={faPaperPlane} />}
                {busy ? 'Sending' : 'Send'}
            </button>
            <Fold open={sent}>
                <p className="ttrpg-report__sent">
                    <FontAwesomeIcon icon={faCheck} />
                    Sent to the app&apos;s maker. Thank you.
                </p>
            </Fold>
        </>
    );
}

/** The form under its own heading, at the bottom of the gear, see Settings.tsx. */
export function ReportGroup(props: ReportFormProps)
{
    return (
        <SettingGroup title="Feedback" folds="shut">
            <ReportForm {...props} />
        </SettingGroup>
    );
}
