import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { TYPING_TTL_MS, useDirectTyping } from '@discordia/core';
import type { DirectEvent, DirectMessagesRealtime, DirectTypingEvent } from '@discordia/core';

import { DirectMessageInput } from './DirectMessageInput';
import { MessageInput } from './MessageInput';
import { TypingIndicator } from './TypingIndicator';

describe('TypingIndicator', () => {
  it('muestra quién escribe y queda vacío (sin mover el layout) si nadie escribe', () => {
    const { rerender } = render(<TypingIndicator names={['Ana', 'Beto']} />);
    expect(screen.getByTestId('typing-indicator')).toHaveTextContent(
      'Ana y Beto están escribiendo…',
    );
    rerender(<TypingIndicator names={[]} />);
    expect(screen.getByTestId('typing-indicator')).toBeEmptyDOMElement();
  });
});

describe('composers', () => {
  it('el composer de canal avisa al escribir texto y muestra el aviso', () => {
    const onTyping = vi.fn();
    render(
      <MessageInput
        channelName="general"
        onSend={vi.fn()}
        onTyping={onTyping}
        typingNames={['Ana']}
      />,
    );
    const editor = screen.getByLabelText('Mensaje para #general');
    editor.appendChild(document.createTextNode('ho'));
    fireEvent.input(editor);
    expect(onTyping).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('typing-indicator')).toHaveTextContent('Ana está escribiendo…');
  });

  it('el composer de MD avisa con texto, no al borrar todo ni deshabilitado', () => {
    const onTyping = vi.fn();
    const { rerender } = render(
      <DirectMessageInput onSend={vi.fn()} onTyping={onTyping} recipientName="Ana" />,
    );
    const textarea = screen.getByLabelText('Mensaje para Ana');
    fireEvent.change(textarea, { target: { value: 'h' } });
    fireEvent.change(textarea, { target: { value: '   ' } });
    expect(onTyping).toHaveBeenCalledTimes(1);

    rerender(
      <DirectMessageInput disabled onSend={vi.fn()} onTyping={onTyping} recipientName="Ana" />,
    );
    fireEvent.change(textarea, { target: { value: 'hola' } });
    expect(onTyping).toHaveBeenCalledTimes(1);
  });
});

describe('useDirectTyping', () => {
  afterEach(() => vi.useRealTimers());

  const fakeRealtime = () => {
    const typingListeners = new Set<(event: DirectTypingEvent) => void>();
    const listeners = new Set<(event: DirectEvent) => void>();
    const realtime: DirectMessagesRealtime = {
      isConnected: true,
      connectionError: null,
      syncVersion: 1,
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      subscribeTyping: (listener) => {
        typingListeners.add(listener);
        return () => typingListeners.delete(listener);
      },
      notifyTyping: vi.fn(),
      resetTyping: vi.fn(),
    };
    return {
      realtime,
      typing: (event: DirectTypingEvent) => typingListeners.forEach((listener) => listener(event)),
      message: (event: DirectEvent) => listeners.forEach((listener) => listener(event)),
    };
  };

  it('muestra al otro solo en su conversación y vence a los TYPING_TTL_MS', () => {
    vi.useFakeTimers();
    const fake = fakeRealtime();
    const { result } = renderHook(() => useDirectTyping(fake.realtime, 'conv-1'));

    act(() => fake.typing({ conversationId: 'conv-2', userId: 'beto' }));
    expect(result.current.typingUserIds).toEqual([]);

    act(() => fake.typing({ conversationId: 'conv-1', userId: 'beto' }));
    expect(result.current.typingUserIds).toEqual(['beto']);

    act(() => vi.advanceTimersByTime(TYPING_TTL_MS + 50));
    expect(result.current.typingUserIds).toEqual([]);
  });

  it('su mensaje borra el aviso enseguida', () => {
    const fake = fakeRealtime();
    const { result } = renderHook(() => useDirectTyping(fake.realtime, 'conv-1'));
    act(() => fake.typing({ conversationId: 'conv-1', userId: 'beto' }));

    act(() =>
      fake.message({
        eventId: 'e1',
        type: 'dm.created',
        conversation: { conversationId: 'conv-1', participantIds: ['ana', 'beto'], createdAt: '' },
        message: { authorId: 'beto' } as never,
      }),
    );
    expect(result.current.typingUserIds).toEqual([]);
  });

  it('avisa y reinicia por la conversación abierta; sin conversación no avisa', () => {
    const fake = fakeRealtime();
    const { result, rerender } = renderHook(({ id }) => useDirectTyping(fake.realtime, id), {
      initialProps: { id: 'conv-1' as string | undefined },
    });
    result.current.notifyTyping();
    result.current.resetTyping();
    expect(fake.realtime.notifyTyping).toHaveBeenCalledWith('conv-1');
    expect(fake.realtime.resetTyping).toHaveBeenCalledWith('conv-1');

    rerender({ id: undefined });
    result.current.notifyTyping();
    expect(fake.realtime.notifyTyping).toHaveBeenCalledTimes(1);
  });
});
