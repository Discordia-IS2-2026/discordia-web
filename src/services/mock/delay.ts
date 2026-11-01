/** Latencia simulada de los mocks, para que se vean los estados de carga. */
export const MOCK_LATENCY_MS = 400;

export const delay = (ms = MOCK_LATENCY_MS) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));
