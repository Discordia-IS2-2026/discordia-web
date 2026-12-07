import { describe, expect, it } from 'vitest';

import { conversationReducer, initialConversationState } from './conversationReducer';
import type { ConversationAction, ConversationState } from './conversationReducer';
import type { Message, MessageEvent, MessageEventType, Poll } from '../types/message';

const CHANNEL = 'channel-1';
const MESSAGE_ID = 'message-1';
const AUTHOR = 'ana';
const CLIENT_MSG_ID = 'client-1';
const CREATED_AT = '2026-10-08T12:00:00.000Z';

const event = (type: MessageEventType, overrides: Partial<MessageEvent> = {}): MessageEvent => ({
  eventId: `${type}-event`,
  type,
  channelId: CHANNEL,
  bucket: 0,
  messageId: MESSAGE_ID,
  authorId: AUTHOR,
  content: 'Hola mundo',
  edited: false,
  deleted: false,
  createdAt: CREATED_AT,
  ...overrides,
});

const created = (overrides: Partial<MessageEvent> = {}) =>
  event('message.created', { clientMsgId: CLIENT_MSG_ID, ...overrides });
const updated = (overrides: Partial<MessageEvent> = {}) =>
  event('message.updated', { content: 'Hola a todos', edited: true, ...overrides });
const deleted = (overrides: Partial<MessageEvent> = {}) =>
  event('message.deleted', { content: '', deleted: true, ...overrides });

const editResponse: Message = {
  messageId: MESSAGE_ID,
  channelId: CHANNEL,
  authorId: AUTHOR,
  content: 'Hola a todos',
  edited: true,
  deleted: false,
  createdAt: CREATED_AT,
  reactionsCount: 0,
  mentions: [],
  mentionedRoles: [],
  mentionsEveryone: false,
};

const apply = (
  actions: ConversationAction[],
  state: ConversationState = initialConversationState,
) => actions.reduce(conversationReducer, state);

const asEvents = (...events: MessageEvent[]): ConversationAction[] =>
  events.map((item) => ({ type: 'message/event', event: item }));

describe('conversationReducer con eventos de mensajes desordenados', () => {
  it('en orden normal, created y después updated aplica la edición', () => {
    const state = apply(asEvents(created(), updated()));

    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]).toMatchObject({ content: 'Hola a todos', edited: true });
  });

  it('si updated llega antes que created, se conserva la edición', () => {
    const state = apply(asEvents(updated(), created()));

    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]).toMatchObject({ content: 'Hola a todos', edited: true });
  });

  it('un created tardío no pisa la edición que el autor aplicó con la respuesta HTTP', () => {
    const state = apply([
      { type: 'message/upsert', message: editResponse },
      ...asEvents(created()),
    ]);

    expect(state.messages[0]).toMatchObject({ content: 'Hola a todos', edited: true });
  });

  it('un created tardío no revive un mensaje borrado', () => {
    const state = apply(asEvents(deleted(), created()));

    expect(state.messages[0]).toMatchObject({ content: '', deleted: true });
  });

  it('un updated tardío no revive un mensaje borrado', () => {
    const state = apply(asEvents(created(), deleted(), updated()));

    expect(state.messages[0]).toMatchObject({ content: '', deleted: true });
  });

  it('la respuesta HTTP de un edit no revive un mensaje borrado', () => {
    const state = apply([
      ...asEvents(created(), deleted()),
      { type: 'message/upsert', message: editResponse },
    ]);

    expect(state.messages[0]).toMatchObject({ content: '', deleted: true });
  });

  it('un created tardío igual saca el mensaje de pending', () => {
    const state = apply([
      { type: 'send/start', clientMsgId: CLIENT_MSG_ID, content: 'Hola mundo' },
      ...asEvents(updated(), created()),
    ]);

    expect(state.pending).toEqual([]);
    expect(state.messages[0]).toMatchObject({ content: 'Hola a todos', edited: true });
  });

  it('guarda mentionedRoles del created y los conserva en updated', () => {
    const mentionRole = 'dddddddd-1111-2222-3333-444444444444';

    const createdState = apply(asEvents(created({ mentionedRoles: [mentionRole] })));
    expect(createdState.messages[0]?.mentionedRoles).toEqual([mentionRole]);

    const updatedState = apply(asEvents(created({ mentionedRoles: [mentionRole] }), updated()));
    expect(updatedState.messages[0]?.mentionedRoles).toEqual([mentionRole]);
  });

  it('guarda mentionsEveryone del created y lo conserva en updated (CA3)', () => {
    const createdState = apply(asEvents(created({ mentionsEveryone: true })));
    expect(createdState.messages[0]?.mentionsEveryone).toBe(true);

    const updatedState = apply(asEvents(created({ mentionsEveryone: true }), updated()));
    expect(updatedState.messages[0]?.mentionsEveryone).toBe(true);
  });

  it('message.deleted con byModerator: queda marcado y conserva el autor', () => {
    const state = apply(
      asEvents(created(), deleted({ byModerator: true, deletedBy: 'moderadora' })),
    );
    expect(state.messages[0]).toMatchObject({
      authorId: AUTHOR,
      content: '',
      deleted: true,
      byModerator: true,
    });
  });

  it('eliminado por su autor, o por un messaging viejo: sin la marca', () => {
    for (const event of [deleted({ byModerator: false, deletedBy: AUTHOR }), deleted()])
      expect(apply(asEvents(created(), event)).messages[0]).not.toHaveProperty('byModerator');
  });

  it('el borrado local de un mensaje ajeno lo marca; el evento después tiene la última palabra', () => {
    const local = apply([
      ...asEvents(created()),
      {
        type: 'message/deleted',
        messageId: MESSAGE_ID,
        authorId: AUTHOR,
        edited: false,
        createdAt: CREATED_AT,
        byModerator: true,
      },
    ]);
    expect(local.messages[0]).toMatchObject({ deleted: true, byModerator: true });
    expect(apply(asEvents(deleted()), local).messages[0]).toMatchObject({ byModerator: true });
    expect(apply(asEvents(deleted({ byModerator: false })), local).messages[0]).not.toHaveProperty(
      'byModerator',
    );
  });

  it('limpia mentions, mentionedRoles y mentionsEveryone al borrar', () => {
    const mentionRole = 'dddddddd-1111-2222-3333-444444444444';

    const state = apply(
      asEvents(
        created({
          mentions: [AUTHOR],
          mentionedRoles: [mentionRole],
          mentionsEveryone: true,
        }),
        deleted(),
      ),
    );

    expect(state.messages[0]).toMatchObject({
      mentions: [],
      mentionedRoles: [],
      mentionsEveryone: false,
      deleted: true,
    });
  });
});

