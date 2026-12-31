import { safeLink } from '@/features/home/links';
import { can } from '@/features/household/permissions';
import { formatCode } from '@/features/household/invite-panel';
import { groupItems } from '@/features/lists/api';
import { parseQuickAdd } from '@/features/lists/quick-add';
import { remindersToSchedule } from '@/features/reminders/local-notifications';
import { isOverdue } from '@/features/tasks/api';
import { addMonths, monthGrid, relativeDay, startOfWeek, timeAgo } from '@/lib/dates';
import { toUserMessage } from '@/lib/errors';
import type { Reminder, ShoppingItem } from '@/lib/models';
import { inviteCodeSchema, signUpSchema, validate } from '@/lib/validation';

describe('dates', () => {
  it('builds a Monday-first 6-week grid', () => {
    const grid = monthGrid(new Date(2026, 10, 15));
    expect(grid).toHaveLength(42);
    expect(grid[0]!.getDay()).toBe(1);
    expect(grid.some((d) => d.getMonth() === 10 && d.getDate() === 1)).toBe(true);
  });
  it('startOfWeek returns Monday', () => {
    expect(startOfWeek(new Date(2026, 10, 30)).getDate()).toBe(30); // Monday
    expect(startOfWeek(new Date(2026, 11, 6)).getDate()).toBe(30); // Sunday → previous Monday
  });
  it('clamps addMonths', () => {
    expect(addMonths(new Date(2026, 0, 31), 1).getDate()).toBe(28);
  });
  it('labels relative days', () => {
    const now = new Date(2026, 5, 10, 12);
    expect(relativeDay(new Date(2026, 5, 10, 20), now)).toBe('Today');
    expect(relativeDay(new Date(2026, 5, 11, 1), now)).toBe('Tomorrow');
    expect(relativeDay(new Date(2026, 5, 9, 23), now)).toBe('Yesterday');
  });
  it('formats time ago', () => {
    const now = new Date(2026, 5, 10, 12);
    expect(timeAgo(new Date(now.getTime() - 30_000), now)).toBe('just now');
    expect(timeAgo(new Date(now.getTime() - 5 * 60_000), now)).toBe('5m ago');
    expect(timeAgo(new Date(now.getTime() - 3 * 3_600_000), now)).toBe('3h ago');
  });
});

