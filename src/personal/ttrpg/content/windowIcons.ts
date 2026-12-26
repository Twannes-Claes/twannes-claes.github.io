import type { IconDefinition, IconName } from '@fortawesome/free-solid-svg-icons';

/** Our own icons for what Font Awesome has none of, in its format, so the map and the menus can both use them. */
const own = (name: string, width: number, path: string): IconDefinition => ({ prefix: 'fak', iconName: name as IconName, icon: [width, 512, [], '', path] });

/** A window without light: a closed eye, as nobody sees through it. */
export const closedEye = own('closed-eye', 576, 'M88.3 114.3Q288 339.2 487.7 114.3A36.6 36.6 0 0 1 541.8 163.6Q288 436.2 34.2 163.6A36.6 36.6 0 0 1 88.3 114.3ZM182.5 238.7L114.2 342.5A36.6 36.6 0 0 1 53.1 302.3L121.4 198.4ZM324.6 263.3L324.6 387.7A36.6 36.6 0 0 1 251.4 387.7L251.4 263.3ZM454.6 198.4L522.9 302.3A36.6 36.6 0 0 1 461.8 342.5L393.5 238.7Z');
/** Arched, so it does not look like a door. */
export const closedWindow = own('closed-window', 477, 'M215.8 0V193.3H62.7V165.6A175.7 175.7 0 0 1 215.8 0ZM261 0V193.3H414.1V165.6A175.7 175.7 0 0 0 261 0ZM62.7 238.4H215.8V419.1H62.7ZM261 238.4H414.1V419.1H261ZM0 449.3H476.9V512H0Z');
/** The empty arch, with both its halves swung to the sides. */
export const openWindow = own('open-window', 562, 'M175.7 401.6V123A105.4 105.4 0 0 1 386.5 123V401.6H343.8V123A62.7 62.7 0 0 0 218.4 123V401.6ZM140.5 107.9L0 32.6V444.2L140.5 384ZM421.6 107.9L562.2 32.6V444.2L421.6 384ZM105.4 431.7H456.8V494.4H105.4Z');
