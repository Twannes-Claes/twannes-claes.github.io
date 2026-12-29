import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';

import type { Project } from '../content/types';

import { allProjects } from '../content/projects';
import { usePictureTransition } from '../hooks/usePictureTransition';

interface PagerLinkProps
{
    project: Project;
    label: string;
    /** Mirrored, with the picture on the right. */
    next?: boolean;
}

function PagerLink({ project, label, next = false }: PagerLinkProps)
{
    const pictureTransition = usePictureTransition(project.slug);
    // Only the picture that was clicked grows. The one of the project being left would shrink in here.
    const [opening, setOpening] = useState(false);
    const steps: number | undefined = useLocation().state?.stepsFromHome;

    return (
        <Link
            to={`/projects/${project.slug}`}
            // Without a home page behind this one there is still none after it.
            state={steps && { stepsFromHome: steps + 1 }}
            viewTransition
            onClick={() => setOpening(true)}
            className={`relative flex grow items-center gap-4 rounded-lg border-2 border-edge bg-bg p-4 transition-transform duration-300 hover:z-1 hover:scale-[1.025] ${next ? 'flex-row-reverse text-end' : ''}`}
        >
            <div
                className="project-picture aspect-[330/260] w-[clamp(96px,14vw,180px)] shrink-0 overflow-hidden"
                style={opening ? pictureTransition : undefined}
            >
                <img
                    src={project.cardImage}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                />
            </div>
            <div className="min-w-0 grow">
                <div>{label}</div>
                <div className="text-[clamp(1.1rem,1vw+0.75rem,1.4rem)] leading-tight font-semibold">
                    {project.title}
                </div>
            </div>
        </Link>
    );
}

/** The projects before and after this one, in the home page's order and around at the ends. */
export function ProjectPager({ project }: { project: Project })
{
    const shown = allProjects.filter(({ active }) => active);
    const position = shown.indexOf(project);
    const previous = shown.at(position - 1);
    const next = shown[(position + 1) % shown.length];

    return (
        <nav
            aria-label="More projects"
            className="accent-slab accent-slab--cards mt-[clamp(6rem,5vw+2.5rem,9rem)] mb-[clamp(4rem,2.5vw+2.5rem,6.25rem)] grid grid-cols-2 gap-8 max-[668px]:grid-cols-1"
        >
            {previous && (
                <div className="flex">
                    <PagerLink project={previous} label="Previous project" />
                </div>
            )}
            <div className="flex">
                <PagerLink project={next} label="Next project" next />
            </div>
        </nav>
    );
}
