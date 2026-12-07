import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';

import { MAX_BLOCKED_WORDS, blockedWordProblem, normalizeBlockedWord } from '@discordia/core';
import type { ServerSummary } from '@discordia/core';

import { useServices } from '../../services/ServicesContext';
import { useToast } from '../../state/ToastContext';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { Icon } from '../../ui/Icon';
import { TextField } from '../../ui/TextField';
import { AdminSectionHeader, ListStatus } from './AdminSection';
import { loadBlockedWordsErrorMessage, saveBlockedWordsErrorMessage } from './moderationErrors';

const sameList = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((word, index) => word === b[index]);

/**
 * Palabras prohibidas del servidor. Agregar y quitar edita un borrador local;
 * "Guardar cambios" confirma y reemplaza la lista en servers, que la aplica a
 * los mensajes enviados desde ese momento.
 */
export function WordFilterTab({ server }: { server: ServerSummary }) {
  const { moderation } = useServices();
  const toast = useToast();
  const [saved, setSaved] = useState<string[]>([]);
  const [draft, setDraft] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const words = await moderation.getBlockedWords(server.id, signal);
        if (signal?.aborted) return;
        setSaved(words);
        setDraft(words);
      } catch (error) {
        if (signal?.aborted) return;
        setLoadError(loadBlockedWordsErrorMessage(error));
      } finally {
        if (!signal?.aborted) setIsLoading(false);
      }
    },
    [moderation, server.id],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const dirty = !sameList(saved, draft);

  const add = (event: FormEvent) => {
    event.preventDefault();
    const problem = blockedWordProblem(input, draft);
    if (problem) {
      setInputError(problem);
      return;
    }
    setDraft([...draft, normalizeBlockedWord(input)]);
    setInput('');
    setInputError(null);
    setSaveError(null);
  };

  const remove = (word: string) => {
    setDraft(draft.filter((item) => item !== word));
    setSaveError(null);
  };

  const save = async () => {
    setIsSaving(true);
    setSaveError(null);
    try {
      const words = await moderation.updateBlockedWords(server.id, draft);
      setSaved(words);
      setDraft(words);
      toast.show('Lista actualizada. Se aplica a los mensajes que se envíen desde ahora.', {
        tone: 'success',
      });
    } catch (error) {
      setSaveError(saveBlockedWordsErrorMessage(error));
    } finally {
      setIsSaving(false);
    }
  };

  const ready = !isLoading && !loadError;

  return (
    <>
      <AdminSectionHeader
        description="Los mensajes que contengan alguna de estas palabras no se envían, y se le avisa el motivo a quien los escribió."
        title="Palabras prohibidas"
      />
      <ListStatus
        error={loadError}
        isLoading={isLoading}
        loadingLabel="Cargando palabras prohibidas..."
        onRetry={() => void load()}
      />
      {ready && (
        <>
          <form className="mb-5 flex items-start gap-2" noValidate onSubmit={add}>
            <TextField
              autoComplete="off"
              className="min-w-0 flex-1"
              disabled={isSaving}
              hideLabel
              label="Palabra a prohibir"
              message={
                inputError ??
                'Una sola palabra. No distingue mayúsculas ni tildes y solo bloquea la palabra completa.'
              }
              onChange={(event) => {
                setInput(event.target.value);
                setInputError(null);
              }}
              placeholder="Escribí una palabra"
              state={inputError ? 'invalid' : 'idle'}
              value={input}
            />
            <Button
              disabled={isSaving || input.trim().length === 0}
              type="submit"
              variant="secondary"
            >
              Agregar
            </Button>
          </form>

          {draft.length === 0 ? (
            <EmptyState
              className="py-10"
              description="Agregá una palabra para empezar a filtrar los mensajes."
              icon="shield"
              title="No hay palabras prohibidas"
            />
          ) : (
            <ul aria-label="Palabras prohibidas" className="flex flex-wrap gap-2">
              {draft.map((word) => (
                <li
                  className="flex animate-enter items-center gap-1 rounded-full border border-white/10 bg-white/5 py-1 pr-1 pl-3 text-sm"
                  key={word}
                >
                  <span>{word}</span>
                  <button
                    aria-label={`Quitar «${word}»`}
                    className="grid h-6 w-6 place-items-center rounded-full text-fg-subtle transition-colors hover:bg-danger-500/20 hover:text-danger-300 focus-visible:outline-2 focus-visible:outline-primary-300 disabled:opacity-50"
                    disabled={isSaving}
                    onClick={() => remove(word)}
                    type="button"
                  >
                    <Icon name="x" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-white/5 pt-4">
            <p className="mr-auto text-xs text-fg-subtle" role="status">
              {draft.length} de {MAX_BLOCKED_WORDS} palabras
              {dirty && ' · Tenés cambios sin guardar'}
            </p>
            {dirty && (
              <Button
                disabled={isSaving}
                onClick={() => {
                  setDraft(saved);
                  setSaveError(null);
                }}
                variant="secondary"
              >
                Descartar
              </Button>
            )}
            <Button disabled={!dirty} loading={isSaving} onClick={() => void save()}>
              {isSaving ? 'Guardando...' : 'Guardar cambios'}
            </Button>
          </div>
          {saveError && (
            <p className="mt-3 text-sm text-danger-300" role="alert">
              {saveError}
            </p>
          )}
        </>
      )}
    </>
  );
}
