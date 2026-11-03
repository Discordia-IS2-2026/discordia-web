import { lazy, Suspense } from 'react';

import { IconButton } from '../../ui/IconButton';
import { Modal } from '../../ui/Modal';
import { Spinner } from '../../ui/Spinner';

const EmojiPicker = lazy(() =>
  import('../../components/messaging/EmojiPicker').then((module) => ({
    default: module.EmojiPicker,
  })),
);

interface StatusEmojiPickerProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

/** Selector de emoji para el estado personalizado, en un modal centrado. */
export function StatusEmojiPicker({ onSelect, onClose }: StatusEmojiPickerProps) {
  return (
    <Modal
      className="w-fit max-w-[calc(100vw_-_2rem)] p-3"
      label="Elegir emoji para el estado"
      onClose={onClose}
    >
      <div className="mb-2 flex items-center justify-between gap-4 px-1">
        <span className="text-sm font-bold">Elegí un emoji para tu estado</span>
        <IconButton icon="x" label="Cerrar selector de emoji" onClick={onClose} variant="soft" />
      </div>
      <Suspense
        fallback={
          <p className="flex items-center gap-2 p-4 text-sm text-fg-subtle" role="status">
            <Spinner /> Cargando emojis...
          </p>
        }
      >
        <EmojiPicker onClose={onClose} onSelect={onSelect} recentEmojis={[]} />
      </Suspense>
    </Modal>
  );
}
