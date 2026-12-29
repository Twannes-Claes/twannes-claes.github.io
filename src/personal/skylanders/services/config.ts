/*
 * None of this is secret. The addresses only name the projects, and the server decides who may read
 * or write, see convex/auth.ts, so it is safe in a public repo.
 */

/** The deployment that holds the real collection, unless a local one is being tried. */
export const convexUrl: string = import.meta.env.VITE_SKYLANDERS_CONVEX_URL || 'https://graceful-panda-469.convex.cloud';