describe('conversationReducer con encuestas', () => {
  const poll: Poll = {
    question: '¿Qué comemos?',
    answers: [
      { answerId: 1, text: 'Pizza', emoji: null, voterIds: [] },
      { answerId: 2, text: 'Empanadas', emoji: null, voterIds: [] },
    ],
    allowMultiselect: false,
    expiresAt: '2026-10-09T12:00:00.000Z',
    endedAt: null,
  };
  const voted: Poll = {
    ...poll,
    answers: [{ ...poll.answers[0]!, voterIds: [AUTHOR] }, poll.answers[1]!],
  };
  const pollUpdated = (next: Poll): ConversationAction => ({
    type: 'poll/updated',
    messageId: MESSAGE_ID,
    poll: next,
  });

  it('message.created trae la encuesta y poll.updated la reemplaza', () => {
    const state = apply([...asEvents(created({ poll })), pollUpdated(voted)]);

    expect(state.messages[0]?.poll).toEqual(voted);
  });

  it('updated y deleted no traen la encuesta: se conserva, y al borrar queda null', () => {
    const kept = apply(asEvents(created({ poll }), updated()));
    expect(kept.messages[0]?.poll).toEqual(poll);

    const gone = apply([...asEvents(created({ poll }), deleted()), pollUpdated(voted)]);
    expect(gone.messages[0]?.poll).toBeNull();
  });

  it('un mensaje sin encuesta no recibe una', () => {
    const state = apply([...asEvents(created()), pollUpdated(voted)]);

    expect(state.messages[0]).not.toHaveProperty('poll');
  });
});

describe('conversationReducer con mensajes fijados', () => {
  const PINNER = 'beto';
  const pinAdded = (
    pinnedAt = '2026-10-08T13:00:00.000Z',
    messageId = MESSAGE_ID,
  ): ConversationAction => ({
    type: 'pin/added',
    pin: {
      messageId,
      pinnedBy: PINNER,
      pinnedAt,
      message: { ...editResponse, messageId, content: 'Hola mundo', edited: false },
    },
  });
  const pinRemoved: ConversationAction = { type: 'pin/removed', messageId: MESSAGE_ID };

  it('fijar marca el mensaje cargado y desfijar lo desmarca', () => {
    const pinned = apply([...asEvents(created()), pinAdded()]);
    expect(pinned.messages[0]?.pinned).toBe(true);
    // Sin cargar la lista, no se inventa una.
    expect(pinned.pins).toBeNull();

    expect(apply([pinRemoved], pinned).messages[0]?.pinned).toBe(false);
  });

  it('editar un mensaje fijado conserva pinned y actualiza la lista', () => {
    const state = apply([
      ...asEvents(created()),
      { type: 'pins/loaded', pins: [] },
      pinAdded(),
      { type: 'message/upsert', message: editResponse },
    ]);

    expect(state.messages[0]?.pinned).toBe(true);
    expect(state.pins?.map((pin) => pin.message.content)).toEqual(['Hola a todos']);

    const viaEvent = apply([...asEvents(updated({ content: 'otra vez' }))], state);
    expect(viaEvent.messages[0]?.pinned).toBe(true);
    expect(viaEvent.pins?.[0]?.message.content).toBe('otra vez');
  });

  it('borrar un mensaje fijado lo saca de la lista', () => {
    const state = apply([
      ...asEvents(created()),
      { type: 'pins/loaded', pins: [] },
      pinAdded(),
      ...asEvents(deleted()),
    ]);

    expect(state.messages[0]?.pinned).toBeUndefined();
    expect(state.pins).toEqual([]);
  });

  it('la lista queda del fijado más reciente al más viejo y sin repetidos', () => {
    const state = apply([
      { type: 'pins/loaded', pins: [] },
      pinAdded('2026-10-08T13:00:00.000Z', 'viejo'),
      pinAdded('2026-10-08T15:00:00.000Z', 'nuevo'),
      pinAdded('2026-10-08T14:00:00.000Z', 'medio'),
      pinAdded('2026-10-08T14:00:00.000Z', 'medio'),
    ]);

    expect(state.pins?.map((pin) => pin.messageId)).toEqual(['nuevo', 'medio', 'viejo']);
  });

  it('una acción ajena a los fijados no regenera la lista', () => {
    const state = apply([...asEvents(created()), { type: 'pins/loaded', pins: [] }, pinAdded()]);
    const next = apply([{ type: 'older/start' }], state);

    expect(next.pins).toBe(state.pins);
  });
});

