import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { MentionBadge } from './MentionBadge';
import { formatMentionCount, mentionCountLabel } from './mentionCount';

describe('MentionBadge', () => {
  it('is hidden at 0', () => {
    const { container } = render(<MentionBadge className="channel-mention-badge" count={0} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the count with an accessible label', () => {
    render(<MentionBadge className="channel-mention-badge" count={1} />);
    expect(screen.getByRole('img', { name: '1 mención' })).toHaveTextContent('1');
  });

  it('shows 99+ above 99 and the exact number in the label', () => {
    render(<MentionBadge className="server-mention-badge" count={100} />);
    expect(screen.getByRole('img', { name: '100 menciones' })).toHaveTextContent('99+');
  });
});

describe('mentionCount', () => {
  it('formats with a configurable cap', () => {
    expect(formatMentionCount(99)).toBe('99');
    expect(formatMentionCount(100)).toBe('99+');
    expect(formatMentionCount(10, 9)).toBe('9+');
  });

  it('labels singular and plural', () => {
    expect(mentionCountLabel(1)).toBe('1 mención');
    expect(mentionCountLabel(2)).toBe('2 menciones');
  });
});
