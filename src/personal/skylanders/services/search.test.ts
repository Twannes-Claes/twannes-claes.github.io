import { expect, test } from 'vitest';

import type { Skylander } from '../types';

import { arrange, type Sort } from './search';

const figure = (name: string, count: number, addedAt: number, game: string) =>
    ({ name, count, addedAt, game }) as Skylander;

const items = [
    figure('Tree Rex', 1, 3, 'Giants'),
    figure('Spyro', 2, 1, "Spyro's Adventure"),
    figure('Hex', 1, 2, ''),
];

test('the cards are found by a part of their name, and sorted with the name as second', () =>
{
    const names = (query: string, sort: Sort) => arrange(items, query, sort).map((item) => item.name);

    expect(names(' EX ', 'name')).toEqual(['Hex', 'Tree Rex']);
    expect(names('', 'newest')).toEqual(['Tree Rex', 'Hex', 'Spyro']);
    expect(names('', 'copies')).toEqual(['Spyro', 'Hex', 'Tree Rex']);
    expect(names('', 'game')).toEqual(['Spyro', 'Tree Rex', 'Hex']);
    expect(names('kaos', 'name')).toEqual([]);
});
