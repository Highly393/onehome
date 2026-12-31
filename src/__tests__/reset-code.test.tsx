import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import ForgotPassword from '@/app/(auth)/forgot-password';
import { ThemeProvider } from '@/theme/theme-provider';

const mockReset = jest.fn().mockResolvedValue({ error: null });
const mockVerify = jest.fn().mockResolvedValue({ error: null });

jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { resetPasswordForEmail: (...a: unknown[]) => mockReset(...a), verifyOtp: (...a: unknown[]) => mockVerify(...a) } },
}));
jest.mock('expo-linking', () => ({ createURL: (path: string) => 'onehome://' + path }));
jest.mock('@/features/notifications/push', () => ({}));
jest.mock('@/features/security/api', () => ({}));
jest.mock('@/features/intro/wave-header', () => ({
  WaveScaffold: ({ children }: { children: React.ReactNode }) => children,
}));

const sendEmail = async () => {
  await render(
    <ThemeProvider>
      <ForgotPassword />
    </ThemeProvider>,
  );
  await fireEvent.changeText(screen.getByLabelText('Email'), 'a@example.com');
  await fireEvent.press(screen.getByRole('button', { name: 'Send reset email' }));
  await waitFor(() => screen.getByLabelText('Code from the email'));
};

describe('resetting a password in the phone app', () => {
  beforeEach(() => mockVerify.mockClear());

  it('signs in with the typed code, spaces and all', async () => {
    await sendEmail();
    await fireEvent.changeText(screen.getByLabelText('Code from the email'), '123 456');
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(mockVerify).toHaveBeenCalledWith({ email: 'a@example.com', token: '123456', type: 'recovery' });
  });

  it('explains a wrong code', async () => {
    mockVerify.mockResolvedValueOnce({ error: Object.assign(new Error('expired'), { code: 'otp_expired' }) });
    await sendEmail();
    await fireEvent.changeText(screen.getByLabelText('Code from the email'), '000000');
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => screen.getByText(/wrong or has expired/));
  });
});
