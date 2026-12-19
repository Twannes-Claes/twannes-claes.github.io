import '../styles/ttrpg.css';

import { faDiceD20, faMap } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Link } from 'react-router-dom';

import { Card } from '../components/Card';
import { Loading } from '../components/Feedback';
import { LookSettings } from '../components/LookSettings';
import { RowLabel } from '../components/SettingGroup';
import { Shell } from '../components/Shell';
import { useModule } from '../components/useModule';
import { convexUrl } from '../services/config';

/** Loaded on demand with Convex, see components/useModule.ts. */
function loadAccount()
{
    return import('../components/Account');
}

/** The way in for game masters: sign in, ask to host, and the list of sessions. */
export default function Dashboard()
{
    const account = useModule(loadAccount, Boolean(convexUrl));
    const demo = (
        <Card title="Try it first">
            <div className="ttrpg-group__card">
                <Link to="/ttrpg/edit?demo" className="ttrpg-group__row ttrpg-group__row--action">
                    <RowLabel label="Open the demo map" icon={faMap} hint="Walls, fog of war and two test players. No account needed." />
                </Link>
            </div>
        </Card>
    );
    const look = (
        <Card title="Look">
            <div className="ttrpg-group__card">
                <LookSettings />
            </div>
        </Card>
    );

    return (
        <Shell title="Sessions" home="/">
            <main className="ttrpg-dashboard">
                <header className="ttrpg-dashboard__header">
                    <h1>
                        <FontAwesomeIcon icon={faDiceD20} className="ttrpg-dashboard__mark" />
                        Tavrn
                    </h1>
                    <p>Battle maps for the table.</p>
                </header>

                {/* The account places the two among its own cards. */}
                {account ? (
                    <account.Account demo={demo} look={look} />
                ) : (
                    <>
                        {convexUrl ? <Loading>Loading</Loading> : <p className="ttrpg-dashboard__note">The backend is not set up yet, see README.md.</p>}
                        {/* With a backend it waits for the account, as a host never sees it. */}
                        {!convexUrl && demo}
                        {look}
                    </>
                )}
            </main>
        </Shell>
    );
}
