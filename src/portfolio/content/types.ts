import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import type { ReactNode } from 'react';

export type ProjectCategory = 'Professional Work' | 'Game Dev' | 'Game Jams';

export interface ProjectSection
{
    label: string;
    /** Rich copy. JSX, so emphasis and paragraph breaks stay real markup. */
    body?: ReactNode;
    /** Bullet points. ReactNode because some carry inline emphasis. */
    list?: ReactNode[];
}

export interface ProjectLink
{
    url: string;
    icon: IconDefinition;
    text: string;
}

/** The top of a project's page. Without footage it is a big picture. */
export interface ProjectClip
{
    /** Shown until the clip starts, and the only thing shown when there is none. */
    picture: string;
    /**
     * A silent MP4 that plays by itself, as a GIF cannot be paused. Steam makes one of six seconds
     * from every trailer on its store.
     */
    footage?: string;
    /** The full video as an MP4, behind a button, for a trailer that is on Steam and not on YouTube. */
    fullVideo?: string;
    /** The full video, behind a button. Without footage it plays by itself, which starts slower. */
    youtubeId?: string;
    /** Seconds the YouTube video skips when it plays by itself, past a black or logo intro. */
    start?: number;
}

export interface ProjectImage
{
    src: string;
    /** What it shows, for who cannot see it. */
    alt: string;
}

export interface Project
{
    /** URL segment: 'adapta-solva' becomes /projects/adapta-solva. */
    slug: string;
    title: string;
    /** One sentence, shown by search engines and on a shared link. */
    description: string;
    /** What it is in a few words, on its card and under its title. */
    line: string;
    category: ProjectCategory;
    /** Hidden from the home page when false. Its page still exists. */
    active: boolean;
    /** Ascending, within the category. */
    order: number;
    cardImage: string;
    tags: string[];
    sections: ProjectSection[];
    links?: ProjectLink[];
    clip: ProjectClip;
    /** The gallery beside the text. */
    images?: ProjectImage[];
}
