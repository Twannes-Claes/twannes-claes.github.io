import '../styles/ttrpg.css';
import '../styles/tavrn.css';

import { useLocation } from 'react-router-dom';

import changelog from '../CHANGELOG.md?raw';
import roadmap from '../ROADMAP.md?raw';
import { Card } from '../components/Card';
import { Shell } from '../components/Shell';
import { newestRelease, parseNotes, splitBold } from '../services/notes';

/** A line of the file, with its bold pieces bold. */
function Line({ text }: { text: string })
{
    return splitBold(text).map((piece, index) => (index % 2 ? <strong key={index}>{piece}</strong> : piece));
}

/**
 * The changelog and the roadmap, CHANGELOG.md and ROADMAP.md shown as cards of rows, like patch
 * notes. Public and signed out, so nothing of the account or Convex loads here.
 */
export default function Notes()
{
    const isRoadmap = useLocation().pathname.includes('roadmap');
    const title = isRoadmap ? 'Roadmap' : 'Changelog';
    const description = isRoadmap ? 'What is planned next.' : 'What changed with each update.';
    const entries = parseNotes(isRoadmap ? roadmap : changelog);
    const release = isRoadmap ? null : newestRelease(entries);
    const preview = release
        ? { title: `What's new in Tavrn ${release.version}`, description: release.changes || description }
        : { title: `${title} | Tavrn`, description };

    return (
        <Shell title={title} preview={preview}>
            <main className="ttrpg-dashboard">
                <header className="ttrpg-dashboard__header">
                    <h1>{title}</h1>
                    <p>{description}</p>
                </header>

                {!entries.length && <p className="ttrpg-dashboard__note">Nothing here yet.</p>}
                {/* The newest open, older ones folded until opened. */}
                {entries.map((entry, index) => (
                    <Card key={entry.title} title={entry.title} folded={index > 0}>
                        <div className="ttrpg-groups">
                            {entry.text.map((line) => (
                                <p key={line} className="ttrpg-dashboard__note">
                                    <Line text={line} />
                                </p>
                            ))}
                            {entry.parts.map((part) => (
                                <section key={part.title} className="ttrpg-group" aria-label={part.title || undefined}>
                                    {part.title && <h3 className="ttrpg-group__title">{part.title}</h3>}
                                    <ul className="ttrpg-group__card">
                                        {part.items.map((item) => (
                                            <li key={item} className="ttrpg-group__row">
                                                <span>
                                                    <Line text={item} />
                                                </span>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            ))}
                        </div>
                    </Card>
                ))}
            </main>
        </Shell>
    );
}
