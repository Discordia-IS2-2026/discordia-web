/**
 * Eventos del socket que llegan mientras una recarga del historial está en curso.
 * Cada recarga abre su cola (`open`), todo evento que llega se anota en las colas
 * abiertas (`record`) además de aplicarse, y al llegar la respuesta se aplica la
 * respuesta y después se vuelven a aplicar los eventos anotados: así lo que pasó
 * durante la recarga le gana a una respuesta que ya puede estar vieja. `close`
 * siempre al terminar (también si falla o se cancela).
 *
 * Lo usan los DMs (useDirectConversation: carga y reload al reconectar) y los
 * canales e hilos (useChannelConversation: resync al reconectar).
 */
export interface InFlightEvents<E> {
  record: (event: E) => void;
  open: () => E[];
  close: (queue: E[]) => void;
}

export function createInFlightEvents<E>(): InFlightEvents<E> {
  const queues = new Set<E[]>();
  return {
    record: (event) => {
      for (const queue of queues) queue.push(event);
    },
    open: () => {
      const queue: E[] = [];
      queues.add(queue);
      return queue;
    },
    close: (queue) => {
      queues.delete(queue);
    },
  };
}
