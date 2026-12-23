import type { CutOut } from '../types';

/** How tall a figure that sticks out stands to begin with, in hole heights, when it is narrow enough. */
export const headroom = 1.35;
/** How far the slider goes. The rows around a token leave no room for more. */
export const tallest = 1.5;
/** Half as wide as it shows at most, in hole radii, to the middle of the coloured band. */
export const sideroom = 1.14;

/** A picture from before the cut out was saved: cut to its shape, and only that shape says so. */
export const bakedCutOut: CutOut = { out: headroom, width: 1, height: 1, below: 0, aside: 0 };

/** Where the outline leaves the hole's edge, in radians under the middle. */
const leaves = 0.6;
const [along, down] = [Math.cos(leaves), Math.sin(leaves)];
/** Where the line along the edge there meets the side: bent around that, it has no corner. */
const bend = (1 - sideroom * along) / down;

/**
 * What shows of a picture that sticks out, as an SVG path around a hole of radius 1: round along the
 * hole's bottom, then eased out over the band to both sides and up past the top.
 */
export const outline = `M ${sideroom} -3 V -0.4 Q ${sideroom} ${bend} ${along} ${down} A 1 1 0 0 1 ${-along} ${down} Q ${-sideroom} ${bend} ${-sideroom} -0.4 V -3 Z`;

/** The tallest a figure stands with all of it inside the outline, where the switch starts it. */
export function fitOut({ width, height }: CutOut): number
{
    return Math.min(headroom, (sideroom * height) / width);
}

/** Where a picture goes so its figure stands on the hole's bottom, around a hole of radius 1. */
export function placed({ out, height, below, aside }: CutOut): { middle: number; top: number; height: number }
{
    const tall = (2 * out) / height;

    return { middle: -aside * tall, top: 1 - tall * (1 - below), height: tall };
}

export const within = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value || 0));

/** Keeps what a browser sent drawable. Empty without one, so spreading it leaves the saved one be. */
export function cleanCutOut(cutOut: CutOut | undefined): { cutOut?: CutOut }
{
    if (!cutOut)
        return {};

    return {
        cutOut: {
            out: within(cutOut.out, 0, tallest),
            width: within(cutOut.width, 0.001, 20),
            height: within(cutOut.height, 0.001, 1),
            below: within(cutOut.below, 0, 1),
            aside: within(cutOut.aside, -10, 10),
        },
    };
}
