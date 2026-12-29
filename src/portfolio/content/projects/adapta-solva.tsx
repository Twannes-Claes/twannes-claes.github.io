import { faItchIo, faSteam } from '@fortawesome/free-brands-svg-icons';

import type { Project } from '../types';

export const adaptaSolva: Project = {
    slug: 'adapta-solva',
    title: 'Adapta Solva',
    description:
        'A six-month team project in Unity, on Steam and itch.io, where Twannes Claes did most of the programming.',
    line: 'A six-month team game, out on Steam.',
    category: 'Game Dev',
    active: true,
    order: 10,
    cardImage: '/assets/projects/adapta-solva/card.webp',
    tags: ['Unity', 'C#', 'Perforce', 'Team'],
    sections:
    [
        {
            label: 'The Project',
            body: (
                <>
                    Adapta Solva was a group project I worked on for <strong>six months</strong>. As
                    part of the team,{' '}
                    <strong>I took on the majority of the programming work</strong>, gaining
                    valuable experience in a professional group setting where communication and
                    collaboration were key. This project helped me grow both my technical skills and
                    my ability to work effectively with a team toward a common goal.
                </>
            ),
        },
        {
            label: 'My Implementations',
            list:
            [
                'Interactable item/treasure system',
                'Transparent camera dithering',
                'Custom player/input movement system',
                'Wall climbing ability',
                'Door/Button interactions',
                'Optimizing game performance',
            ],
        },
    ],
    links:
    [
        { url: 'https://kayahx.itch.io/adapta-solva', icon: faItchIo, text: 'Play on itch.io' },
        {
            url: 'https://store.steampowered.com/app/2752680/Adapta_Solva/',
            icon: faSteam,
            text: 'Play on Steam',
        },
    ],
    clip:
    {
        picture: '/assets/projects/adapta-solva/gallery-1.webp',
        // Skips the second of black it opens on.
        footage: 'https://video.akamai.steamstatic.com/store_trailers/256991013/microtrailer.mp4#t=1',
        youtubeId: 'YdgIpqYobBI',
    },
    images:
    [
        {
            src: '/assets/projects/adapta-solva/gallery-1.webp',
            alt: 'A small character by a pond in a dark forest',
        },
        {
            src: '/assets/projects/adapta-solva/gallery-2.webp',
            alt: 'A walled garden with a water channel and a large round dial on the wall',
        },
        {
            src: '/assets/projects/adapta-solva/gallery-3.webp',
            alt: 'A garden by a pond, with a glowing symbol on a stone',
        },
    ],
};
