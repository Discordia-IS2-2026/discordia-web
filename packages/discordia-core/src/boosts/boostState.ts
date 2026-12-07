import { ApiError } from '../api/client';
import { getUserErrorMessage } from '../api/userError';
import type { BoostLevel, BoostMutation, BoostQuote, ServerBoosts } from './types';

export const BOOST_LEVEL_NAMES: Readonly<Record<BoostLevel, string>> = {
  0: 'Sin nivel',
  1: 'Nivel 1',
  2: 'Nivel 2',
  3: 'Nivel 3',
};

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const boostCountLabel = (count: number) => plural(count, 'boost', 'boosts');
export const pointsLabel = (points: number | string) => {
  const value = typeof points === 'string' ? Number(points) : points;
  return plural(value, 'punto', 'puntos');
};

/** Beneficios de un nivel en castellano, para listarlos. */
export const boostBenefitLines = (level: BoostLevel, emojiCapacity: number): string[] => {
  const lines = [`Hasta ${emojiCapacity} emojis personalizados`];
  if (level >= 2) lines.push('Banner personalizado del servidor');
  return lines;
};

/** CA1: beneficios que el servidor tiene desbloqueados hoy (vacío en el nivel 0). */
export const unlockedBenefitLines = (boosts: ServerBoosts): string[] =>
  boosts.level === 0 ? [] : boostBenefitLines(boosts.level, boosts.benefits.emojiCapacity);

/** Resumen corto para la información del servidor: "Nivel 1 · 7 boosts". */
export const boostLevelSummary = (boosts: ServerBoosts): string =>
  `${BOOST_LEVEL_NAMES[boosts.level]} · ${boostCountLabel(boosts.boostCount)}`;

/** "Faltan 3 boosts para el nivel 2" o el aviso de nivel máximo. */
export const nextLevelLabel = (boosts: ServerBoosts): string => {
  if (!boosts.nextLevel) return 'El servidor alcanzó el nivel máximo';
  const { missingBoosts, level } = boosts.nextLevel;
  const verb = missingBoosts === 1 ? 'Falta' : 'Faltan';
  return `${verb} ${boostCountLabel(missingBoosts)} para el ${BOOST_LEVEL_NAMES[level].toLowerCase()}`;
};

/** Progreso (0 a 1) hacia el próximo nivel. */
export const boostProgress = (boosts: ServerBoosts): number => {
  if (!boosts.nextLevel) return 1;
  const previous = boosts.levels.find((level) => level.level === boosts.level)?.requiredBoosts ?? 0;
  const span = boosts.nextLevel.requiredBoosts - previous;
  return span > 0 ? Math.min(1, Math.max(0, (boosts.boostCount - previous) / span)) : 0;
};

/** CA2: con el presupuesto de billing, ¿alcanza el saldo? */
export const canAffordBoost = (quote: BoostQuote | null): boolean =>
  quote !== null && quote.missingPoints === '0';

/** Tope de boosts por tanda, para no disparar decenas de cobros de un clic. */
export const MAX_BOOSTS_PER_BATCH = 30;

/** Cuántos boosts alcanza a pagar el saldo (con el tope por tanda). */
export const maxAffordableBoosts = (quote: BoostQuote | null): number => {
  if (!quote) return 0;
  const price = Number(quote.pricePoints);
  const balance = Number(quote.balance);
  if (!Number.isFinite(price) || !Number.isFinite(balance) || price <= 0) return 0;
  return Math.min(MAX_BOOSTS_PER_BATCH, Math.max(0, Math.floor(balance / price)));
};

export const insufficientPointsMessage = (missingPoints: number | string) =>
  `Te faltan ${pointsLabel(missingPoints)} para boostear este servidor.`;

/** Mensaje de éxito; avisa si el boost subió el nivel (CA3). */
export const boostSuccessMessage = (result: BoostMutation, count = 1): string => {
  const thanks = count > 1 ? `¡Gracias por los ${count} boosts!` : '¡Gracias!';
  return result.levelChanged
    ? `${thanks} El servidor subió al ${BOOST_LEVEL_NAMES[result.level].toLowerCase()}.`
    : count > 1
      ? thanks
      : '¡Gracias por boostear el servidor!';
};

export const withdrawSuccessMessage = (result: BoostMutation): string =>
  result.levelChanged
    ? `Retiraste tu boost. El servidor bajó a ${BOOST_LEVEL_NAMES[result.level].toLowerCase()}.`
    : 'Retiraste tu boost.';

/** Saldo faltante de un 402 BOOST_INSUFFICIENT_POINTS, o null si es otro error. */
export const insufficientPointsFrom = (error: unknown): number | null => {
  if (!(error instanceof ApiError) || error.status !== 402) return null;
  if (error.body?.code !== 'BOOST_INSUFFICIENT_POINTS') return null;
  const missing = error.body.missingPoints;
  return typeof missing === 'number' && Number.isFinite(missing) ? missing : null;
};

export const boostErrorMessage = (error: unknown, fallback: string): string => {
  const missing = insufficientPointsFrom(error);
  if (missing !== null) return insufficientPointsMessage(missing);
  if (error instanceof ApiError) {
    if (error.body?.code === 'BOOST_CHARGE_UNAVAILABLE')
      return 'No pudimos cobrar los puntos ahora. Si se descontaron, el boost aparece al volver a abrir esta pantalla.';
    if (error.status === 403 && error.body?.code === 'CUSTOM_BANNER_LOCKED')
      return 'El banner personalizado se desbloquea en el nivel 2 de boosts (15 boosts).';
  }
  return getUserErrorMessage(error, fallback);
};
