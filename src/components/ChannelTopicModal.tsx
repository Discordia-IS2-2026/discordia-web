import { useEffect, useRef } from 'react';

import type { Channel } from '../types/server';

interface ChannelTopicModalProps {
  channel: Channel;
  onClose: () => void;
}

export function ChannelTopicModal({ channel, onClose }: ChannelTopicModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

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
      aria-labelledby="channel-topic-title"
      className="modal channel-topic-modal"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      ref={dialogRef}
    >
      <h2 id="channel-topic-title">{channel.name}</h2>
      <h3>Channel topic</h3>
      <p className="channel-topic-content">
        {channel.topic?.trim() ? channel.topic : 'No topic has been set for this channel.'}
      </p>
      <div className="modal-actions">
        <button className="secondary-button" onClick={onClose} type="button">
          Close
        </button>
      </div>
    </dialog>
  );
}
