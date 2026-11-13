import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';

/**
 * Shared visual badge for own/public profiles. Callers use the corresponding
 * Billing coverage query; this component never fetches or assumes entitlement.
 */
export function PremiumBadge({
  className,
  floating = false,
}: {
  className?: string;
  floating?: boolean;
}) {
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
      const { width, height } = tooltip.getBoundingClientRect();
      const leftEdge = Math.max(0, dialog?.left ?? 0) + 8;
      const rightEdge = Math.min(window.innerWidth, dialog?.right ?? window.innerWidth) - 8;
      const left = Math.max(
        leftEdge,
        Math.min(rect.left + (rect.width - width) / 2, rightEdge - width),
      );
      tooltip.style.left = `${floating ? left : left - rect.left}px`;
      if (floating) {
        const top = rect.top - height - 8;
        tooltip.style.top = `${top >= Math.max(0, dialog?.top ?? 0) + 8 ? top : rect.bottom + 8}px`;
      }
    };
    position();
    window.addEventListener('resize', position);
    if (floating) window.addEventListener('scroll', position, true);
    return () => {
      window.removeEventListener('resize', position);
      window.removeEventListener('scroll', position, true);
    };
  }, [showTooltip, floating]);

  const tooltip = showTooltip && (
    <span
      className={cx(
        'pointer-events-none z-50 w-max max-w-[calc(100vw-4rem)] rounded-lg bg-surface-tooltip px-3 py-2 text-center text-xs font-medium text-fg shadow-xl',
        floating ? 'fixed' : 'absolute bottom-full left-0 mb-2',
      )}
      id={tooltipId}
      ref={tooltipRef}
      role="tooltip"
    >
      Discordia Premium
    </span>
  );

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
      {tooltip &&
        (floating
          ? createPortal(tooltip, anchorRef.current?.closest('dialog') ?? document.body)
          : tooltip)}
    </span>
  );
}
