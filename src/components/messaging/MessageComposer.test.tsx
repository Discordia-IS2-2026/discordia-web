import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MessageComposer } from './MessageComposer';
import type { MentionCandidate } from '@discordia/core';

const candidates: MentionCandidate[] = [
  { userId: 'aaaaaaaa-1111-2222-3333-444444444444', name: 'Ana' },
  { userId: 'bbbbbbbb-1111-2222-3333-444444444444', name: 'Beto' },
];

describe('MessageComposer', () => {
  it('abre el autocompletado al escribir @ y filtra por nombre', async () => {
    const user = userEvent.setup();
    render(
      <MessageComposer channelName="general" mentionCandidates={candidates} onSend={vi.fn()} />,
    );

    await user.type(screen.getByLabelText('Mensaje para #general'), '@an');

    expect(screen.getByRole('option', { name: '@Ana' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '@Beto' })).not.toBeInTheDocument();
  });

  it('inserta el token de mención al elegir un candidato', async () => {
    const user = userEvent.setup();
    render(
      <MessageComposer channelName="general" mentionCandidates={candidates} onSend={vi.fn()} />,
    );

    const textarea = screen.getByLabelText('Mensaje para #general');
    await user.type(textarea, 'hola @an');
    await user.click(screen.getByRole('option', { name: '@Ana' }));

    expect(textarea).toHaveValue(`hola <@${candidates[0].userId}> `);
  });

  it('envía el contenido con el token de mención', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer channelName="general" mentionCandidates={candidates} onSend={onSend} />,
    );

    const textarea = screen.getByLabelText('Mensaje para #general');
    await user.type(textarea, 'hola @an');
    await user.click(screen.getByRole('option', { name: '@Ana' }));
    await user.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(onSend).toHaveBeenCalledWith(`hola <@${candidates[0].userId}>`);
  });
});
