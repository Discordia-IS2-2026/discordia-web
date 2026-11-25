import { useState } from 'react';

import { messagesApi, pressComponentErrorMessage } from '@discordia/core';
import type { MessageComponent } from '@discordia/core';

import { cx } from '../../ui/cx';

interface MessageComponentsProps {
  channelId: string;
  messageId: string;
  components?: MessageComponent[];
  /** Aislado u otra restricción: los botones se ven pero no se pueden tocar. */
  disabledReason?: string | null;
  onPrimary?: boolean;
}

/**
 * Botones que puso un bot en su mensaje (p. ej. ⏯️ ⏭️ del reproductor de
 * música). Tocar uno le avisa al bot; lo que pase después (pausar, saltar) llega
 * como mensajes nuevos del bot.
 */
export function MessageComponents({
  channelId,
  messageId,
  components,
  disabledReason = null,
  onPrimary = false,
}: MessageComponentsProps) {
  const [pressing, setPressing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!components?.length) return null;

  const press = async (componentId: string) => {
    setPressing(componentId);
    setError(null);
    try {
      await messagesApi.pressComponent(channelId, messageId, componentId);
    } catch (pressError) {
      setError(pressComponentErrorMessage(pressError));
    } finally {
      setPressing(null);
    }
  };

  return (
    <div className="mt-2">
      <div aria-label="Botones del mensaje" className="flex flex-wrap gap-2" role="group">
        {components.map((component) => (
          <button
            aria-label={component.label}
            className={cx(
              'inline-flex h-9 min-w-11 items-center justify-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
              onPrimary
                ? 'bg-black/20 text-fg hover:bg-black/30'
                : 'bg-surface-chip text-fg-soft hover:bg-surface-strong',
            )}
            disabled={pressing !== null || Boolean(disabledReason)}
            key={component.id}
            onClick={() => void press(component.id)}
            title={disabledReason ?? component.label}
            type="button"
          >
            {component.emoji ? (
              <span aria-hidden className="text-base leading-none">
                {component.emoji}
              </span>
            ) : (
              component.label
            )}
          </button>
        ))}
      </div>
      {error && (
        <p className="mt-1 text-xs text-danger-300" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
