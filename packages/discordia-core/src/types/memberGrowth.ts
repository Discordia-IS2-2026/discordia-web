import type { ServerActivityPeriod } from './serverActivity';

export interface MemberGrowthPoint {
  /** UTC calendar date (YYYY-MM-DD). */
  date: string;
  members: number;
}

export interface MemberGrowth {
  serverId: string;
  period: ServerActivityPeriod;
  from: string;
  to: string;
  points: MemberGrowthPoint[];
}

/** Shared chart geometry for Web SVG and React Native SVG. */
export function memberGrowthCoordinates(
  points: readonly MemberGrowthPoint[],
  width: number,
  height: number,
  padding = 16,
): { x: number; y: number }[] {
  const max = Math.max(1, ...points.map(({ members }) => members));
  return points.map(({ members }, index) => ({
    x: padding + (index / Math.max(1, points.length - 1)) * (width - padding * 2),
    y: height - padding - (members / max) * (height - padding * 2),
  }));
}