describe('validation', () => {
  it('normalises invite codes', () => {
    expect(inviteCodeSchema.parse('abcd-efgh-jkmn')).toBe('ABCDEFGHJKMN');
    expect(inviteCodeSchema.safeParse('short').success).toBe(false);
  });
  it('requires a strong-enough password and valid email on sign-up', () => {
    const r = validate(signUpSchema, { displayName: ' ', email: 'nope', password: 'abc' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(Object.keys(r.errors).sort()).toEqual(['displayName', 'email', 'password']);
    const ok = validate(signUpSchema, { displayName: 'Sara', email: ' Sara@Example.com ', password: 'abcd1234' });
    expect(ok.ok && ok.data.email).toBe('sara@example.com');
  });
});

describe('errors', () => {
  it('maps auth codes to friendly messages', () => {
    expect(toUserMessage({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toMatch(/don’t match/);
  });
  it('passes through deliberate RPC messages', () => {
    expect(toUserMessage({ code: '42501', message: 'Only household admins can invite members' })).toBe('Only household admins can invite members');
  });
  it('hides raw database internals', () => {
    expect(toUserMessage({ code: '42501', message: 'new row violates row-level security policy for table "tasks"' })).toBe(
      'You don’t have permission to do that in this household.',
    );
  });
  it('detects offline', () => {
    expect(toUserMessage(new TypeError('Network request failed'))).toMatch(/offline/);
  });
  it('explains the sign-up email limit honestly', () => {
    expect(toUserMessage({ code: 'over_email_send_rate_limit', message: 'email rate limit exceeded', status: 429 })).toMatch(/in an hour/);
  });
  it('explains an expired email link', () => {
    expect(toUserMessage({ code: 'otp_expired', message: 'Email link is invalid or has expired' })).toMatch(/expired or was already used/);
  });
  it('explains a blocked sign-in pop-up instead of a generic error', () => {
    expect(toUserMessage({ code: 'ERR_WEB_BROWSER_BLOCKED', message: 'x'.repeat(200) })).toMatch(/Safari or Chrome/);
  });
});

describe('permissions mirror', () => {
  it('only lets owners invite admins', () => {
    expect(can.inviteRole('owner', 'admin')).toBe(true);
    expect(can.inviteRole('admin', 'admin')).toBe(false);
    expect(can.inviteRole('admin', 'teen')).toBe(true);
    expect(can.inviteRole('adult', 'child')).toBe(false);
    expect(can.inviteRole('owner', 'owner')).toBe(false);
  });
  it('restricts content creation by role', () => {
    expect(can.createEvent('teen')).toBe(true);
    expect(can.createEvent('child')).toBe(false);
    expect(can.postAnnouncement('teen')).toBe(false);
    expect(can.createList('child')).toBe(false);
    expect(can.createList('helper')).toBe(true);
    expect(can.assignOthers('teen')).toBe(false);
  });
});

describe('lists', () => {
  it('parses quick-add quantities', () => {
    expect(parseQuickAdd('2 x Milk')).toEqual({ name: 'Milk', quantity: '2' });
    expect(parseQuickAdd('Eggs x12')).toEqual({ name: 'Eggs', quantity: '12' });
    expect(parseQuickAdd('Rice 2kg')).toEqual({ name: 'Rice', quantity: '2kg' });
    expect(parseQuickAdd('  Bread ')).toEqual({ name: 'Bread', quantity: null });
  });
  it('groups items by category with completed last', () => {
    const item = (id: string, category: string | null, is_done = false) => ({ id, name: id, category, is_done }) as ShoppingItem;
    const groups = groupItems([item('a', 'Dairy'), item('b', null), item('c', 'Bakery'), item('d', 'Dairy', true)]);
    expect(groups.map((g) => g.title)).toEqual(['Bakery', 'Dairy', 'Other', 'Completed']);
  });
});

describe('tasks, reminders and links', () => {
  it('flags overdue open tasks only', () => {
    const now = new Date(2026, 0, 2);
    expect(isOverdue({ status: 'open', due_at: new Date(2026, 0, 1).toISOString() }, now)).toBe(true);
    expect(isOverdue({ status: 'done', due_at: new Date(2026, 0, 1).toISOString() }, now)).toBe(false);
    expect(isOverdue({ status: 'open', due_at: null }, now)).toBe(false);
  });
  it('schedules only future, unfinished reminders', () => {
    const now = new Date(2026, 0, 1, 12);
    const r = (id: string, at: Date, is_done = false) => ({ id, remind_at: at.toISOString(), is_done }) as Reminder;
    const out = remindersToSchedule([r('past', new Date(2026, 0, 1, 11)), r('future', new Date(2026, 0, 1, 13)), r('done', new Date(2026, 0, 2), true)], now);
    expect(out.map((x) => x.id)).toEqual(['future']);
  });
  it('only follows known in-app notification links', () => {
    expect(safeLink('/task/123e4567-e89b-12d3-a456-426614174000')).toBe('/task/123e4567-e89b-12d3-a456-426614174000');
    expect(safeLink('/reminders')).toBe('/reminders');
    expect(safeLink('https://evil.example')).toBeNull();
    expect(safeLink('/task/../../etc')).toBeNull();
  });
  it('formats invite codes for reading aloud', () => {
    expect(formatCode('ABCDEFGHJKMN')).toBe('ABCD-EFGH-JKMN');
  });
});

describe('chat and library helpers', () => {
  const { isGroupedWithNext } = jest.requireActual<typeof import('@/features/chat/api')>('@/features/chat/api');
  const { filterLibrary, normaliseUrl } = jest.requireActual<typeof import('@/features/library/api')>('@/features/library/api');

  it('groups consecutive messages from one sender within five minutes', () => {
    const msgs = [
      { sender_id: 'a', created_at: '2026-11-30T10:04:00Z' },
      { sender_id: 'a', created_at: '2026-11-30T10:00:00Z' },
      { sender_id: 'b', created_at: '2026-11-30T09:00:00Z' },
    ];
    expect(isGroupedWithNext(msgs, 0)).toBe(true);
    expect(isGroupedWithNext(msgs, 1)).toBe(false);
    expect(isGroupedWithNext(msgs, 2)).toBe(false);
  });

  it('normalises links to https and rejects junk', () => {
    expect(normaliseUrl('school.example/portal')).toBe('https://school.example/portal');
    expect(normaliseUrl('http://a.com')).toBe('https://a.com/');
    expect(normaliseUrl('not a link')).toBeNull();
    expect(normaliseUrl('javascript:alert(1)')).toBeNull();
    expect(normaliseUrl('')).toBeNull();
  });

  it('filters the library by kind and text', () => {
    const base = { household_id: 'h', url: null, adults_only: false, created_by: null, created_at: '', updated_at: '', file_path: null, file_key_version: null, file_meta: null };
    const items = [
      { ...base, id: '1', kind: 'note' as const, title: 'Wi-Fi', body: 'password on router' },
      { ...base, id: '2', kind: 'contact' as const, title: 'Doctor', body: 'Dr Amina' },
    ];
    expect(filterLibrary(items, 'router', 'all').map((i) => i.id)).toEqual(['1']);
    expect(filterLibrary(items, '', 'contact').map((i) => i.id)).toEqual(['2']);
    expect(filterLibrary(items, 'AMINA', 'all').map((i) => i.id)).toEqual(['2']);
  });
});

describe('security helpers', () => {
  const { shouldRelock, RELOCK_AFTER_MS } = jest.requireActual<typeof import('@/features/security/app-lock')>('@/features/security/app-lock');

  it('relocks only after the grace period and only when enabled', () => {
    expect(shouldRelock(0, RELOCK_AFTER_MS, true)).toBe(true);
    expect(shouldRelock(0, RELOCK_AFTER_MS - 1, true)).toBe(false);
    expect(shouldRelock(0, RELOCK_AFTER_MS * 2, false)).toBe(false);
    expect(shouldRelock(null, RELOCK_AFTER_MS * 2, true)).toBe(false);
  });

  it('shows the rate-limit message to people', () => {
    expect(toUserMessage({ code: 'P0429', message: 'You are doing that too quickly. Please wait a moment and try again.' })).toMatch(/too quickly/);
  });

  it('privacy policy covers deletion, export and children', () => {
    const { privacyPolicy } = jest.requireActual<typeof import('@/features/legal/privacy-policy')>('@/features/legal/privacy-policy');
    const text = JSON.stringify(privacyPolicy);
    expect(text).toMatch(/Delete your account/);
    expect(text).toMatch(/Download your data/);
    expect(text).toMatch(/Children/);
    expect(text).toMatch(/is end-to-end encrypted/);
    expect(text).toMatch(/secret words/);
    expect(text).toMatch(/A few things are not encrypted/);
    expect(text).not.toMatch(/is not end-to-end encrypted/);
    expect(text).toMatch(/Crash reports/);
  });

  it('the policy and the terms match their copies in docs and say how to reach us', () => {
    const { readFileSync } = jest.requireActual<typeof import('fs')>('fs');
    const { PRIVACY_UPDATED, privacyPolicy } = jest.requireActual<typeof import('@/features/legal/privacy-policy')>('@/features/legal/privacy-policy');
    const { TERMS_UPDATED, terms } = jest.requireActual<typeof import('@/features/legal/terms')>('@/features/legal/terms');
    for (const [file, updated, sections] of [['docs/PRIVACY.md', PRIVACY_UPDATED, privacyPolicy], ['docs/TERMS.md', TERMS_UPDATED, terms]] as const) {
      const doc = readFileSync(file, 'utf8');
      expect(doc).toContain(`Last updated ${updated}`);
      for (const { heading, body } of sections) for (const line of [`## ${heading}`, ...body]) expect(doc).toContain(line);
      expect(JSON.stringify(sections)).toMatch(/@onehome491/);
    }
  });
});

describe('swipe up to open', () => {
  it('opens after a long enough swipe or a quick upward flick', () => {
    const { shouldOpen, OPEN_AT } = jest.requireActual<typeof import('@/features/security/swipe-to-open')>('@/features/security/swipe-to-open');
    expect(shouldOpen(-800 * OPEN_AT, 0, 800)).toBe(true);
    expect(shouldOpen(-800 * OPEN_AT + 1, 0, 800)).toBe(false);
    expect(shouldOpen(-40, -1500, 800)).toBe(true);
    expect(shouldOpen(-5, -1500, 800)).toBe(false);
    expect(shouldOpen(60, 2000, 800)).toBe(false);
    expect(shouldOpen(-500, 0, 0)).toBe(false);
  });
});

describe('chat upgrade helpers', () => {
  const chat = jest.requireActual<typeof import('@/features/chat/api')>('@/features/chat/api');

  it('works out who has read my message', () => {
    const msg = { created_at: '2026-11-30T10:00:00Z', sender_id: 'me' };
    const members = [
      { user_id: 'me', last_read_at: '2026-11-30T11:00:00Z' },
      { user_id: 'a', last_read_at: '2026-11-30T10:00:01Z' },
      { user_id: 'b', last_read_at: '2026-11-30T09:59:00Z' },
      { user_id: 'c', last_read_at: null },
    ];
    expect(chat.readBy(msg, members)).toEqual(['a']);
  });

  it('previews attachments in lists and replies', () => {
    expect(chat.messagePreview({ body: null, attachment_kind: 'image' })).toBe('📷 Photo');
    expect(chat.messagePreview({ body: 'Look', attachment_kind: 'image' })).toBe('📷 Look');
    expect(chat.messagePreview({ body: null, attachment_kind: 'audio' })).toBe('🎤 Voice message');
    expect(chat.messagePreview({ body: 'hi', attachment_kind: null })).toBe('hi');
  });

  it('keeps uploads inside the conversation folder and rejects unknown types', () => {
    expect(chat.attachmentPath('conv-1', 'image/jpeg', 'abc')).toBe('conv-1/abc.jpg');
    expect(chat.attachmentPath('conv-1', 'audio/mp4', 'abc')).toBe('conv-1/abc.m4a');
    expect(() => chat.attachmentPath('conv-1', 'application/x-sh', 'abc')).toThrow();
  });

  it('reads downloaded photos even when Blob has no arrayBuffer (React Native)', async () => {
    const bytes = new Uint8Array([1, 2, 3, 250]);
    const RealReader = global.FileReader;
    class FakeReader {
      result: ArrayBuffer | null = null;
      error: Error | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsArrayBuffer() {
        this.result = bytes.slice().buffer;
        setTimeout(() => this.onload?.(), 0);
      }
    }
    global.FileReader = FakeReader as unknown as typeof FileReader;
    try {
      const rnBlob = { size: 4, type: 'application/octet-stream' } as unknown as Blob;
      expect(Array.from(await chat.blobBytes(rnBlob))).toEqual([1, 2, 3, 250]);
    } finally {
      global.FileReader = RealReader;
    }
    const webBlob = { arrayBuffer: async () => bytes.slice().buffer } as unknown as Blob;
    expect(Array.from(await chat.blobBytes(webBlob))).toEqual([1, 2, 3, 250]);
  });

  it('formats voice note durations', () => {
    expect(chat.formatDuration(0)).toBe('0:00');
    expect(chat.formatDuration(65_400)).toBe('1:05');
  });

  it('allows push links into chats only for real ids', () => {
    expect(safeLink('/chat/3f1c2a9e-1111-4222-8333-944455556666')).toBe('/chat/3f1c2a9e-1111-4222-8333-944455556666');
    expect(safeLink('/chat/../../evil')).toBeNull();
  });
});
