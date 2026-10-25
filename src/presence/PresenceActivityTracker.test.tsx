import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { PresenceContext, type PresenceContextValue } from '@discordia/core';
import { PresenceActivityTracker } from './PresenceActivityTracker';

function renderWith(reportActivity = vi.fn()) {
  const value: PresenceContextValue = {
    presence: {},
    isConnected: true,
    watch: vi.fn(() => () => undefined),
    choice: 'auto',
    setChoice: vi.fn(),
    reportActivity,
  };
  render(
    <PresenceContext.Provider value={value}>
      <PresenceActivityTracker />
    </PresenceContext.Provider>,
  );
  return reportActivity;
}

describe('PresenceActivityTracker (CA2)', () => {
  it('reporta actividad al interactuar con la pestaña visible', () => {
    const reportActivity = renderWith();

    fireEvent.keyDown(window, { key: 'a' });
    fireEvent.pointerDown(window);

    expect(reportActivity).toHaveBeenCalledTimes(2);
  });

  it('no reporta actividad si la pestaña está oculta', () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const reportActivity = renderWith();

    fireEvent.keyDown(window, { key: 'a' });

    expect(reportActivity).not.toHaveBeenCalled();
    visibility.mockRestore();
  });
});
