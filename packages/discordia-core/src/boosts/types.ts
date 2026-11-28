export type BoostLevel = 0 | 1 | 2 | 3;

export interface BoostBenefits {
  emojiCapacity: number;
  customBanner: boolean;
}

export interface BoostLevelInfo {
  level: BoostLevel;
  requiredBoosts: number;
  benefits: BoostBenefits;
}

export interface ServerBoosts {
  serverId: string;
  boostCount: number;
  level: BoostLevel;
  benefits: BoostBenefits;
  nextLevel: (BoostLevelInfo & { missingBoosts: number }) | null;
  levels: BoostLevelInfo[];
  myBoosts: { id: string; pricePoints: number; boostedAt: string }[];
}

export interface BoostMutation extends ServerBoosts {
  boostId: string;
  levelChanged: boolean;
}

/** Precio de un boost y saldo del usuario (billing). Los importes son enteros en string. */
export interface BoostQuote {
  pricePoints: string;
  balance: string;
  missingPoints: string;
}
