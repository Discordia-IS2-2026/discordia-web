import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { CustomEmojiImage } from './CustomEmojiImage';

const emoji = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  serverId: 'server',
  name: 'dance',
  animated: true,
  available: false,
  url: 'https://media.test/dance.gif',
};

it('reserves reaction dimensions while loading, after deletion and on image failures', () => {
  const { rerender } = render(<CustomEmojiImage name="dance" emoji={undefined} reaction />);
  const loading = screen.getByLabelText(':dance:');
  expect(loading).toHaveClass('h-6', 'w-6');
  expect(loading).toHaveAttribute('title', 'dance');
  rerender(<CustomEmojiImage name="dance" emoji={emoji} reaction />);
  const image = screen.getByRole('img', { name: ':dance:' });
  expect(image).toHaveAttribute('src', emoji.url);
  expect(image).toHaveAttribute('title', 'dance');
  expect(image).toHaveClass('h-6', 'w-6');
  fireEvent.error(image);
  expect(screen.queryByRole('img')).not.toBeInTheDocument();
  expect(screen.getByLabelText(':dance:')).toHaveClass('h-6', 'w-6');
  expect(document.body.textContent).not.toContain(emoji.id);
  rerender(
    <CustomEmojiImage
      name="dance"
      emoji={{ ...emoji, url: 'https://media.test/recovered.gif' }}
      reaction
    />,
  );
  expect(screen.getByRole('img', { name: ':dance:' })).toHaveAttribute(
    'src',
    'https://media.test/recovered.gif',
  );
});

it('keeps unknown reaction fallbacks bounded and readable by name', () => {
  render(<CustomEmojiImage name="very_long_unknown_name" emoji={null} reaction />);
  expect(screen.getByLabelText(':very_long_unknown_name:')).toHaveClass('h-6', 'w-6');
  expect(screen.getByTitle('very_long_unknown_name')).toHaveTextContent('?');
});
