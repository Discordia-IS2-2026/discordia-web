import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

import { AuthContext } from '../auth/AuthContext';
import { ApiError } from '../api/client';
import { directMessagesApi } from '../api/directMessages';
import { mediaApi } from '../api/media';
import { messagesApi } from '../api/messages';
import { useChannelConversation } from '../realtime/useChannelConversation';
import { useDirectConversation } from '../realtime/useDirectConversation';
import type { Message } from '../types/message';
import {
  ATTACHMENT_RULES,
  attachmentErrorFromApi,
  attachmentNeedsPremium,
  attachmentProblem,
  createAttachmentUploader,
  formatFileSize,
  uploadAttachment,
} from './attachments';
import type { AttachmentFile } from './attachments';

const auth = {
  user: { id: 'actor', name: 'Actor', email: '', role: 'user' as const, created_at: '' },
  accessToken: null,
  isAuthenticated: true,
  login: vi.fn(),
  logout: vi.fn(),
  updateUser: vi.fn(),
};
const wrapper = ({ children }: { children: ReactNode }) => (
  <AuthContext.Provider value={auth}>{children}</AuthContext.Provider>
);
afterEach(() => vi.restoreAllMocks());

const file = (overrides: Partial<AttachmentFile> = {}): AttachmentFile => ({
  id: 'f1',
  name: 'foto.png',
  contentType: 'image/png',
  sizeBytes: 2048,
  body: new Blob(['x']),
  ...overrides,
});

const PUBLIC_URL = 'http://storage/discordia-media/attachment/abc.png';
const presignOk = () =>
  vi.spyOn(mediaApi, 'presign').mockResolvedValue({
    upload_url: 'http://storage/put',
    public_url: PUBLIC_URL,
    object_key: 'attachment/abc.png',
    expires_in_seconds: 300,
  });

const stored = { url: PUBLIC_URL, name: 'foto.png', contentType: 'image/png', sizeBytes: 2048 };
const sent = (overrides: Partial<Message> = {}): Message => ({
  messageId: 'nuevo',
  channelId: 'channel',
  authorId: 'actor',
  content: '',
  mentions: [],
  attachments: [stored],
  edited: false,
  deleted: false,
  createdAt: '2026-11-22T00:00:00.000Z',
  reactionsCount: 0,
  ...overrides,
});

describe('attachmentProblem (validación al elegir el archivo)', () => {
  it('acepta todos los formatos permitidos de hasta 10 MB', () => {
    for (const contentType of ATTACHMENT_RULES.types) {
      expect(
        attachmentProblem({ name: 'a', contentType, sizeBytes: ATTACHMENT_RULES.maxBytes }),
      ).toBeNull();
    }
    expect(attachmentProblem({ name: 'a.jpg', contentType: 'image/jpg', sizeBytes: 1 })).toBeNull();
  });

  it('CA2: un formato no permitido da un error descriptivo con el nombre del archivo', () => {
    expect(
      attachmentProblem({
        name: 'virus.exe',
        contentType: 'application/x-msdownload',
        sizeBytes: 1,
      }),
    ).toBe(
      'No se puede adjuntar "virus.exe": solo se permiten imágenes JPG, PNG, WebP o GIF, videos MP4, WebM o MOV, y archivos PDF, TXT, ZIP, DOCX o XLSX.',
    );
  });

  it('CA3: un archivo de más de 10 MB da un error descriptivo con su tamaño', () => {
    expect(
      attachmentProblem({
        name: 'video.png',
        contentType: 'image/png',
        sizeBytes: 12 * 1024 * 1024,
      }),
    ).toBe(
      '"video.png" pesa 12 MB: el máximo es 10 MB por archivo. Con Premium podés subir archivos de hasta 50 MB.',
    );
  });

  it('con Premium acepta hasta 50 MB y rechaza más, sin ofrecer Premium', () => {
    const file = (mb: number) => ({
      name: 'grande.zip',
      contentType: 'application/zip',
      sizeBytes: mb * 1024 * 1024,
    });
    expect(attachmentProblem(file(20), true)).toBeNull();
    expect(attachmentProblem(file(50), true)).toBeNull();
    expect(attachmentProblem(file(51), true)).toBe(
      '"grande.zip" pesa 51 MB: el máximo es 50 MB por archivo.',
    );
    expect(attachmentProblem(file(51), false)).not.toContain('Premium');
  });

  it('attachmentNeedsPremium solo avisa si Premium resolvería el problema', () => {
    const mb = (n: number) => ({ sizeBytes: n * 1024 * 1024 });
    expect(attachmentNeedsPremium(mb(20), false)).toBe(true);
    expect(attachmentNeedsPremium(mb(20), true)).toBe(false);
    expect(attachmentNeedsPremium(mb(5), false)).toBe(false);
    expect(attachmentNeedsPremium(mb(60), false)).toBe(false);
  });
});

