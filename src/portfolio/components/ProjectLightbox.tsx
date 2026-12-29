import Lightbox from 'yet-another-react-lightbox';
import 'yet-another-react-lightbox/styles.css';

import type { ProjectImage } from '../content/types';

/*
 * Only ever loaded with a dynamic import from ProjectGallery.tsx, the first time a picture is
 * opened, so the lightbox and its styles stay out of the bundle every page loads.
 */

interface ProjectLightboxProps
{
    slides: ProjectImage[];
    /** The open slide, -1 while closed. */
    index: number;
    onClose: () => void;
}

export default function ProjectLightbox({ slides, index, onClose }: ProjectLightboxProps)
{
    return <Lightbox open={index >= 0} index={index} close={onClose} slides={slides} />;
}
