import { faDiscord } from '@fortawesome/free-brands-svg-icons';
import { faArrowUpRightFromSquare, faFlask, faHandPointUp, faHourglassHalf, faRightFromBracket } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useAuthActions, useConvexAuth } from '@convex-dev/auth/react';
import { useMutation, useQuery } from 'convex/react';
import { useActionState, useState, type ReactNode } from 'react';

import { api } from '../convex/_generated/api';
import { convexUrl } from '../services/config';
import { fileSize } from '../services/images';
import { fail } from '../services/notify';

import { Backend } from './Backend';
import { Card } from './Card';
import { CharacterList } from './CharacterList';
import { Loading, Spinner } from './Feedback';
import { FeedbackList } from './FeedbackList';
import { Fold } from './Fold';
import { HostList } from './HostList';
import { ReportForm } from './Report';
import { RowLabel } from './SettingGroup';
import { SessionList } from './SessionList';
import { StorageMeter } from './StorageMeter';

/**
 * The dashboard behind sign in: the host's sessions, the player's saved characters, asking to
 * host, and for the owner everything else in one Admin card. Loaded on demand by
 * pages/Dashboard.tsx, with Convex.
 */
export function Account(slots: Slots)
{
    return (
        <Backend>
            <Home {...slots} />
        </Backend>
    );
}

/** The page's cards for everyone, which the account places among its own. */
interface Slots
{
    /** Not for a host, who adds the demo map as a session of their own, see SessionList.tsx. */
    demo: ReactNode;
    look: ReactNode;
    /** The changelog and the roadmap. */
    updates: ReactNode;
}

/** Whose main menu the owner can see, by the role it goes with. */
const menus = [
    { role: 'owner', label: 'Admin' },
    { role: 'host', label: 'Host' },
    { role: 'guest', label: 'Not a host' },
] as const;

interface PartProps
{
    open: boolean;
    /** Stays on the page while shut, so it has something to fold away. Only the owner may load every card. */
    kept?: boolean;
    children: ReactNode;
}

/** Cards for some roles only, which glide in and out as the owner switches menus. */
function Part({ open, kept = false, children }: PartProps)
{
    return <Fold open={open}>{(open || kept) && children}</Fold>;
}

function Home({ demo, look, updates }: Slots)
{
    const { isLoading, isAuthenticated } = useConvexAuth();
    const { signOut } = useAuthActions();
    // Not asked before the sign-in is through, or its answer for nobody flashes the sign in card.
    const me = useQuery(api.hosts.me, isAuthenticated ? {} : 'skip');
    const canHost = me?.role === 'owner' || me?.role === 'host';
    const characters = useQuery(api.characters.mine, me ? {} : 'skip');
    const sessions = useQuery(api.sessions.list, canHost ? {} : 'skip');
    /** Once the cards show they stay, also when a new host's sessions still load. */
    const [shown, setShown] = useState(false);
    const listed = Boolean(characters && (sessions || !canHost));
    const sendFeedback = useMutation(api.feedback.send);
    /** Whose menu the owner looks at. Only what shows: the server still knows them as the owner. */
    const [seenAs, setSeenAs] = useState<(typeof menus)[number]['role']>('owner');

    if (listed && !shown)
        setShown(true);

    // Everything comes at once, so no card moves as another loads.
    if (isLoading || (isAuthenticated && me === undefined) || (me && !listed && !shown))
        return <Loading>Loading</Loading>;

    if (!me)
    {
        return (
            <>
                <SignIn />
                {demo}
                {look}
                {updates}
            </>
        );
    }

    const role = me.role === 'owner' ? seenAs : me.role;
    const hosting = role === 'host' || role === 'owner';
    const kept = me.role === 'owner';

    return (
        <>
            <section className="ttrpg-panel ttrpg-profile" aria-label="Signed in">
                {me.image && <img src={me.image} alt="" className="ttrpg-profile__picture" />}
                <p>{me.name}</p>
                <button type="button" className="ttrpg-segment" onClick={() => void signOut()}>
                    <FontAwesomeIcon icon={faRightFromBracket} />
                    Sign out
                </button>
                {me.role === 'owner' && (
                    <div className="ttrpg-settings__choices" role="group" aria-label="See the main menu as">
                        {menus.map((menu) => (
                            <button key={menu.role} type="button" className="ttrpg-segment" aria-pressed={seenAs === menu.role} onClick={() => setSeenAs(menu.role)}>
                                {menu.label}
                            </button>
                        ))}
                    </div>
                )}
            </section>

            <Part open={hosting} kept={kept}>
                <SessionList />
            </Part>
            <Part open={role === 'guest'} kept={kept}>
                <AskToHost />
            </Part>
            <Part open={role === 'asked'}>
                <section className="ttrpg-panel ttrpg-card" aria-label="Waiting to host">
                    <h2>Request sent</h2>
                    <p className="ttrpg-dashboard__note">
                        <FontAwesomeIcon icon={faHourglassHalf} /> Your sessions show here once approved.
                    </p>
                </section>
            </Part>
            <Part open={!hosting} kept={kept}>
                {demo}
            </Part>
            <CharacterList />
            {look}
            <Card title="Feedback" folded>
                <div className="ttrpg-group__card">
                    <ReportForm onSend={sendFeedback} />
                </div>
            </Card>
            {updates}
            <Part open={role === 'owner'} kept={kept}>
                <Admin />
            </Part>
            <Part open={role === 'host'} kept={kept}>
                <Storage />
            </Part>
        </>
    );
}

