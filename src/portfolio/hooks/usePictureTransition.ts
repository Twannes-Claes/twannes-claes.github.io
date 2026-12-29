import type { CSSProperties } from 'react';
import { useViewTransitionState } from 'react-router-dom';

/**
 * Names a project's picture while its page opens or closes, so the browser grows one picture into
 * the other. Unnamed the rest of the time, as every named picture would move on its own.
 */
export function usePictureTransition(slug: string): CSSProperties | undefined
{
    const active = useViewTransitionState(`/projects/${slug}`);

    return active ? { viewTransitionName: `project-${slug}` } : undefined;
}
