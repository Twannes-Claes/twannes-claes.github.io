import { lazy, Suspense, useState } from 'react';

import type { ProjectImage } from '../content/types';

const ProjectLightbox = lazy(() => import('./ProjectLightbox'));

export function ProjectGallery({ images }: { images: ProjectImage[] })
{
    const [index, setIndex] = useState(-1);
    // Mounted from the first open on and kept, so closing still plays the lightbox's fade out.
    const [opened, setOpened] = useState(false);

    const open = (position: number) =>
    {
        setOpened(true);
        setIndex(position);
    };

    const close = () => setIndex(-1);

    return (
        <>
            <div className="accent-slab relative ms-[12%] flex h-fit flex-col gap-4 max-[768px]:ms-0">
                {images.map((image, position) => (
                    <button
                        key={image.src}
                        type="button"
                        onClick={() => open(position)}
                        aria-label={`Open picture: ${image.alt}`}
                        className="gallery-img"
                    >
                        <img src={image.src} alt={image.alt} loading="lazy" decoding="async" />
                    </button>
                ))}
            </div>

            {opened && (
                <Suspense fallback={null}>
                    <ProjectLightbox slides={images} index={index} onClose={close} />
                </Suspense>
            )}
        </>
    );
}
