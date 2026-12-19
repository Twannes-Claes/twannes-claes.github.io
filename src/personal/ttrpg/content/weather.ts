/** How intense a map's weather is until it is changed, and the least it can be. */
export const defaultIntensity = 0.5;
export const leastIntensity = 0.05;

/** An intensity kept in range, the default for one missing or not a number. */
export function cleanIntensity(intensity: number | undefined): number
{
    return intensity !== undefined && Number.isFinite(intensity) ? Math.min(1, Math.max(leastIntensity, intensity)) : defaultIntensity;
}

/** A sky kept in range, plain light for one missing or not a number. */
export function cleanSky(sky: number | undefined): number
{
    return sky !== undefined && Number.isFinite(sky) ? Math.min(1, Math.max(-1, sky)) : 0;
}