/**
 * What Convex's free plan allows besides file storage, from docs.convex.dev/production/state/limits.
 * Past one, new writes start to fail rather than a bill arriving. Only the dashboard knows how much
 * of each is used: counting them here would itself spend calls and bandwidth.
 */
const planLimits = [
    { name: 'Function calls', limit: '1M a month', hint: 'Every query run, mutation and live update' },
    { name: 'Database bandwidth', limit: '1 GB a month', hint: 'Everything read and written, fog of war and tokens most' },
    { name: 'File bandwidth', limit: '1 GB a month', hint: 'Maps, props and token pictures downloaded' },
    { name: 'Database storage', limit: '0.5 GB', hint: 'Sessions, maps, walls and tokens' },
];

/** The usage page of the team's Convex dashboard, the only place that counts everything. */
const usagePage = 'https://dashboard.convex.dev/t/twannes-claes/settings/usage';

/** How much of the plan's storage is used, said beside a folded card's title. */
function useUsed()
{
    const usage = useQuery(api.pictures.usage);

    return { usage, used: usage && `${fileSize(usage.propBytes + usage.otherBytes)} used by all hosts` };
}

/** For a host: the whole plan's storage, shared by every host, with this host's props marked in it. */
function Storage()
{
    const { usage, used } = useUsed();

    // Last and folded: worth a look now and then, not every visit.
    return (
        <Card title="Storage" aside={used} folded>
            {usage ? <StorageMeter {...usage} plan /> : <Loading>Adding up the files</Loading>}
        </Card>
    );
}

/**
 * For the owner, in one folded card: who asks to host and the hosts, the bugs and ideas sent, then
 * the storage with the free plan's other limits and the way to their live numbers. A request
 * waiting, or a note not done yet, says so beside the title.
 */
function Admin()
{
    const { usage, used } = useUsed();
    const asking = useQuery(api.hosts.overview)?.requests.length ?? 0;
    const unread = useQuery(api.feedback.list)?.filter((note) => !note.done).length ?? 0;
    let aside = used;

    if (asking > 0)
        aside = `${asking} asking to host`;
    else if (unread > 0)
        aside = `${unread} to read`;

    return (
        <Card title="Admin" aside={aside} folded>
            <HostList />
            <FeedbackList />
            <h3 className="ttrpg-group__title">Storage and limits</h3>
            {usage ? <StorageMeter {...usage} plan /> : <Loading>Adding up the files</Loading>}
            <div className="ttrpg-plan">
                <p className="ttrpg-storage__head">Free plan</p>
                <dl>
                    {planLimits.map(({ name, limit, hint }) => (
                        <div key={name} title={hint}>
                            <dt>{name}</dt>
                            <dd>{limit}</dd>
                        </div>
                    ))}
                </dl>
                <a href={usagePage} target="_blank" rel="noreferrer" className="ttrpg-segment ttrpg-segment--block">
                    <FontAwesomeIcon icon={faArrowUpRightFromSquare} />
                    Open the Convex dashboard
                </a>
            </div>
        </Card>
    );
}

function SignIn()
{
    const { signIn } = useAuthActions();
    const [leaving, setLeaving] = useState(false);

    // Discord sends the browser back here, at the address it opened, where Backend finishes the
    // sign in, see redirect in convex/auth.ts.
    const signInWithDiscord = () =>
    {
        setLeaving(true);
        signIn('discord', { redirectTo: `${window.location.origin}/tavrn` }).catch(() => setLeaving(false));
    };

    return (
        <section className="ttrpg-panel ttrpg-card" aria-label="Sign in">
            <h2>Sign in</h2>
            <div className="ttrpg-group__card">
                <button type="button" className="ttrpg-group__row ttrpg-group__row--action" disabled={leaving} onClick={signInWithDiscord}>
                    <RowLabel label={leaving ? 'Opening Discord' : 'Sign in with Discord'} icon={faDiscord} hint="GMs build and run sessions. Players join with the QR code." />
                    {leaving && <Spinner />}
                </button>
                {/* Only against the backend of `npm run test:tavrn`, see onTestBackend in convex/auth.ts. */}
                {import.meta.env.DEV && convexUrl.startsWith('http://127.0.0.1:') && (
                    <button type="button" className="ttrpg-group__row ttrpg-group__row--action" onClick={() => void signIn('test')}>
                        <RowLabel label="Test sign-in" icon={faFlask} hint="Only on this laptop." />
                    </button>
                )}
            </div>
        </section>
    );
}

function AskToHost()
{
    const ask = useMutation(api.hosts.ask);

    // Once asked, the role changes and the page shows the waiting card instead of this one. The
    // server ignores it from the owner, who sees this card as Not a host, see ask in convex/hosts.ts.
    const [, request, asking] = useActionState(
        () => ask().catch(fail('The request did not go through. Try again.')),
        undefined,
    );

    return (
        <form action={request} className="ttrpg-panel ttrpg-card" aria-label="Ask to host">
            <h2>Not a host yet</h2>
            <div className="ttrpg-group__card">
                <button type="submit" className="ttrpg-group__row ttrpg-group__row--action" disabled={asking}>
                    <RowLabel label={asking ? 'Asking' : 'Ask to host'} icon={faHandPointUp} hint="Hosts build maps and run sessions. The owner lets you in." />
                    {asking && <Spinner />}
                </button>
            </div>
        </form>
    );
}
