import AsyncStorage from '@react-native-async-storage/async-storage';

import { inviteCodeFromUrl, rememberInvite, takeInvite } from '@/features/household/pending-invite';

const CODE = 'ABCD2345EFGH';

describe('an invitation opened before signing in', () => {
  beforeEach(() => AsyncStorage.clear());

  it('is recognised in web and app links, and nothing else is', () => {
    expect(inviteCodeFromUrl(`https://onehome-family.vercel.app/join?code=${CODE}`)).toBe(CODE);
    expect(inviteCodeFromUrl(`onehome://join?code=${CODE}`)).toBe(CODE);
    expect(inviteCodeFromUrl('https://onehome-family.vercel.app/join?code=abcd-2345-efgh')).toBe(CODE);
    expect(inviteCodeFromUrl(`https://onehome-family.vercel.app/?code=${CODE}`)).toBeNull(); // a sign-in code
    expect(inviteCodeFromUrl('https://onehome-family.vercel.app/join?code=short')).toBeNull();
    expect(inviteCodeFromUrl('https://onehome-family.vercel.app/join')).toBeNull();
  });

  it('is handed over once', async () => {
    await rememberInvite(CODE);
    expect(await takeInvite()).toBe(CODE);
    expect(await takeInvite()).toBeNull();
  });

  it('is forgotten once the invitation would have run out', async () => {
    await rememberInvite(CODE, 0);
    expect(await takeInvite(8 * 24 * 60 * 60 * 1000)).toBeNull();
    expect(await takeInvite(0)).toBeNull();
  });
});
