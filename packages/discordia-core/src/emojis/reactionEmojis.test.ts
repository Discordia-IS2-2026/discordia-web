import { afterEach, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import {
  reactionEmojiAccess,
  reactionErrorMessage,
  rememberReactionRejection,
} from './reactionEmojis';
import {
  forgetDeletedEmoji,
  getCachedEmoji,
  rememberCreatedEmoji,
  resetEmojiCache,
} from './emojiCache';
import type { ServerEmoji } from '../types/server';

const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const emoji: ServerEmoji = {
  id,
  name: 'dance',
  serverId: 'origin',
  animated: true,
  url: 'https://media.test/dance.gif',
  createdAt: '',
  createdBy: 'actor',
};
const token = `<a:dance:${id}>`;
afterEach(resetEmojiCache);

it('allows Unicode without a catalog and requires both membership and Premium for external customs', () => {
  expect(reactionEmojiAccess('👍', [], null, false)).toBe('allowed');
  expect(reactionEmojiAccess(token, [], null, true)).toBe('unavailable');
  expect(reactionEmojiAccess(token, [emoji], 'origin', false)).toBe('allowed');
  expect(reactionEmojiAccess(token, [emoji], 'other', false)).toBe('premium');
  expect(reactionEmojiAccess(token, [emoji], null, false)).toBe('premium');
  expect(reactionEmojiAccess(token, [emoji], null, true)).toBe('allowed');
});

it('never uses a historical image as evidence of current authorization', () => {
  rememberCreatedEmoji(emoji);
  expect(reactionEmojiAccess(token, [], 'origin', true)).toBe('unavailable');
  forgetDeletedEmoji('origin', id);
  expect(reactionEmojiAccess(token, [emoji], 'origin', true)).toBe('unavailable');
  expect(getCachedEmoji(id)?.url).toBe(emoji.url);
});

it('invalidates a rejected emoji for selection while keeping the historical image', () => {
  rememberCreatedEmoji(emoji);
  rememberReactionRejection(
    token,
    new ApiError('unknown', 422, { error: { code: 'unknown_emoji' } }),
  );
  expect(reactionEmojiAccess(token, [emoji], 'origin', true)).toBe('unavailable');
  expect(getCachedEmoji(id)?.url).toBe(emoji.url);
});

it('distinguishes availability, Premium and connectivity without exposing technical details', () => {
  expect(reactionErrorMessage(new ApiError('x', 422, { code: 'unknown_emoji' }))).toContain(
    'no está disponible',
  );
  expect(reactionErrorMessage(new ApiError('x', 403, { code: 'premium_required' }))).toContain(
    'Necesitás Premium',
  );
  expect(
    reactionErrorMessage(new ApiError('x', 503, { code: 'premium_verification_unavailable' })),
  ).toContain('comprobar Premium');
  expect(reactionErrorMessage(new Error('secret endpoint'))).toContain('conexión');
});
