import { cx } from '../../../ui/cx';
import { Icon } from '../../../ui/Icon';

interface ReplyBannerProps {
  authorName: string;
  /** Mencionar al autor del original (Discord: "@ ON" por defecto). */
  mentionReplied: boolean;
  /** Responderse a uno mismo: no hay a quién mencionar, no se muestra el toggle. */
  canMention: boolean;
  onToggleMention: () => void;
  onCancel: () => void;
}

/** "Respondiendo a X" arriba del composer, con el toggle de mención y la ✕ para cancelar. */
export function ReplyBanner({
  authorName,
  mentionReplied,
  canMention,
  onToggleMention,
  onCancel,
}: ReplyBannerProps) {
  return (
    <div
      className="mb-1 flex items-center gap-2 rounded-xl bg-surface-raised px-3 py-1.5 text-xs text-fg-muted"
      data-reply-banner=""
      role="status"
    >
      <Icon className="shrink-0 text-fg-faint" name="reply" size={14} />
      <span className="min-w-0 truncate">
        Respondiendo a <span className="font-semibold text-fg-secondary">{authorName}</span>
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-2">
        {canMention && (
          <button
            aria-label={
              mentionReplied
                ? `Mención a ${authorName} activada`
                : `Mención a ${authorName} desactivada`
            }
            aria-pressed={mentionReplied}
            className={cx(
              'rounded-md px-1.5 py-0.5 font-bold transition-colors focus-visible:outline-2 focus-visible:outline-primary-300',
              mentionReplied
                ? 'text-primary-300 hover:bg-white/5'
                : 'text-fg-faint hover:bg-white/5',
            )}
            onClick={onToggleMention}
            title={mentionReplied ? 'Se le va a avisar' : 'No se le va a avisar'}
            type="button"
          >
            @ {mentionReplied ? 'SÍ' : 'NO'}
          </button>
        )}
        <button
          aria-label="Cancelar respuesta"
          className="grid h-5 w-5 place-items-center rounded-full text-fg-muted hover:bg-white/10 hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300"
          onClick={onCancel}
          title="Cancelar respuesta"
          type="button"
        >
          <Icon name="x" size={12} />
        </button>
      </span>
    </div>
  );
}
