import { useEffect, useRef } from 'react';

import type { Channel } from '@discordia/core';
import { useLightDismiss } from '../hooks/useLightDismiss';

interface ChannelTopicModalProps {
  channel: Channel;
  onClose: () => void;
}

export function ChannelTopicModal({ channel, onClose }: ChannelTopicModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const lightDismiss = useLightDismiss<HTMLDialogElement>(onClose);

  useEffect(() => {
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    dialog?.showModal();
    return () => {
      dialog?.close();
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);

  return (
    <dialog
      {...lightDismiss}
      aria-labelledby="channel-topic-title"
      className="modal channel-topic-modal"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      ref={dialogRef}
    >
      <h2 id="channel-topic-title">{channel.name}</h2>
      <h3>Tema del canal</h3>
      <p className="channel-topic-content">
        {channel.topic?.trim() ? channel.topic : 'No se ha definido un tema para este canal.'}
      </p>
      <div className="modal-actions">
        <button className="secondary-button" onClick={onClose} type="button">
          Cerrar
        </button>
      </div>
    </dialog>
  );
}
