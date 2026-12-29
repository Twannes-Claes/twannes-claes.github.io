import { Head } from 'vite-react-ssg';

import { site } from '../site';
import { LinkPreview } from './LinkPreview';

interface SeoProps
{
    /** Full <title>. Defaults to the site title. */
    title?: string;
    description?: string;
    /** Absolute URL of the share image. */
    image?: string;
    /** Absolute canonical URL for this page. Left out on the 404, which has no address of its own. */
    url?: string;
    type?: 'website' | 'article';
}

export function Seo({
    title = site.title,
    description = site.description,
    image = site.ogImage,
    url,
    type = 'website',
}: SeoProps)
{
    return (
        <>
            <Head>
                <title>{title}</title>
                <meta name="description" content={description} />
                {url && <link rel="canonical" href={url} />}
                <link rel="icon" href="/favicon.ico" sizes="any" />
            </Head>

            <LinkPreview title={title} description={description} image={image} url={url} type={type} />
        </>
    );
}
