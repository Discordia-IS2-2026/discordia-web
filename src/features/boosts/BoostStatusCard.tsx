import {
  boostLevelSummary,
  boostProgress,
  nextLevelLabel,
  unlockedBenefitLines,
  useServerBoosts,
} from '@discordia/core';
import type { ServerBoosts } from '@discordia/core';
import { Icon } from '../../ui/Icon';

interface BoostStatusCardProps {
  serverId: string;
  onOpen: () => void;
  /** Para tests; por defecto boostsApi.get. */
  load?: (serverId: string, signal?: AbortSignal) => Promise<ServerBoosts>;
}

/**
 * Nivel de boost en la información del servidor (US "ver nivel"): nivel actual,
 * boosts acumulados y cuánto falta. Al tocarla se abre el detalle. Si no se pudo
 * cargar queda el acceso de siempre.
 */
export function BoostStatusCard({ serverId, onOpen, load }: BoostStatusCardProps) {
  const boosts = useServerBoosts(serverId, load);
  if (!boosts) {
    return (
      <button
        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-fg-muted transition-colors hover:bg-white/5 hover:text-fg"
        onClick={onOpen}
        type="button"
      >
        <Icon name="sparkles" size={18} /> Boosts del servidor
      </button>
    );
  }
  const unlocked = unlockedBenefitLines(boosts);
  return (
    <button
      aria-label={`Boosts del servidor: ${boostLevelSummary(boosts)}. ${nextLevelLabel(boosts)}`}
      className="grid w-full gap-1.5 rounded-xl bg-white/5 p-3 text-left text-xs transition-colors hover:bg-white/10"
      onClick={onOpen}
      type="button"
    >
      <span className="flex items-center gap-2 text-sm font-bold">
        <Icon className="text-primary-300" name="sparkles" size={16} />
        {boostLevelSummary(boosts)}
      </span>
      <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <span
          className="block h-full rounded-full bg-primary-400"
          style={{ width: `${boostProgress(boosts) * 100}%` }}
        />
      </span>
      <span className="text-fg-subtle">{nextLevelLabel(boosts)}</span>
      {unlocked.length > 0 && <span className="text-fg-subtle">{unlocked.join(' · ')}</span>}
    </button>
  );
}
