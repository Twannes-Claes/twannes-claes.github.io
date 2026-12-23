/**
 * Where the Convex backend lives. Not secret: every call is checked on the server, see
 * convex/access.ts. `npx convex dev` puts the development deployment's address in .env.local,
 * which only this machine has; the built site falls back to production, pasted here from the
 * Convex dashboard, see README.md.
 */
// Optional, since map/map.check.ts runs this under plain Node, which has no import.meta.env.
export const convexUrl: string = import.meta.env?.VITE_CONVEX_URL || 'https://diligent-dog-371.convex.cloud';

/** Where the HTTP routes in convex/http.ts answer: the deployment's address on .site, not .cloud. */
export const siteUrl: string = import.meta.env?.VITE_CONVEX_SITE_URL || convexUrl.replace(/\.cloud$/, '.site');

/**
 * The address to show a stored picture at. The backend keeps a picture as its storage id, so a
 * backup restored into another deployment still finds it, and the /picture route in
 * convex/http.ts sends the browser on to the file. Anything else, like the demo's own pictures
 * or one just picked on this screen, is already an address.
 */
export function pictureSrc(picture: string): string
{
    return /^[a-z0-9]{20,}$/.test(picture) ? `${siteUrl}/picture/${picture}` : picture;
}
