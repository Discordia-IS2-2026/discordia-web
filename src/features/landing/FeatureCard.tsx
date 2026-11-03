import type { CSSProperties } from 'react';

import { Icon } from '../../ui/Icon';
import type { IconName } from '../../ui/Icon';

interface FeatureCardProps {
  icon: IconName;
  title: string;
  description: string;
  /** Posición en la grilla, para escalonar la entrada. */
  index: number;
}

export function FeatureCard({ icon, title, description, index }: FeatureCardProps) {
  return (
    <li
      className="stagger animate-card-in-slow rounded-[1.2rem] border border-white/10 bg-surface/80 p-6 [--stagger-delay:200ms]"
      style={{ '--i': index } as CSSProperties}
    >
      <span className="grid h-11 w-11 place-items-center rounded-xl bg-primary-500/15 text-primary-300">
        <Icon name={icon} size={22} />
      </span>
      <h3 className="mt-4 text-base font-bold text-fg">{title}</h3>
      <p className="mt-1.5 text-sm leading-normal text-fg-muted">{description}</p>
    </li>
  );
}
