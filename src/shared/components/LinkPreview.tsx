import { Head } from 'vite-react-ssg';

interface LinkPreviewProps
{
    title: string;
    description: string;
    /** Absolute URL of a picture, not an SVG. 1200 by 630 is shown without cropping. */
    image: string;
    /** Absolute canonical URL. Leave it out where the address says more than the page knows. */
    url?: string;
    type?: 'website' | 'article';
}

/** The card a chat app or social site shows for a link to the page. */
export function LinkPreview({ title, description, image, url, type = 'website' }: LinkPreviewProps)
{
    return (
        <Head>
            <meta property="og:title" content={title} />
            <meta property="og:description" content={description} />
            <meta property="og:image" content={image} />
            <meta property="og:type" content={type} />
            {url && <meta property="og:url" content={url} />}

            <meta name="twitter:card" content="summary_large_image" />
            <meta name="twitter:title" content={title} />
            <meta name="twitter:description" content={description} />
            <meta name="twitter:image" content={image} />
        </Head>
    );
}
