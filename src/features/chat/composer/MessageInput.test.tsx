import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MessageInput as MessageComposer } from './MessageInput';
import type { MentionCandidate, RoleMentionCandidate } from '@discordia/core';

const candidates: MentionCandidate[] = [
  {
    userId: 'aaaaaaaa-1111-2222-3333-444444444444',
    name: 'Ana',
    avatarUrl: 'https://cdn.test/ana.png',
  },
  { userId: 'bbbbbbbb-1111-2222-3333-444444444444', name: 'Beto' },
];

const roleCandidates: RoleMentionCandidate[] = [
  { roleId: 'cccccccc-1111-2222-3333-444444444444', name: 'Moderadores' },
];

const editor = () => screen.getByLabelText('Mensaje para #general') as HTMLElement;

/** Simula escribir texto plano en el editor y deja el caret al final. */
const typeText = (value: string) => {
  const node = document.createTextNode(value);
  editor().appendChild(node);
  const range = document.createRange();
  range.setStart(node, value.length);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  fireEvent.input(editor());
};

describe('MessageComposer', () => {
  it('con encuestas, el "+" abre un menú con "Crear encuesta" y "Subir un archivo"', async () => {
    const onCreatePoll = vi.fn();
    render(<MessageComposer channelName="general" onCreatePoll={onCreatePoll} onSend={vi.fn()} />);

    expect(screen.queryByRole('button', { name: 'Adjuntar archivo' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Más opciones' }));
    expect(screen.getByRole('menuitem', { name: 'Subir un archivo' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('menuitem', { name: 'Crear encuesta' }));

    expect(onCreatePoll).toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('preserves an existing draft when disabled and rejects Enter, paste and form submission', () => {
    const onSend = vi.fn();
    const { rerender } = render(<MessageComposer channelName="general" onSend={onSend} />);
    typeText('Borrador existente');
    rerender(
      <MessageComposer
        channelName="general"
        onSend={onSend}
        disabled
        disabledPlaceholder="No podés enviar mensajes en #general"
        disabledReason="No tenés permiso para enviar mensajes en este canal"
      />,
    );
    expect(editor()).toHaveTextContent('Borrador existente');
    expect(editor()).toHaveAttribute('aria-disabled', 'true');
    expect(editor()).toHaveAttribute('data-placeholder', 'No podés enviar mensajes en #general');
    expect(editor()).toHaveAccessibleDescription(
      'No tenés permiso para enviar mensajes en este canal',
    );
    expect(editor().closest('form')).toHaveAttribute('data-disabled');
    expect(editor().closest('form')?.querySelector('[data-composer-locked]')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    // El motivo ya está en el placeholder: el pie no lo repite.
    expect(document.querySelector('[data-composer-footer]')?.textContent ?? '').not.toContain(
      'No tenés permiso',
    );
    fireEvent.keyDown(editor(), { key: 'Enter' });
    fireEvent.keyDown(editor(), { key: 'Enter', shiftKey: true });
    fireEvent.paste(editor(), { clipboardData: { getData: () => 'Texto pegado' } });
    fireEvent.submit(editor().closest('form')!);
    expect(editor()).toHaveTextContent('Borrador existente');
    expect(onSend).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeDisabled();
  });

  it('reserves a single footer line instead of mounting status text that changes the layout', () => {
    const onSend = vi.fn();
    const { rerender } = render(<MessageComposer channelName="general" onSend={onSend} />);
    const footer = document.querySelector('[data-composer-footer]')!;
    const status = within(footer as HTMLElement).getByRole('status');
    expect(status).toHaveClass('h-4', 'truncate');
    expect(status).toBeEmptyDOMElement();
    typeText('Borrador');
    rerender(
      <MessageComposer
        channelName="general"
        onSend={onSend}
        disabled
        disabledReason="Comprobando acceso"
      />,
    );
    expect(within(footer as HTMLElement).getByRole('status')).toBe(status);
    expect(status).toHaveTextContent('Comprobando acceso');
    expect(editor()).toHaveAccessibleDescription('Comprobando acceso');
    rerender(<MessageComposer channelName="general" onSend={onSend} />);
    expect(status).toBeEmptyDOMElement();
    expect(status).toHaveClass('h-4');
    expect(editor()).toHaveTextContent('Borrador');
  });

  it('integrates the locked placeholder for the actual channel and restores the normal composer', () => {
    const onSend = vi.fn();
    const { rerender } = render(
      <MessageComposer
        channelName="anuncios"
        disabled
        disabledPlaceholder="No podés enviar mensajes en #anuncios"
        disabledReason="No tenés permiso para enviar mensajes en este canal"
        onSend={onSend}
      />,
    );
    const input = screen.getByRole('textbox', { name: 'Mensaje para #anuncios' });
    expect(input).toBeEmptyDOMElement();
    expect(input).toHaveAttribute('data-placeholder', 'No podés enviar mensajes en #anuncios');
    expect(input).toHaveAttribute('aria-placeholder', 'No podés enviar mensajes en #anuncios');
    expect(input).toHaveAttribute('contenteditable', 'false');
    rerender(<MessageComposer channelName="anuncios" onSend={onSend} />);
    expect(input).toHaveAttribute('data-placeholder', 'Mensaje #anuncios');
    expect(input).not.toHaveAttribute('aria-describedby');
    expect(input.closest('form')?.querySelector('[data-composer-locked]')).toBeNull();
    expect(input).toHaveAttribute('contenteditable', 'true');
  });

  it('restores rejected text once, preserving mention chips and anything typed in flight', async () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <MessageComposer channelName="general" onSend={onSend} mentionCandidates={candidates} />,
    );
    typeText('Hola @an');
    fireEvent.mouseDown(screen.getByRole('option', { name: '@Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
    typeText('Texto nuevo');
    const restoredDraft = { content: `Hola <@${candidates[0].userId}>` };
    rerender(
      <MessageComposer
        channelName="general"
        onSend={onSend}
        disabled
        restoredDraft={restoredDraft}
      />,
    );
    expect(editor()).toHaveTextContent('Hola @Ana');
    expect(editor()).toHaveTextContent('Texto nuevo');
    expect(editor().querySelector('[data-mention-chip]')).toBeInTheDocument();
    expect(editor()).not.toHaveTextContent(candidates[0].userId);
    const text = editor().textContent;
    rerender(
      <MessageComposer
        channelName="general"
        onSend={onSend}
        disabled
        restoredDraft={restoredDraft}
      />,
    );
    expect(editor().textContent).toBe(text);
  });
  it('abre el autocompletado al escribir @ y filtra por nombre', () => {
    render(
      <MessageComposer channelName="general" mentionCandidates={candidates} onSend={vi.fn()} />,
    );

    typeText('@an');

    expect(screen.getByRole('option', { name: '@Ana' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '@Beto' })).not.toBeInTheDocument();
  });

  it('muestra el avatar del candidato en el preview', () => {
    render(
      <MessageComposer channelName="general" mentionCandidates={candidates} onSend={vi.fn()} />,
    );

    typeText('@an');

    const option = screen.getByRole('option', { name: '@Ana' });
    expect(option.querySelector('img')).toHaveAttribute('src', 'https://cdn.test/ana.png');
  });

  it('inserta la mención como chip con el nombre, sin mostrar el uuid', () => {
    render(
      <MessageComposer channelName="general" mentionCandidates={candidates} onSend={vi.fn()} />,
    );

    typeText('hola @an');
    fireEvent.mouseDown(screen.getByRole('option', { name: '@Ana' }));

    const chip = editor().querySelector('[data-mention-chip]');
    expect(chip).not.toBeNull();
    expect(chip).toHaveAttribute('data-user-id', candidates[0].userId);
    expect(chip).toHaveTextContent('@Ana');
    expect(editor().textContent).not.toContain(candidates[0].userId);
  });

  it('envía el contenido con el token de mención', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer channelName="general" mentionCandidates={candidates} onSend={onSend} />,
    );

    typeText('hola @an');
    fireEvent.mouseDown(screen.getByRole('option', { name: '@Ana' }));
    await user.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(onSend).toHaveBeenCalledWith(`hola <@${candidates[0].userId}>`, []);
  });

  it('ofrece roles además de miembros cuando hay `roleCandidates`', () => {
    render(
      <MessageComposer
        channelName="general"
        mentionCandidates={candidates}
        onSend={vi.fn()}
        roleCandidates={roleCandidates}
      />,
    );

    typeText('@mod');

    expect(screen.getByRole('option', { name: '@Moderadores' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '@Ana' })).not.toBeInTheDocument();
  });

  it('no ofrece @everyone si el usuario no tiene permiso (CA3)', () => {
    render(
      <MessageComposer channelName="general" mentionCandidates={candidates} onSend={vi.fn()} />,
    );

    typeText('@every');

    expect(screen.queryByRole('option', { name: '@everyone' })).not.toBeInTheDocument();
  });

  it('ofrece @everyone con permiso, lo inserta como texto y lo envía (CA3)', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        canMentionEveryone
        channelName="general"
        mentionCandidates={candidates}
        onSend={onSend}
      />,
    );

    typeText('hola @every');

    const option = screen.getByRole('option', { name: '@everyone' });
    fireEvent.mouseDown(option);

    expect(editor()).toHaveTextContent('hola @everyone');
    expect(editor().querySelector('[data-mention-chip]')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(onSend).toHaveBeenCalledWith('hola @everyone', []);
  });

  it('inserta el rol como chip y envía el token `<@&roleId>`', async () => {
    const user = userEvent.setup();
    const onSend = vi.fn().mockResolvedValue(undefined);
    render(
      <MessageComposer
        channelName="general"
        mentionCandidates={candidates}
        onSend={onSend}
        roleCandidates={roleCandidates}
      />,
    );

    typeText('hola @mod');
    fireEvent.mouseDown(screen.getByRole('option', { name: '@Moderadores' }));

    const chip = editor().querySelector('[data-mention-chip][data-role-id]');
    expect(chip).not.toBeNull();
    expect(chip).toHaveAttribute('data-role-id', roleCandidates[0].roleId);
    expect(chip).toHaveTextContent('@Moderadores');
    expect(editor().textContent).not.toContain(roleCandidates[0].roleId);

    await user.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(onSend).toHaveBeenCalledWith(`hola <@&${roleCandidates[0].roleId}>`, []);
  });
});
