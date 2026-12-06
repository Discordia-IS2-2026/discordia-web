import { useId, useMemo, useState } from 'react';

import { useUserProfiles } from '@discordia/core';
import type { Poll } from '@discordia/core';

import { Avatar } from '../../ui/Avatar';
import { cx } from '../../ui/cx';
import { IconButton } from '../../ui/IconButton';
import { Modal } from '../../ui/Modal';

interface PollVotersModalProps {
  poll: Poll;
  onClose: () => void;
}

/** "Quién votó qué": una pestaña por respuesta, como en Discord. */
export function PollVotersModal({ poll, onClose }: PollVotersModalProps) {
  const titleId = useId();
  const [answerId, setAnswerId] = useState(
    () => poll.answers.find((answer) => answer.voterIds.length > 0)?.answerId ?? 1,
  );
  const allVoters = useMemo(
    () => [...new Set(poll.answers.flatMap((answer) => answer.voterIds))],
    [poll.answers],
  );
  const profiles = useUserProfiles(allVoters);
  const current = poll.answers.find((answer) => answer.answerId === answerId) ?? poll.answers[0];

  return (
    <Modal labelledBy={titleId} onClose={onClose} variant="sheet">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
        <h2 className="min-w-0 truncate text-base font-extrabold" id={titleId}>
          {poll.question}
        </h2>
        <IconButton icon="x" label="Cerrar" onClick={onClose} />
      </div>
      <div className="flex max-h-[60dvh] min-h-[240px]">
        <div
          aria-label="Respuestas"
          className="w-48 shrink-0 overflow-y-auto border-r border-white/10 p-2"
          role="tablist"
        >
          {poll.answers.map((answer) => (
            <button
              aria-selected={answer.answerId === current?.answerId}
              className={cx(
                'flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition',
                answer.answerId === current?.answerId
                  ? 'bg-white/10 text-fg'
                  : 'text-fg-subtle hover:bg-white/5 hover:text-fg',
              )}
              key={answer.answerId}
              onClick={() => setAnswerId(answer.answerId)}
              role="tab"
              type="button"
            >
              {answer.emoji && <span aria-hidden="true">{answer.emoji}</span>}
              <span className="min-w-0 flex-1 truncate">{answer.text}</span>
              <span className="text-xs tabular-nums">{answer.voterIds.length}</span>
            </button>
          ))}
        </div>
        <ul className="min-w-0 flex-1 overflow-y-auto p-3" role="tabpanel">
          {current && current.voterIds.length === 0 && (
            <li className="p-4 text-center text-sm text-fg-faint">Nadie votó esta respuesta.</li>
          )}
          {current?.voterIds.map((voterId) => {
            const name = profiles[voterId]?.name?.trim() || 'Usuario desconocido';
            return (
              <li className="flex items-center gap-3 rounded-lg px-2 py-1.5" key={voterId}>
                <Avatar id={voterId} name={name} size="sm" src={profiles[voterId]?.avatar_url} />
                <span className="truncate text-sm font-semibold">{name}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </Modal>
  );
}
