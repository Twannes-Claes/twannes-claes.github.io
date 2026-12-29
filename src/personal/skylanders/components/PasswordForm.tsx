import { faBolt, faEye, faEyeSlash } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { startTransition, useActionState, useEffect, useState, type ChangeEvent } from 'react';

import type { Db } from '../types';

import { wikiImage } from '../content/cutouts';
import { showWorld } from '../services/world';

import { Button } from './Button';
import { Portal } from './Portal';

/**
 * Only set under `npm run dev` with .env.development.local filled in. A production build leaves
 * this undefined, so the auto login button is never shipped.
 */
const devPassword = import.meta.env.DEV ? import.meta.env.VITE_SKYLANDERS_DEV_PASSWORD : undefined;

/** How many letters it takes for the portal to shine at its brightest. */
const fullCharge = 10;

interface PasswordFormProps {
    db: Db;
    /** Opens the sample collection, for people without the password. */
    onDemo: () => void;
}

/** The lock screen, the portal waiting for a password. It shines brighter with every letter. */
export function PasswordForm({ db, onDemo }: PasswordFormProps)
{
    // Bumped on every failed try, so the portal remounts and shakes again.
    const [attempt, setAttempt] = useState(0);
    const [visible, setVisible] = useState(false);
    const [typed, setTyped] = useState(0);

    const [error, enter, busy] = useActionState(async (_previous: string, secret: string) =>
    {
        try
        {
            await db.signIn(secret);

            return '';
        }
        catch
        {
            setAttempt((count) => count + 1);
            setTyped(0);

            return 'The portal does not recognise that password.';
        }
    }, '');

    useEffect(() => showWorld('locked'), []);

    const toggle = () => setVisible((shown) => !shown);
    const type = (event: ChangeEvent<HTMLInputElement>) => setTyped(event.target.value.length);
    const submit = (form: FormData) => enter(String(form.get('password')));
    const devEnter = () => startTransition(() => enter(devPassword ?? ''));

    return (
        <div className="sky-login">
            <img
                className="sky-login__logo"
                src={wikiImage('0/00/Skylanders_Logo.png', 800)}
                alt=""
                referrerPolicy="no-referrer"
            />

            <p className="sky-login__ask" role="status">
                <b>Portal Master:</b>
                {error || 'Please put your password on the Portal of Power.'}
            </p>

            <Portal
                key={attempt}
                charge={busy ? 1 : Math.min(1, typed / fullCharge)}
                failed={error !== ''}
            />

            <form action={submit} className="sky-login__form">
                <div className="sky-password">
                    {/* Not kept in state, so a password manager's fill is not wiped. */}
                    <input
                        type={visible ? 'text' : 'password'}
                        name="password"
                        className="sky-input"
                        aria-label="Password"
                        placeholder="Password"
                        autoComplete="current-password"
                        spellCheck={false}
                        onChange={type}
                        required
                        autoFocus
                    />
                    <button
                        type="button"
                        className="sky-password__toggle"
                        onClick={toggle}
                        aria-label={visible ? 'Hide password' : 'Show password'}
                        aria-pressed={visible}
                    >
                        <FontAwesomeIcon icon={visible ? faEyeSlash : faEye} />
                    </button>
                </div>
                <Button type="submit" disabled={busy}>
                    {busy ? 'Entering' : 'Enter'}
                </Button>
            </form>

            <p className="sky-login__demo">
                No password?{' '}
                <button type="button" onClick={onDemo}>
                    Try the demo
                </button>
            </p>

            {/* A nudge towards the secret way in, see entrance/useSecretEntrance.ts. */}
            <p className="sky-login__secret">
                Psst. On the portfolio, flick between day and night fast enough and a portal pulls
                you in.
            </p>

            {devPassword && (
                <Button tone="blue" small onClick={devEnter} disabled={busy}>
                    <FontAwesomeIcon icon={faBolt} />
                    Dev login
                </Button>
            )}
        </div>
    );
}