it('formatFileSize', () => {
  expect(formatFileSize(500)).toBe('500 B');
  expect(formatFileSize(2048)).toBe('2 KB');
  expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2,5 MB');
  expect(formatFileSize(10 * 1024 * 1024)).toBe('10 MB');
});

describe('errores del servidor', () => {
  it('traduce los códigos de messaging', () => {
    const error = new ApiError('x', 422, {
      error: { code: 'unsupported_attachment_type', message: '...' },
    });
    expect(attachmentErrorFromApi(error)).toEqual({
      message:
        'Formato no soportado: solo se permiten imágenes JPG, PNG, WebP o GIF, videos MP4, WebM o MOV, y archivos PDF, TXT, ZIP, DOCX o XLSX.',
      rejected: true,
    });
    expect(
      attachmentErrorFromApi(new ApiError('x', 422, { error: { code: 'attachment_too_large' } })),
    ).toEqual({ message: 'Un archivo supera el máximo de 50 MB.', rejected: true });
  });

  it('traduce el 422 de media sin mostrar el purpose crudo', () => {
    const error = new ApiError('x', 422, {
      detail: "El archivo supera el máximo de 10 MB permitido para 'attachment'",
    });
    expect(attachmentErrorFromApi(error)?.message).not.toContain("'attachment'");
  });

  it('el 422 de media sugiere Premium cuando el archivo entraba en el límite Premium', () => {
    const error = new ApiError('x', 422, {
      detail:
        "El archivo supera el máximo de 10 MB permitido para 'attachment'. Con Premium podés subir archivos de hasta 50 MB",
    });
    expect(attachmentErrorFromApi(error)).toEqual({
      message:
        'Un archivo supera el máximo de 10 MB. Con Premium podés subir archivos de hasta 50 MB.',
      rejected: true,
    });
  });

  it('otros errores no son de adjuntos', () => {
    expect(attachmentErrorFromApi(new Error('x'))).toBeNull();
    expect(attachmentErrorFromApi(new ApiError('x', 500, null))).toBeNull();
  });
});

describe('uploadAttachment', () => {
  it('pide la URL con purpose attachment, sube el archivo y devuelve la referencia', async () => {
    const presign = presignOk();
    const put = vi.spyOn(mediaApi, 'uploadToPresignedUrl').mockResolvedValue();
    const body = new Blob(['x']);

    await expect(uploadAttachment(file({ body }))).resolves.toEqual({
      url: PUBLIC_URL,
      name: 'foto.png',
    });
    expect(presign).toHaveBeenCalledWith('attachment', {
      contentType: 'image/png',
      sizeBytes: 2048,
    });
    expect(put).toHaveBeenCalledWith(expect.anything(), body, 'image/png');
  });

  it('un archivo inválido no hace ningún request', async () => {
    const presign = presignOk();
    await expect(
      uploadAttachment(file({ contentType: 'application/x-msdownload', name: 'a.exe' })),
    ).rejects.toThrow('No se puede adjuntar "a.exe"');
    expect(presign).not.toHaveBeenCalled();
  });

  it('el uploader sube una sola vez por clientMsgId', async () => {
    const presign = presignOk();
    vi.spyOn(mediaApi, 'uploadToPresignedUrl').mockResolvedValue();
    const uploader = createAttachmentUploader();

    await uploader.upload('c1', [file()]);
    await uploader.upload('c1', [file()]);
    expect(presign).toHaveBeenCalledTimes(1);
    uploader.forget('c1');
    await uploader.upload('c1', [file()]);
    expect(presign).toHaveBeenCalledTimes(2);
  });
});

const setupChannel = async () => {
  vi.spyOn(messagesApi, 'getHistory').mockResolvedValue({
    items: [],
    nextCursor: null,
    prevCursor: null,
  });
  const hook = renderHook(() => useChannelConversation('channel'), { wrapper });
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  return hook;
};

