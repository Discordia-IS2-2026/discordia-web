import '@testing-library/jest-dom/vitest';

import { configureDiscordia, createMemoryStorage } from '@discordia/core';

configureDiscordia({
  apiUrl: 'http://localhost:3000',
  messagingUrl: 'http://localhost:4030',
  storage: createMemoryStorage(),
});