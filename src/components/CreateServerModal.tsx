import { useCallback, useEffect, useRef, useState } from 'react';

import {
  findServerTemplate,
  getUserErrorMessage,
  hasTemplateStructure,
  suggestedServerName,
  useServerTemplates,
} from '@discordia/core';

import type {
  Server,
  ServerAudience,
  ServerTemplate,
  ServerTemplateChannel,
  ServerTemplateId,
} from '@discordia/core';
import { Modal } from '../ui/Modal';

interface CreateServerModalProps {
  onClose: () => void;
  onCreate: (name: string, template: ServerTemplateId) => Promise<Server>;
  onCreated: (server: Server) => void;
  /** "¿Ya tienes una invitación?": cierra este modal y abre el de unirse. */
  onJoinInstead?: () => void;
  /** Para sugerir el nombre ("Servidor de Ana"). */
  userName?: string | null;
}

/**
 * Crear servidor en tres pasos, como Discord:
 * 1. template: elegir "Crear mi plantilla" o una plantilla predeterminada;
 * 2. audience: "¿para una comunidad o para tus amigos?" (se puede omitir);
 * 3. customize: el nombre, sugerido según el paso anterior.
 * El ícono no se pide acá: se configura después en Ajustes del servidor.
 */
type Step = 'template' | 'audience' | 'customize';

function TemplateCard({
  option,
  onSelect,
}: {
  option: ServerTemplate;
  onSelect: (id: ServerTemplateId) => void;
}) {
  return (
    <li>
      <button className="server-template-card" onClick={() => onSelect(option.id)} type="button">
        <span className="server-template-emoji" aria-hidden="true">
          {option.emoji}
        </span>
        <span className="server-template-title">{option.title}</span>
        <span className="server-template-chevron" aria-hidden="true">
          ›
        </span>
      </button>
    </li>
  );
}

const channelLabel = (channel: ServerTemplateChannel) =>
  channel.type === 'VOICE' ? `🔊 ${channel.name}` : `# ${channel.name}`;

