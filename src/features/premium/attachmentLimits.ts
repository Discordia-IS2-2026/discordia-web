const MB = 1024 * 1024;

/**
 * Límites por archivo. Los 10 MB son los de discordia-media (purpose
 * "attachment"); los 50 MB de Premium los tiene que aplicar media también
 * consultando a billing: esta validación es solo de UX y se puede saltear.
 */
export const STANDARD_ATTACHMENT_MAX_BYTES = 10 * MB;
export const PREMIUM_ATTACHMENT_MAX_BYTES = 50 * MB;

export const attachmentLimitBytes = (isPremium: boolean) =>
  isPremium ? PREMIUM_ATTACHMENT_MAX_BYTES : STANDARD_ATTACHMENT_MAX_BYTES;

export const formatMegabytes = (bytes: number) => `${Math.round(bytes / MB)} MB`;

export type AttachmentCheck =
  | { ok: true }
  /** Lo resolvería Premium: el archivo entra en 50 MB. */
  | { ok: false; reason: 'needs-premium'; file: File; limitBytes: number }
  /** Ni con Premium: supera los 50 MB. */
  | { ok: false; reason: 'too-large'; file: File; limitBytes: number };

/** Revisa los archivos antes de subirlos. Devuelve el primer problema. */
export function checkAttachments(files: Iterable<File>, isPremium: boolean): AttachmentCheck {
  const limitBytes = attachmentLimitBytes(isPremium);
  for (const file of files) {
    if (file.size <= limitBytes) continue;
    const premiumWouldFit = !isPremium && file.size <= PREMIUM_ATTACHMENT_MAX_BYTES;
    return { ok: false, reason: premiumWouldFit ? 'needs-premium' : 'too-large', file, limitBytes };
  }
  return { ok: true };
}
