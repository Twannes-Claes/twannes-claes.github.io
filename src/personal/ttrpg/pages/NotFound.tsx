import '../styles/ttrpg.css';
import '../styles/tavrn.css';

import { Link } from 'react-router-dom';

import { Shell } from '../components/Shell';

/** Tavrn's own, as the portfolio's leads to the portfolio, which the installed app never shows. */
export default function NotFound()
{
    return (
        <Shell title="Page not found">
            <main className="ttrpg-placeholder">
                <h1>Page not found</h1>
                <p>
                    <Link to="/tavrn" className="ttrpg-link">
                        Back to Tavrn
                    </Link>
                </p>
            </main>
        </Shell>
    );
}
