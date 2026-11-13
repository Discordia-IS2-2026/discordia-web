import { useId, useLayoutEffect, useRef, useState } from 'react';

import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';

/**
 * Insignia del perfil propio. Solo se muestra con la cobertura que confirma
 * billing; que otros la vean necesita que users/servers expongan el estado
 * premium de cada usuario (hoy billing solo responde por el actor).
 */
export function PremiumBadge({ className }: { className?: string }) {
  const tooltipId = useId();
  const [showTooltip, setShowTooltip] = useState(false);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!showTooltip) return;
    const position = () => {
      const anchor = anchorRef.current;
      const tooltip = tooltipRef.current;
      if (!anchor || !tooltip) return;
      const rect = anchor.getBoundingClientRect();
      const dialog = anchor.closest('dialog')?.getBoundingClientRect();
      const width = tooltip.getBoundingClientRect().width;
      const leftEdge = Math.max(0, dialog?.left ?? 0) + 8;
      const rightEdge = Math.min(window.innerWidth, dialog?.right ?? window.innerWidth) - 8;
      const left = Math.max(
        leftEdge,
        Math.min(rect.left + (rect.width - width) / 2, rightEdge - width),
      );
      tooltip.style.left = `${left - rect.left}px`;
    };
    position();
    window.addEventListener('resize', position);
    return () => window.removeEventListener('resize', position);
  }, [showTooltip]);

  return (
    <span
      className={cx('relative inline-flex shrink-0 align-middle', className)}
      data-premium-badge=""
      ref={anchorRef}
    >
      <span
        aria-describedby={showTooltip ? tooltipId : undefined}
        aria-label="Discordia Premium"
        className="inline-flex h-6 w-6 items-center justify-center rounded-md text-premium-300 transition-colors hover:bg-premium-500/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-300"
        onBlur={() => setShowTooltip(false)}
        onFocus={() => setShowTooltip(true)}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && showTooltip) {
            event.stopPropagation();
            setShowTooltip(false);
          }
        }}
        onMouseEnter={() => setShowTooltip(true)}
        onMouseLeave={() => setShowTooltip(false)}
        role="img"
        tabIndex={0}
      >
        <Icon name="crown" size={16} />
      </span>
      {showTooltip && (
        <span
          className="pointer-events-none absolute bottom-full left-0 z-20 mb-2 w-max max-w-[calc(100vw-4rem)] rounded-lg bg-surface-tooltip px-3 py-2 text-center text-xs font-medium text-fg shadow-xl"
          id={tooltipId}
          ref={tooltipRef}
          role="tooltip"
        >
          Discordia Premium
        </span>
      )}
    </span>
  );
}
