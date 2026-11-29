import { describe, expect, it } from 'vitest';

import { ApiError } from '../api/client';
import {
  boostLevelSummary,
  unlockedBenefitLines,
  boostErrorMessage,
  boostProgress,
  boostSuccessMessage,
  canAffordBoost,
  MAX_BOOSTS_PER_BATCH,
  maxAffordableBoosts,
  insufficientPointsFrom,
  nextLevelLabel,
  withdrawSuccessMessage,
} from './boostState';
import type { BoostMutation, ServerBoosts } from './types';

const levels: ServerBoosts['levels'] = [
  { level: 1, requiredBoosts: 5, benefits: { emojiCapacity: 100, customBanner: false } },
  { level: 2, requiredBoosts: 15, benefits: { emojiCapacity: 150, customBanner: true } },
  { level: 3, requiredBoosts: 30, benefits: { emojiCapacity: 250, customBanner: true } },
];

const summary = (boostCount: number, level: ServerBoosts['level']): ServerBoosts => {
  const next = levels.find((candidate) => candidate.level > level);
  return {
    serverId: 's',
    boostCount,
    level,
    benefits: { emojiCapacity: 50, customBanner: false },
    nextLevel: next ? { ...next, missingBoosts: next.requiredBoosts - boostCount } : null,
    levels,
    myBoosts: [],
  };
};

describe('boostState', () => {
  it('describes the progress towards the next level', () => {
    expect(nextLevelLabel(summary(4, 0))).toBe('Falta 1 boost para el nivel 1');
    expect(nextLevelLabel(summary(10, 1))).toBe('Faltan 5 boosts para el nivel 2');
    expect(nextLevelLabel(summary(31, 3))).toBe('El servidor alcanzó el nivel máximo');
    expect(boostProgress(summary(10, 1))).toBe(0.5);
    expect(boostProgress(summary(0, 0))).toBe(0);
    expect(boostProgress(summary(31, 3))).toBe(1);
  });

  it('US nivel CA1: summarizes the level and its unlocked benefits', () => {
    expect(boostLevelSummary(summary(7, 1))).toBe('Nivel 1 · 7 boosts');
    expect(boostLevelSummary(summary(1, 0))).toBe('Sin nivel · 1 boost');
    expect(unlockedBenefitLines(summary(3, 0))).toEqual([]);
    expect(
      unlockedBenefitLines({
        ...summary(16, 2),
        benefits: { emojiCapacity: 150, customBanner: true },
      }),
    ).toEqual(['Hasta 150 emojis personalizados', 'Banner personalizado del servidor']);
  });

  it('CA2: reads the missing points of a 402', () => {
    const error = new ApiError('no', 402, {
      code: 'BOOST_INSUFFICIENT_POINTS',
      missingPoints: 70,
    });
    expect(insufficientPointsFrom(error)).toBe(70);
    expect(boostErrorMessage(error, 'x')).toBe('Te faltan 70 puntos para boostear este servidor.');
    expect(insufficientPointsFrom(new ApiError('no', 403, { code: 'X' }))).toBeNull();
    expect(canAffordBoost({ pricePoints: '100', balance: '30', missingPoints: '70' })).toBe(false);
    expect(canAffordBoost({ pricePoints: '100', balance: '300', missingPoints: '0' })).toBe(true);
    expect(canAffordBoost(null)).toBe(false);
  });

  it('CA3/CA4: announces level changes', () => {
    const up = { ...summary(5, 1), boostId: 'b', levelChanged: true } as BoostMutation;
    expect(boostSuccessMessage(up)).toBe('¡Gracias! El servidor subió al nivel 1.');
    expect(boostSuccessMessage({ ...up, levelChanged: false })).toBe(
      '¡Gracias por boostear el servidor!',
    );
    const down = { ...summary(14, 1), boostId: 'b', levelChanged: true } as BoostMutation;
    expect(withdrawSuccessMessage(down)).toBe('Retiraste tu boost. El servidor bajó a nivel 1.');
  });

  it('explains a charge that billing did not confirm', () => {
    const error = new ApiError('no', 503, { code: 'BOOST_CHARGE_UNAVAILABLE' });
    expect(boostErrorMessage(error, 'x')).toMatch(/No pudimos cobrar los puntos/);
  });

  it('counts how many boosts the balance can pay, capped per batch', () => {
    const q = (balance: string) => ({ pricePoints: '100', balance, missingPoints: '0' });
    expect(maxAffordableBoosts(null)).toBe(0);
    expect(maxAffordableBoosts(q('99'))).toBe(0);
    expect(maxAffordableBoosts(q('350'))).toBe(3);
    expect(maxAffordableBoosts(q('49100'))).toBe(MAX_BOOSTS_PER_BATCH);
    expect(maxAffordableBoosts({ pricePoints: '0', balance: '5', missingPoints: '0' })).toBe(0);
  });
});