describe('conversationReducer con el aviso del sistema de un fijado', () => {
  const notice: Message = {
    ...editResponse,
    messageId: 'notice-1',
    authorId: 'beto',
    content: '',
    edited: false,
    createdAt: '2026-10-08T13:00:00.000Z',
    system: { type: 'pin', pinnedMessageId: MESSAGE_ID },
  };
  const added = (systemMessage: Message | null): ConversationAction => ({
    type: 'pin/added',
    pin: {
      messageId: MESSAGE_ID,
      pinnedBy: 'beto',
      pinnedAt: '2026-10-08T13:00:00.000Z',
      message: { ...editResponse, content: 'Hola mundo', edited: false },
    },
    systemMessage,
  });

  it('el aviso entra al historial una sola vez (respuesta propia y evento en vivo)', () => {
    const state = apply([...asEvents(created()), added(notice), added(notice)]);

    expect(state.messages.map((message) => message.messageId)).toEqual([MESSAGE_ID, 'notice-1']);
    expect(state.messages[1]?.system).toEqual(notice.system);
  });

  it('sin aviso (no se pudo crear) solo marca el mensaje', () => {
    const state = apply([...asEvents(created()), added(null)]);
    expect(state.messages).toHaveLength(1);
    expect(state.messages[0]?.pinned).toBe(true);
  });

  it('un evento de chat privado sin pinned (dm.updated) conserva la marca', () => {
    const state = apply([
      ...asEvents(created()),
      added(null),
      { type: 'send/success', message: editResponse },
    ]);
    expect(state.messages[0]).toMatchObject({ content: 'Hola a todos', pinned: true });
  });
});

describe('conversationReducer con vistas previas de links', () => {
  const embed = { type: 'link' as const, url: 'https://a.com/', title: 'A' };

  it('el message.updated con embeds las agrega sin perder lo que trajo message.created', () => {
    const attachments = [
      { url: 'https://media/x.png', name: 'x.png', contentType: 'image/png', sizeBytes: 1 },
    ];
    const state = apply(
      asEvents(
        created({ content: 'https://a.com', mentions: ['bea'], attachments }),
        updated({ content: 'https://a.com', edited: false, embeds: [embed] }),
      ),
    );
    expect(state.messages[0]).toMatchObject({
      content: 'https://a.com',
      edited: false,
      mentions: ['bea'],
      attachments,
      embeds: [embed],
    });
  });

  it('una edición sin embeds las conserva y embeds: [] las borra', () => {
    const withEmbeds = apply(asEvents(created(), updated({ edited: false, embeds: [embed] })));
    const edited = apply(asEvents(updated({ content: 'otro texto' })), withEmbeds);
    expect(edited.messages[0]?.embeds).toEqual([embed]);
    const cleared = apply(asEvents(updated({ embeds: [] })), edited);
    expect(cleared.messages[0]).not.toHaveProperty('embeds');
  });

  it('un mensaje borrado no las muestra', () => {
    const state = apply(asEvents(created(), updated({ embeds: [embed] }), deleted()));
    expect(state.messages[0]).not.toHaveProperty('embeds');
  });
});

describe('conversationReducer con botones (reproductor del bot)', () => {
  const buttons = [
    { type: 'button' as const, id: 'music:toggle', label: 'Pausar o reanudar', emoji: '⏯️' },
    { type: 'button' as const, id: 'music:skip', label: 'Saltar canción', emoji: '⏭️' },
  ];

  it('llegan con message.created y un message.updated con [] los saca', () => {
    const withButtons = apply(asEvents(created({ components: buttons })));
    expect(withButtons.messages[0]?.components).toEqual(buttons);
    const kept = apply(asEvents(updated({ edited: false })), withButtons);
    expect(kept.messages[0]?.components).toEqual(buttons);
    const cleared = apply(asEvents(updated({ edited: false, components: [] })), kept);
    expect(cleared.messages[0]).not.toHaveProperty('components');
  });
});
