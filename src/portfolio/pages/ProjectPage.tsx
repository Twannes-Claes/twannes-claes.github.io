import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { Fragment } from 'react';

import type { Project } from '../content/types';

import { Nav } from '../../shared/components/Nav';
import { Seo } from '../../shared/components/Seo';
import { TiltButton } from '../../shared/components/TiltButton';
import { site } from '../../shared/site';
import { ProjectClip } from '../components/ProjectClip';
import { ProjectGallery } from '../components/ProjectGallery';
import { ProjectPager } from '../components/ProjectPager';

export function ProjectPage({ project }: { project: Project })
{
    return (
        <>
            <Seo
                title={`${project.title} | ${site.author}`}
                description={project.description}
                // Most sites skip an SVG on a shared link, so an SVG card has a JPG beside it.
                image={site.url + project.cardImage.replace('.svg', '.jpg')}
                url={`${site.url}/projects/${project.slug}`}
                type="article"
            />
            <Nav back />

            <main className="container-page">
                <div className="mt-[clamp(2.5rem,2.5vw+1rem,4rem)]">
                    <ProjectClip project={project} />
                </div>

                {/* Without a gallery the text is one column, centred under the picture. */}
                <div className={`mt-[clamp(2.5rem,2vw+1rem,3.5rem)] ${project.images ? 'grid grid-cols-2 max-[768px]:grid-cols-1 max-[768px]:gap-12' : 'mx-auto max-w-[75ch]'}`}>
                    <div className={project.images && 'h-fit pe-[5%] max-[768px]:pe-0'}>
                        <h1 className="mb-2 text-[clamp(1.5rem,2vw+1rem,2.75rem)]">
                            {project.title}
                        </h1>
                        <p className="mb-6 text-[clamp(1.1rem,0.5vw+1rem,1.4rem)] leading-snug">{project.line}</p>

                        <div className="relative mb-14 flex w-fit flex-row flex-wrap gap-2">
                            {project.tags.map((tag) => (
                                <div key={tag} className="tag">
                                    {tag}
                                </div>
                            ))}
                        </div>

                        <div className="rich-text mb-14">
                            {/* Fragments, not wrapper divs, so .tag--label:first-child
                                matches only the very first label. */}
                            {project.sections.map((section) => (
                                <Fragment key={section.label}>
                                    <h2 className="tag tag--label">{section.label}</h2>
                                    {section.body}
                                    {section.list && (
                                        <ul className="prose-list">
                                            {section.list.map((item, i) => (
                                                <li key={i}>{item}</li>
                                            ))}
                                        </ul>
                                    )}
                                </Fragment>
                            ))}
                        </div>

                        {project.links && project.links.length > 0 && (
                            <div className="mt-14 flex flex-row flex-wrap gap-6">
                                {project.links.map((link) => (
                                    <TiltButton key={link.url}>
                                        <a href={link.url} target="_blank" rel="noreferrer">
                                            <FontAwesomeIcon icon={link.icon} />
                                            {link.text}
                                        </a>
                                    </TiltButton>
                                ))}
                            </div>
                        )}
                    </div>

                    {project.images && <ProjectGallery images={project.images} />}
                </div>

                <ProjectPager project={project} />
            </main>
        </>
    );
}
