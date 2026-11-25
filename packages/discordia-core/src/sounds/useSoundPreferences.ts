import { useContext } from 'react';

import { SoundPreferencesContext } from './SoundPreferencesContext';

export const useSoundPreferences = () => useContext(SoundPreferencesContext);