describe('useChannelConversation con adjuntos', () => {
  it('CA1: sube los archivos y manda el mensaje con sus referencias (texto vacío)', async () => {
    presignOk();
    vi.spyOn(mediaApi, 'uploadToPresignedUrl').mockResolvedValue();
    const send = vi
      .spyOn(messagesApi, 'send')
      .mockImplementation(async (_channel, input) => sent({ clientMsgId: input.clientMsgId }));
    const { result } = await setupChannel();

    await act(() => result.current.send('  ', { attachments: [file()] }));

    expect(send).toHaveBeenCalledWith('channel', {
      clientMsgId: expect.any(String),
      content: '',
      attachments: [{ url: PUBLIC_URL, name: 'foto.png' }],
    });
    expect(result.current.messages[0]?.attachments).toEqual([stored]);
    expect(result.current.pending).toEqual([]);
  });

  it('sin texto ni adjuntos no manda nada', async () => {
    const send = vi.spyOn(messagesApi, 'send');
    const { result } = await setupChannel();

    await act(() => result.current.send('   '));

    expect(send).not.toHaveBeenCalled();
  });

  it('CA2: un rechazo de formato queda como fallido descartable, sin mandar el mensaje', async () => {
    vi.spyOn(mediaApi, 'presign').mockRejectedValue(
      new ApiError('x', 422, { detail: "Formato no soportado para 'attachment'. Permitidos: ..." }),
    );
    const send = vi.spyOn(messagesApi, 'send');
    const { result } = await setupChannel();

    await act(() => result.current.send('mirá', { attachments: [file()] }));

    expect(send).not.toHaveBeenCalled();
    expect(result.current.pending[0]).toMatchObject({
      status: 'failed',
      blocked: true,
      error:
        'Formato no soportado: solo se permiten imágenes JPG, PNG, WebP o GIF, videos MP4, WebM o MOV, y archivos PDF, TXT, ZIP, DOCX o XLSX.',
    });
  });

  it('si falla el envío después de subir, el reintento no vuelve a subir los archivos', async () => {
    const presign = presignOk();
    vi.spyOn(mediaApi, 'uploadToPresignedUrl').mockResolvedValue();
    const send = vi
      .spyOn(messagesApi, 'send')
      .mockRejectedValueOnce(new Error('Sin conexión'))
      .mockResolvedValueOnce(sent());
    const { result } = await setupChannel();

    await act(() => result.current.send('', { attachments: [file()] }));
    const failed = result.current.pending[0]!;
    expect(failed).toMatchObject({
      status: 'failed',
      attachments: [expect.objectContaining({ name: 'foto.png' })],
    });

    await act(() => result.current.retry(failed.clientMsgId));

    expect(presign).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]?.[1]).toMatchObject({ clientMsgId: failed.clientMsgId });
    expect(result.current.messages[0]?.attachments).toEqual([stored]);
  });

  it('un mensaje recibido por WebSocket trae sus adjuntos', async () => {
    const { result } = await setupChannel();

    act(() =>
      result.current.applyMessageEvent({
        eventId: 'e1',
        type: 'message.created',
        channelId: 'channel',
        bucket: 202611,
        messageId: 'm1',
        authorId: 'otro',
        content: '',
        attachments: [stored],
        edited: false,
        deleted: false,
        createdAt: '2026-11-22T00:00:00.000Z',
      }),
    );

    expect(result.current.messages[0]?.attachments).toEqual([stored]);
  });
});

describe('useDirectConversation con adjuntos', () => {
  it('CA1: sube y manda los adjuntos en un mensaje directo', async () => {
    presignOk();
    vi.spyOn(mediaApi, 'uploadToPresignedUrl').mockResolvedValue();
    const send = vi.spyOn(directMessagesApi, 'send').mockResolvedValue({
      ...sent(),
      channelId: undefined as never,
      conversationId: 'conv',
    } as never);
    const { result } = renderHook(() => useDirectConversation('otro', undefined, vi.fn()), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(() => result.current.send('', { attachments: [file()] }));

    expect(send).toHaveBeenCalledWith('otro', {
      clientMsgId: expect.any(String),
      content: '',
      attachments: [{ url: PUBLIC_URL, name: 'foto.png' }],
    });
    expect(result.current.messages[0]?.attachments).toEqual([stored]);
  });
});
