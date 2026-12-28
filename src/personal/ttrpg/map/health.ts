import type { BloodSettings, Condition, HealthState, HitKind, Stats, Token } from '../types';

import { conditionKind, isSave } from '../content/conditions.ts';

/*
 * Hit points, shared by the server and every screen, see "Health and stats" in PLAN.md. The game
 * master and a token's own player see its numbers; everyone else only how hurt it looks.
 */

/** Unhurt at full, then hurt, bloodied at half or less, critical at a quarter, down at 0. */
export function healthState(hp: number, maxHp: number): HealthState
{
    if (hp <= 0)
        return 'down';

    if (hp >= maxHp)
        return 'unhurt';

    if (hp * 4 <= maxHp)
        return 'critical';

    return hp * 2 <= maxHp ? 'bloodied' : 'hurt';
}

/**
 * HP after an attack or a heal of amount. Damage takes temp HP first, then HP down to 0. Healing
 * raises HP up to max and never touches temp HP, as in 5e.
 */
export function applyHit(stats: { hp: number; maxHp: number; tempHp?: number }, kind: HitKind, amount: number)
{
    const { hp, maxHp, tempHp = 0 } = stats;

    if (kind === 'heal')
        return { hp: Math.min(maxHp, hp + amount), tempHp };

    const absorbed = Math.min(tempHp, amount);

    return { hp: Math.max(0, hp - (amount - absorbed)), tempHp: tempHp - absorbed };
}

/**
 * Whether a player may damage a token, see Health and stats in PLAN.md: anyone while a fight is
 * on, out of one only themselves and their own summons, for a trap or a potion gone wrong. Healing is
 * always allowed, and the GM hits anything. Without an own token, the GM's own Player view, only in
 * a fight.
 */
export function mayHurt(fighting: boolean, own: string | null, target: Pick<Token, 'id' | 'summonOf'>): boolean
{
    return fighting || (own !== null && (target.id === own || target.summonOf === own));
}

/** A token's conditions at hp: above 0 without its death saves or Dying, see ConditionKind. */
export function conditionsAt(conditions: Condition[] | undefined, hp: number)
{
    return hp > 0 ? conditions?.filter((condition) => conditionKind(condition.id)?.atZero !== true) : conditions;
}

/**
 * What a hit does to a token: its HP after, null for one without numbers, which takes nothing,
 * whether it dies of it, a monster brought to 0, and whether it goes down, a player brought to 0
 * from above it, or a monster that goes down at 0. A summon dies like a monster. One at 0 is down
 * and stays; hit again there, it goes down no further. Healed above 0, its death saves go. With half
 * it saved: half the damage, rounded down as in 5e, so half of 1 is nothing. Never half a heal.
 */
export function hitOn(token: Pick<Token, 'kind' | 'hp' | 'maxHp' | 'tempHp' | 'downs' | 'summonOf' | 'conditions'>, kind: HitKind, amount: number, half = false)
{
    const { hp, maxHp, tempHp } = token;
    const points = half && kind === 'attack' ? Math.floor(amount / 2) : amount;
    const hit = hp !== undefined && maxHp !== undefined ? applyHit({ hp, maxHp, tempHp }, kind, points) : null;
    const after = hit && { ...hit, conditions: conditionsAt(token.conditions, hit.hp) };
    const zero = after !== null && after.hp === 0;
    const goesDown = (token.kind === 'player' && !token.summonOf) || token.downs === true;

    return { after, died: zero && !goesDown, downed: zero && goesDown && hp !== 0 };
}

/** A player's numbers after a rest: full HP, no temp HP and no conditions. Null without numbers. */
export function restedOn(token: Pick<Token, 'maxHp'>): HitStats | null
{
    return token.maxHp === undefined ? null : { hp: token.maxHp, tempHp: 0, conditions: [] };
}

/** The numbers a hit changes, see hitOn and undoneOn. */
export interface HitStats
{
    hp: number;
    tempHp: number;
    conditions?: Condition[];
}

/**
 * A token's numbers with a hit taken back, from what it had before and after. Untouched since, it
 * gets back exactly what it had. Healed, hit or edited since, only the hit's own change is taken
 * back, kept to 0 and its max, so what came after stays.
 */
