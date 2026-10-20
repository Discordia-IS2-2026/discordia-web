import { createContext } from 'react';
import type { DirectMessagesRealtime } from '@discordia/core';

export const DirectMessagesRealtimeContext = createContext<DirectMessagesRealtime | null>(null);
