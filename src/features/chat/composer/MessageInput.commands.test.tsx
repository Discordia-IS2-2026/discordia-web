import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MessageInput } from './MessageInput';
import type { PublicUser } from '@discordia/core';

const bot: PublicUser = {
  id: 'b0b0b0b0-1111-2222-3333-444444444444',
  name: 'MusicBot',
  avatar_url: null,
  is_bot: true,
};

const editor = () => screen.getByLabelText('Mensaje para #general') as HTMLElement;

/** Escribe texto plano en el editor (reemplazando lo que había) con el caret al final. */
const typeText = (value: string) => {
  const node = document.createTextNode(value);
  editor().replaceChildren(node);
  const range = document.createRange();
  range.setStart(node, value.length);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
  fireEvent.input(editor());
};

const list = () => screen.queryByRole('listbox', { name: 'Comandos de MusicBot' });
const options = () => within(list()!).getAllByRole('option');

const renderInput = (
  onSend = vi.fn().mockResolvedValue(undefined),
  commandBot: PublicUser | null = bot,
) => render(<MessageInput channelName="general" commandBot={commandBot} onSend={onSend} />);

describe('MessageInput: comandos del bot', () => {
  it('al escribir ! sugiere todos los comandos con el nombre del bot', () => {
    renderInput();
    typeText('!');
    expect(list()).toBeInTheDocument();
    expect(options()[0]).toHaveTextContent('!play');
    expect(options()[0]).toHaveTextContent('MusicBot');
    expect(options().length).toBeGreaterThan(5);
  });

  it('filtra por lo escrito y por alias', () => {
    renderInput();
    typeText('!sk');
    expect(options()).toHaveLength(1);
    expect(options()[0]).toHaveTextContent('!skip');
    typeText('!np');
    expect(options()[0]).toHaveTextContent('!nowplaying');
  });

  it('no sugiere nada si el bot no está en el servidor', () => {
    renderInput(vi.fn(), null);
    typeText('!');
    expect(list()).not.toBeInTheDocument();
  });

  it('no sugiere si el ! no está al principio o ya hay argumentos', () => {
    renderInput();
    typeText('hola !pl');
    expect(list()).not.toBeInTheDocument();
    typeText('!play algo');
    expect(list()).not.toBeInTheDocument();
  });

  it('Tab completa el comando y deja el cursor para los argumentos', () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    renderInput(onSend);
    typeText('!pl');
    fireEvent.keyDown(editor(), { key: 'Tab' });
    expect(editor().textContent).toBe('!play ');
    expect(list()).not.toBeInTheDocument();
    expect(onSend).not.toHaveBeenCalled();
  });

  it('Enter completa un comando a medio escribir, y con flechas se elige otro', () => {
    renderInput();
    typeText('!p');
    fireEvent.keyDown(editor(), { key: 'ArrowDown' });
    fireEvent.keyDown(editor(), { key: 'Enter' });
    expect(editor().textContent).toBe('!pause ');
  });

  it('Enter envía directo un comando sin argumentos ya escrito entero', () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    renderInput(onSend);
    typeText('!skip');
    fireEvent.keyDown(editor(), { key: 'Enter' });
    expect(onSend).toHaveBeenCalledWith('!skip', []);
  });

  it('!play entero se completa (necesita la búsqueda) en vez de enviarse', () => {
    const onSend = vi.fn().mockResolvedValue(undefined);
    renderInput(onSend);
    typeText('!play');
    fireEvent.keyDown(editor(), { key: 'Enter' });
    expect(onSend).not.toHaveBeenCalled();
    expect(editor().textContent).toBe('!play ');
  });

  it('click en una opción la completa', () => {
    renderInput();
    typeText('!');
    fireEvent.mouseDown(within(list()!).getByRole('option', { name: /!queue/ }));
    expect(editor().textContent).toBe('!queue ');
  });

  it('Escape cierra las sugerencias hasta que se vuelve a escribir', () => {
    renderInput();
    typeText('!');
    fireEvent.keyDown(editor(), { key: 'Escape' });
    expect(list()).not.toBeInTheDocument();
    typeText('!s');
    expect(list()).toBeInTheDocument();
  });
});