/** Vista previa de lo que crea la plantilla (solo si vino del backend). */
function TemplateStructure({ template }: { template: ServerTemplate }) {
  const groups = [
    ...(template.uncategorized.length
      ? [{ name: 'Sin categoría', channels: template.uncategorized }]
      : []),
    ...template.categories,
  ];
  return (
    <ul className="server-template-structure" aria-label="Canales que se van a crear">
      {groups.map((group) => (
        <li key={group.name}>
          <span className="server-template-category">{group.name}</span>
          <span className="server-template-channels">
            {group.channels.map(channelLabel).join('  ·  ')}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function CreateServerModal({
  onClose,
  onCreate,
  onCreated,
  onJoinInstead,
  userName,
}: CreateServerModalProps) {
  const [step, setStep] = useState<Step>('template');
  const [template, setTemplate] = useState<ServerTemplateId>('custom');
  const [name, setName] = useState('');
  const [suggestedName, setSuggestedName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const { templates } = useServerTemplates();
  const customTemplate = findServerTemplate(templates, 'custom');
  const presetTemplates = templates.filter((option) => option.id !== 'custom');

  // Solo se pide confirmación si el usuario escribió un nombre propio.
  const requestClose = useCallback(() => {
    const edited = step === 'customize' && name.trim() !== '' && name !== suggestedName;
    if (
      !isLoading &&
      (!edited || window.confirm('Tenés cambios sin guardar. ¿Querés descartarlos?'))
    )
      onClose();
  }, [isLoading, name, onClose, step, suggestedName]);

  useEffect(() => {
    if (step === 'customize') inputRef.current?.focus();
  }, [step]);

  const chooseTemplate = (id: ServerTemplateId) => {
    setTemplate(id);
    setStep('audience');
  };

  const chooseAudience = (audience: ServerAudience | null) => {
    const suggestion = suggestedServerName(userName, audience);
    setSuggestedName(suggestion);
    setName(suggestion);
    setError(null);
    setStep('customize');
  };

  const back = () => {
    setError(null);
    setStep(step === 'customize' ? 'audience' : 'template');
  };

  if (step === 'template') {
    return (
      <Modal
        labelledBy="create-server-title"
        className="modal create-server-modal"
        onClose={requestClose}
      >
        <h2 id="create-server-title">Crea tu servidor</h2>
        <p>Tu servidor es donde te reúnes con tus amigos. Crea el tuyo y empieza a hablar.</p>

        <ul className="server-template-list" aria-label="Plantillas de servidor">
          <TemplateCard option={customTemplate} onSelect={chooseTemplate} />
        </ul>
        <h3 className="server-template-heading">Comienza con una plantilla</h3>
        <ul className="server-template-list" aria-label="Plantillas predeterminadas">
          {presetTemplates.map((option) => (
            <TemplateCard key={option.id} option={option} onSelect={chooseTemplate} />
          ))}
        </ul>

        {onJoinInstead && (
          <div className="create-server-join">
            <h3>¿Ya tienes una invitación?</h3>
            <button className="secondary-button" onClick={onJoinInstead} type="button">
              Únete a un servidor
            </button>
          </div>
        )}
      </Modal>
    );
  }

  if (step === 'audience') {
    return (
      <Modal
        labelledBy="create-server-title"
        className="modal create-server-modal"
        onClose={requestClose}
      >
        <h2 id="create-server-title">Cuéntanos más acerca de tu servidor</h2>
        <p>
          Para ayudarte con la configuración, ¿tu nuevo servidor es solo para unos cuantos amigos o
          para una comunidad más grande?
        </p>

        <ul className="server-template-list" aria-label="Para quién es el servidor">
          <li>
            <button
              className="server-template-card"
              onClick={() => chooseAudience('community')}
              type="button"
            >
              <span className="server-template-emoji" aria-hidden="true">
                🌐
              </span>
              <span className="server-template-title">Para un club o comunidad</span>
              <span className="server-template-chevron" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
          <li>
            <button
              className="server-template-card"
              onClick={() => chooseAudience('friends')}
              type="button"
            >
              <span className="server-template-emoji" aria-hidden="true">
                🫂
              </span>
              <span className="server-template-title">Para mí y mis amigos</span>
              <span className="server-template-chevron" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
        </ul>

        <p className="create-server-skip">
          ¿No estás seguro? Puedes{' '}
          <button className="link-button" onClick={() => chooseAudience(null)} type="button">
            omitir esta pregunta
          </button>{' '}
          por ahora.
        </p>

        <div className="modal-actions create-server-footer">
          <button className="secondary-button" onClick={back} type="button">
            Atrás
          </button>
        </div>
      </Modal>
    );
  }

  const chosen = findServerTemplate(templates, template);

  return (
    <Modal
      labelledBy="create-server-title"
      className="modal create-server-modal"
      onClose={requestClose}
      busy={isLoading}
    >
      <h2 id="create-server-title">Personaliza tu servidor</h2>
      <p>
        Dale una personalidad propia a tu nuevo servidor con un nombre. Siempre puedes cambiarlo más
        tarde, y agregarle un ícono desde los ajustes del servidor.
      </p>

      <div className="server-template-chosen">
        <span className="server-template-emoji" aria-hidden="true">
          {chosen.emoji}
        </span>
        <div>
          <strong>{chosen.title}</strong>
          <span>{chosen.description}</span>
        </div>
      </div>
      {hasTemplateStructure(chosen) && <TemplateStructure template={chosen} />}

      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const trimmedName = name.trim();

          if (!trimmedName) {
            setError('Escribe un nombre para tu servidor.');
            return;
          }

          setError(null);
          setIsLoading(true);

          try {
            const server = await onCreate(trimmedName, template);
            onCreated(server);
          } catch (caughtError) {
            setError(getUserErrorMessage(caughtError, 'Ocurrió un error al crear el servidor.'));
            setIsLoading(false);
          }
        }}
      >
        <label htmlFor="server-name">Nombre del servidor</label>
        <input
          autoComplete="off"
          disabled={isLoading}
          id="server-name"
          maxLength={100}
          onChange={(event) => setName(event.target.value)}
          placeholder="Mi servidor increíble"
          ref={inputRef}
          value={name}
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions create-server-footer">
          <button className="secondary-button" disabled={isLoading} onClick={back} type="button">
            Atrás
          </button>
          <button className="primary-button" disabled={isLoading || !name.trim()} type="submit">
            {isLoading ? (
              <>
                <span className="spinner" aria-hidden="true" /> Creando...
              </>
            ) : (
              'Crear'
            )}
          </button>
        </div>
      </form>
    </Modal>
  );
}