export function undoneOn(token: Pick<Token, 'hp' | 'maxHp' | 'tempHp' | 'conditions'>, before: HitStats, after: HitStats): HitStats | null
{
    const { hp, maxHp, tempHp = 0 } = token;

    if (hp === undefined || maxHp === undefined)
        return null;

    if (hp === after.hp && tempHp === after.tempHp && JSON.stringify(token.conditions ?? []) === JSON.stringify(after.conditions ?? []))
        return before;

    const back = Math.min(maxHp, Math.max(0, hp + before.hp - after.hp));

    return { hp: back, tempHp: Math.max(0, tempHp + before.tempHp - after.tempHp), conditions: conditionsAt(token.conditions, back) };
}

/** How much wider than its token the pool a player goes down in is, so it shows around them. */
export const downedPool = 1.6;

/** All the blood, until the game master turns some off. */
export const defaultBlood: BloodSettings = { ground: true, wounds: true };

/** How hurt a token looks, from its numbers or, without them, what the server said. */
export function stateOf(token: Pick<Token, 'hp' | 'maxHp' | 'state'>): HealthState | undefined
{
    return token.hp !== undefined && token.maxHp ? healthState(token.hp, token.maxHp) : token.state;
}

/** A player, not a summon, at 0 HP, who makes death saves in 5e. */
export function downPlayer(token: Pick<Token, 'kind' | 'summonOf' | 'hp' | 'maxHp' | 'state'>)
{
    return token.kind === 'player' && !token.summonOf && stateOf(token) === 'down';
}

/**
 * A token as a screen that may not see its numbers gets it: only how hurt it looks. Whether a
 * monster goes down at 0 stays home too, as it tells whether a hit can kill it.
 */
export function withoutNumbers<T extends Token>(token: T): T
{
    const hidden = { hp: undefined, maxHp: undefined, tempHp: undefined, ac: undefined, perception: undefined, initiative: undefined, downs: undefined };

    return { ...token, ...hidden, state: stateOf(token) };
}

/**
 * A token that is not a player's own as they get it: without numbers, but for the HP and AC of
 * another player while the table shares those, see sharedHealth in types.ts. A summon keeps its own.
 */
export function othersNumbers<T extends Token>(token: T, shared: boolean): T
{
    const hidden = withoutNumbers(token);

    if (!shared || token.kind !== 'player' || token.summonOf)
        return hidden;

    const { hp, maxHp, tempHp, ac } = token;

    return { ...hidden, hp, maxHp, tempHp, ac };
}

/** A token as a player gets it while the GM keeps death saves from them, see isSave. */
export function withoutSaves<T extends Token>(token: T): T
{
    return { ...token, conditions: token.conditions?.filter((condition) => !isSave(condition)) };
}

/** The highest number each stat takes, past any creature in the common systems. HP stops at max. */
const statLimits = { maxHp: 9999, tempHp: 999, ac: 50, perception: 50 };

/** Stats as whole numbers in range, so a typo or a crafted call cannot store nonsense. */
export function cleanStats(stats: Stats): Stats
{
    const clean = (value: number, high: number, low = 0) =>
        Number.isFinite(value) ? Math.min(high, Math.max(low, Math.round(value))) : low;
    const maxHp = clean(stats.maxHp, statLimits.maxHp, 1);

    return {
        hp: clean(stats.hp, maxHp),
        maxHp,
        tempHp: clean(stats.tempHp, statLimits.tempHp),
        ac: clean(stats.ac, statLimits.ac),
        perception: clean(stats.perception, statLimits.perception),
        // Optional, left out when not given, and below zero too for a clumsy character.
        ...(stats.initiative === undefined || !Number.isFinite(stats.initiative) ? {} : { initiative: clean(stats.initiative, 30, -20) }),
        // Left out on the ground, so a token at 0 shows no badge.
        ...(clean(stats.elevation ?? 0, 9999) > 0 ? { elevation: clean(stats.elevation ?? 0, 9999) } : {}),
    };
}
