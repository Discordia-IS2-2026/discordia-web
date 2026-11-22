import { cx } from '../../ui/cx';
import { Icon } from '../../ui/Icon';

/**
 * Descarga el archivo con su nombre original. `download` solo no alcanza: los
 * archivos están en otro origen (MinIO) y el navegador lo ignora, así que se baja
 * con fetch (MinIO permite CORS desde la web) y se guarda desde un object URL.
 */
async function downloadAttachment(url: string, name: string): Promise<boolean> {
  try {
    const response = await fetch(url);
    if (!response.ok) return false;
    const objectUrl = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    // Diferido: algunos navegadores todavía están leyendo el blob al volver del click.
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    return true;
  } catch {
    return false;
  }
}

/** Botón de descarga de un adjunto. Si la descarga falla, abre el archivo en otra pestaña. */
export function DownloadLink({
  url,
  name,
  className,
}: {
  url: string;
  name: string;
  className?: string;
}) {
  return (
    <a
      aria-label={`Descargar ${name}`}
      className={cx(
        'grid h-8 w-8 shrink-0 place-items-center rounded-lg text-fg-subtle transition hover:text-fg focus-visible:outline-2 focus-visible:outline-primary-300',
        className,
      )}
      download={name}
      href={url}
      onClick={(event) => {
        event.preventDefault();
        void downloadAttachment(url, name).then((ok) => {
          if (!ok) window.open(url, '_blank', 'noopener,noreferrer');
        });
      }}
      rel="noopener noreferrer"
      target="_blank"
    >
      <Icon name="download" size={18} />
    </a>
  );
}
