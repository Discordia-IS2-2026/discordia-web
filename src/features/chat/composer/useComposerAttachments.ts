import { useCallback, useEffect, useRef, useState } from 'react';

import {
  ATTACHMENT_RULES,
  attachmentNeedsPremium,
  attachmentProblem,
  isImageAttachment,
  newUUID,
  normalizeAttachmentType,
  tooManyAttachmentsMessage,
} from '@discordia/core';
import type { AttachmentFile } from '@discordia/core';

import { useToast } from '../../../state/ToastContext';
import { usePremium } from '../../premium/PremiumContext';

const revokePreview = (url: string) => {
  try {
    URL.revokeObjectURL(url);
  } catch {
    // Sin soporte no hay nada que liberar.
  }
};

/** Vista previa local de una imagen; sin soporte (o si falla) se muestra como tarjeta. */
const previewFor = (file: File, contentType: string): string | undefined => {
  if (!isImageAttachment(contentType)) return undefined;
  try {
    return URL.createObjectURL(file);
  } catch {
    return undefined;
  }
};

const toAttachment = (file: File): AttachmentFile => {
  const contentType = normalizeAttachmentType(file.type);
  const previewUrl = previewFor(file, contentType);
  return {
    id: newUUID(),
    name: file.name,
    contentType,
    sizeBytes: file.size,
    body: file,
    ...(previewUrl ? { previewUrl } : {}),
  };
};

/**
 * Archivos elegidos en el composer, antes de enviar. Valida al elegirlos (CA2
 * formato, CA3 tamaño) y avisa con un error descriptivo sin pedir nada al servidor.
 */
export function useComposerAttachments() {
  const toast = useToast();
  const { isPremium, openPremium } = usePremium();
  const [attachments, setAttachments] = useState<AttachmentFile[]>([]);
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;

  // Al desmontar se liberan las vistas previas que no llegaron a enviarse.
  useEffect(
    () => () => {
      for (const item of attachmentsRef.current)
        if (item.previewUrl) revokePreview(item.previewUrl);
    },
    [],
  );

  const add = useCallback(
    (files: Iterable<File>) => {
      const accepted: AttachmentFile[] = [];
      const problems: string[] = [];
      let needsPremium = false;
      let room = ATTACHMENT_RULES.maxCount - attachmentsRef.current.length;
      for (const file of files) {
        // CA2 y CA3: formato no soportado, o más de 10 MB (50 MB con Premium).
        const problem = attachmentProblem(
          {
            name: file.name,
            contentType: normalizeAttachmentType(file.type),
            sizeBytes: file.size,
          },
          isPremium,
        );
        if (problem) {
          problems.push(problem);
          needsPremium ||= attachmentNeedsPremium({ sizeBytes: file.size }, isPremium);
          continue;
        }
        if (room <= 0) {
          problems.push(tooManyAttachmentsMessage());
          break;
        }
        accepted.push(toAttachment(file));
        room -= 1;
      }
      if (problems.length > 0) {
        toast.show(problems[0], {
          tone: 'error',
          key: 'attachment-rejected',
          duration: 6000,
          ...(needsPremium ? { action: { label: 'Hacete Premium', onClick: openPremium } } : {}),
        });
      }
      if (accepted.length > 0) setAttachments((current) => [...current, ...accepted]);
    },
    [toast, isPremium, openPremium],
  );

  const remove = useCallback((id: string) => {
    setAttachments((current) => {
      const removed = current.find((item) => item.id === id);
      if (removed?.previewUrl) revokePreview(removed.previewUrl);
      return current.filter((item) => item.id !== id);
    });
  }, []);

  /** Devuelve los archivos para enviarlos y vacía la bandeja (las vistas previas siguen vivas). */
  const take = useCallback((): AttachmentFile[] => {
    const current = attachmentsRef.current;
    setAttachments([]);
    return current;
  }, []);

  return { attachments, add, remove, take };
}

export type ComposerAttachments = ReturnType<typeof useComposerAttachments>;

/** Archivos de un pegado (Ctrl+V de una captura o un archivo copiado). */
export const filesFromClipboard = (data: DataTransfer): File[] => Array.from(data.files ?? []);
