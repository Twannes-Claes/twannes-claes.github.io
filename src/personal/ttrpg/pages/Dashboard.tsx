import '../styles/ttrpg.css';
import '../styles/tavrn.css';

import { faMap, faRoute, faScroll } from '@fortawesome/free-solid-svg-icons';
import { Link } from 'react-router-dom';

import mark from '../icon/tavrn.svg?no-inline';
import { Card } from '../components/Card';
import { Loading } from '../components/Feedback';
import { LookSettings } from '../components/LookSettings';
import { RowLabel } from '../components/SettingGroup';
import { Shell } from '../components/Shell';
import { Trailer } from '../components/Trailer';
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
                <Trailer />
                <Link to="/tavrn/edit?demo" className="ttrpg-group__row ttrpg-group__row--action">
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
    const updates = (
        <Card title="Updates">
            <div className="ttrpg-group__card">
                <Link to="/tavrn/changelog" className="ttrpg-group__row ttrpg-group__row--action">
                    <RowLabel label="Changelog" icon={faScroll} hint="What changed with each update." />
                </Link>
                <Link to="/tavrn/roadmap" className="ttrpg-group__row ttrpg-group__row--action">
                    <RowLabel label="Roadmap" icon={faRoute} hint="What is planned next." />
                </Link>
            </div>
        </Card>
    );

    return (
        <Shell title="Sessions" home>
            <main className="ttrpg-dashboard ttrpg-menu">
                <header className="ttrpg-dashboard__header">
                    <h1>
                        <img src={mark} alt="" className="ttrpg-mark" />
                        Tavrn
                    </h1>
                    <p>Battle maps for the table.</p>
                </header>

                {/* The account places the cards among its own. Until it is there none show, or they would move. */}
                {account && <account.Account demo={demo} look={look} updates={updates} />}
                {!account && convexUrl && <Loading>Loading</Loading>}
                {!convexUrl && (
                    <>
                        <p className="ttrpg-dashboard__note">The backend is not set up yet, see README.md.</p>
                        {demo}
                        {look}
                        {updates}
                    </>
                )}
            </main>
        </Shell>
    );
}
