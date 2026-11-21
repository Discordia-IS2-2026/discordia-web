import { formatTypingText } from '@discordia/core';

interface TypingIndicatorProps {
  /** Nombres de quienes están escribiendo, en orden de llegada. */
  names: string[];
}

/**
 * "Ana está escribiendo…" con tres puntos animados. Siempre ocupa su línea
 * (vacía si nadie escribe) y el lector de pantalla lo anuncia sin interrumpir.
 */
export function TypingIndicator({ names }: TypingIndicatorProps) {
  const text = formatTypingText(names);
  return (
    <div
      aria-live="polite"
      className="flex h-[14px] items-center gap-1.5 text-[11px] leading-[14px] text-fg-muted"
      data-testid="typing-indicator"
    >
      {text && (
        <>
          <span aria-hidden="true" className="flex items-center gap-[3px]">
            {[0, 1, 2].map((index) => (
              <span
                className="h-1 w-1 animate-typing-dot rounded-full bg-fg-muted"
                key={index}
                style={{ animationDelay: `${index * 160}ms` }}
              />
            ))}
          </span>
          <span className="truncate">{text}</span>
        </>
      )}
    </div>
  );
}
