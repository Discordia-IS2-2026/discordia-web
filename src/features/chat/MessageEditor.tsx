import { useEffect, useRef, useState } from 'react';

import { Button } from '../../ui/Button';
import { MESSAGE_MAX_LENGTH } from './messageFormat';

interface MessageEditorProps {
  initial: string;
  onSave: (content: string) => Promise<void>;
  onCancel: () => void;
}

/** Edición en el lugar: Enter guarda, Shift+Enter agrega una línea, Esc cancela. */
export function MessageEditor({ initial, onSave, onCancel }: MessageEditorProps) {
  const [draft, setDraft] = useState(initial);
  const [isSaving, setIsSaving] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);

  const save = async () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed.length > MESSAGE_MAX_LENGTH || trimmed === initial) {
      onCancel();
      return;
    }
    setIsSaving(true);
    try {
      await onSave(trimmed);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mt-1 grid gap-2">
      <textarea
        aria-label="Editar mensaje"
        className="field-compact w-full resize-none rounded-xl bg-field px-3 py-2 text-sm text-fg outline-none"
        maxLength={MESSAGE_MAX_LENGTH}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onCancel();
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault();
            void save();
          }
        }}
        ref={ref}
        rows={2}
        value={draft}
      />
      <div className="flex justify-end gap-2">
        <Button onClick={onCancel} size="sm" variant="secondary">
          Cancelar
        </Button>
        <Button loading={isSaving} onClick={() => void save()} size="sm">
          Guardar
        </Button>
      </div>
    </div>
  );
}
