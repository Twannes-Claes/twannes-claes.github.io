import { faCirclePlay } from '@fortawesome/free-regular-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { useState, type FocusEvent, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';

import type { Project } from '../content/types';

import { useMediaQuery } from '../../shared/hooks/useMediaQuery';
import { usePictureTransition } from '../hooks/usePictureTransition';

/** A picture and a line. The project's clip plays over the picture while someone points at it. */
export function ProjectCard({ project }: { project: Project })
{
    const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
    const pictureTransition = usePictureTransition(project.slug);
    const [previewing, setPreviewing] = useState(false);

    // A tap also enters the card, right before it opens the project.
    const onPointerEnter = (event: PointerEvent) => setPreviewing(event.pointerType === 'mouse');
    const stop = () => setPreviewing(false);

    // Pressing the mouse focuses the card too. Taking the clip away then would lose the click on it.
    const onFocus = (event: FocusEvent) =>
    {
        if (event.currentTarget.matches(':focus-visible'))
            setPreviewing(true);

    };

    const { footage } = project.clip;

    return (
        <Link
            to={`/projects/${project.slug}`}
            state={{ stepsFromHome: 1 }}
            viewTransition
            onPointerEnter={onPointerEnter}
            onPointerLeave={stop}
            onFocus={onFocus}
            onBlur={stop}
            className="group relative grow rounded-lg border-2 border-edge bg-bg p-6 transition-transform duration-300 hover:z-1 hover:scale-[1.025] max-[668px]:p-4"
        >
            <div className="project-picture relative aspect-[330/260] overflow-hidden" style={pictureTransition}>
                <img
                    src={project.cardImage}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                />
                {footage && previewing && !reducedMotion && (
                    <video
                        src={footage}
                        autoPlay
                        muted
                        loop
                        playsInline
                        aria-hidden
                        className="absolute inset-0 h-full w-full object-cover"
                    />
                )}
            </div>

            <div className="mt-4 flex items-start justify-between gap-3 text-[22px] leading-tight">
                <h3 className="font-semibold tracking-[-0.01em]">{project.title}</h3>
                {/* Hints at the clip, only where one plays on hover. */}
                {footage && (
                    <span className="hidden opacity-50 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100 motion-safe:[@media(hover:hover)]:block">
                        <FontAwesomeIcon icon={faCirclePlay} className="text-lg" />
                    </span>
                )}
            </div>
            <p className="mt-2">{project.line}</p>
        </Link>
    );
}
