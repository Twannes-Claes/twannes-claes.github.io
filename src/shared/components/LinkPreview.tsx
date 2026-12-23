import { Head } from 'vite-react-ssg';

interface LinkPreviewProps
{
    title: string;
    description: string;
    /** Absolute URL of a 1200 by 630 picture. */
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
            <meta property="og:image:width" content="1200" />
            <meta property="og:image:height" content="630" />
            <meta property="og:type" content={type} />
            {url && <meta property="og:url" content={url} />}

            <meta name="twitter:card" content="summary_large_image" />
            <meta name="twitter:title" content={title} />
            <meta name="twitter:description" content={description} />
            <meta name="twitter:image" content={image} />
        </Head>
    );
}
