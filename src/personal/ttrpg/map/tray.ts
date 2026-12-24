import type { Token } from '../types';

/** What tells two of the same monster apart without making them different, or means nothing on the tray. */
const own: (keyof Token)[] = ['id', 'name', 'x', 'y', 'path', 'movedAt', 'hidden', 'tray'];

/** Monsters on the tray that are the same, drawn as one face with how many there are. */
export interface Stack
{
    /** The same for as long as any of them is left. */
    key: string;
    monsters: Token[];
}

/** Its name without its number. */
export const kindOf = (monster: Token) => monster.name.replace(/ \d+$/, '');

/** The same but for its number, so Ogre 2 and Ogre 3 stack and one renamed, hurt or changed does not. */
function keyOf(monster: Token): string
{
    const told = Object.entries(monster)
        .filter(([field, value]) => value !== undefined && !own.includes(field as keyof Token))
        .sort(([a], [b]) => a.localeCompare(b));

    return JSON.stringify([kindOf(monster), told]);
}

/** The tray's monsters stacked, in the order they came onto it, see Tray.tsx. */
export function stacksOf(monsters: Token[]): Stack[]
{
    const stacks = new Map<string, Token[]>();

    for (const monster of monsters)
    {
        const key = keyOf(monster);
        const stack = stacks.get(key);

        if (stack)
            stack.push(monster);
        else
            stacks.set(key, [monster]);

    }

    return [...stacks].map(([key, same]) => ({ key, monsters: same }));
}
