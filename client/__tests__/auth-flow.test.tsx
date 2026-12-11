import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { http, HttpResponse } from 'msw';

import { fakeApi, server } from './support/fake-api';
import { secureStore } from './support/secure-store';

const TOKEN_KEY = 'auth-token';
const PASSWORD = 'correct-horse-battery';

/** Renders the real app (every route in src/app), as on a cold launch. */
function launchApp() {
  return renderRouter('./src/app', { initialUrl: '/' });
}

async function fillCredentials(email: string, password: string) {
  await fireEvent.changeText(await screen.findByLabelText('Email'), email);
  await fireEvent.changeText(screen.getByLabelText('Password'), password);
}

describe('auth flow', () => {
  it('signs up, picks a unit, and lands on the tab shell', async () => {
    await launchApp();

    await fireEvent.press(await screen.findByRole('button', { name: 'Create an account' }));
    expect(await screen.findByRole('header', { name: 'Create account' })).toBeVisible();

    await fillCredentials('new@example.com', PASSWORD);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign up' }));

    expect(await screen.findByRole('header', { name: 'Pick your units' })).toBeVisible();
    await fireEvent.press(screen.getByRole('button', { name: 'Kilograms' }));

    expect(await screen.findByRole('header', { name: 'Workout' })).toBeVisible();
    expect(fakeApi.findAccount('new@example.com')?.unitPreference).toBe('kg');
    expect(secureStore.get(TOKEN_KEY)).toBeTruthy();
    // Authenticated requests carry the stored token.
    expect(fakeApi.authHeaders).toContain(`Bearer ${secureStore.get(TOKEN_KEY)}`);
  });

  it('logs in an onboarded user straight to the tab shell', async () => {
    fakeApi.addAccount('lifter@example.com', PASSWORD, 'lb');
    await launchApp();

    await fillCredentials('lifter@example.com', PASSWORD);
    await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('header', { name: 'Workout' })).toBeVisible();
    expect(screen.queryByRole('header', { name: 'Pick your units' })).toBeNull();
  });

  it('sends a user who never picked a unit to onboarding after logging in', async () => {
    fakeApi.addAccount('halfway@example.com', PASSWORD, null);
    await launchApp();

    await fillCredentials('halfway@example.com', PASSWORD);
    await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('header', { name: 'Pick your units' })).toBeVisible();
  });

  it('shows the API error for a wrong password and stays on log in', async () => {
    fakeApi.addAccount('lifter@example.com', PASSWORD, 'kg');
    await launchApp();

    await fillCredentials('lifter@example.com', 'wrong-password');
    await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
    expect(screen.getByRole('header', { name: 'Log in' })).toBeVisible();
    expect(secureStore.has(TOKEN_KEY)).toBe(false);
  });

  it('shows the API error when the email is already taken', async () => {
    fakeApi.addAccount('taken@example.com', PASSWORD, 'kg');
    await launchApp();

    await fireEvent.press(await screen.findByRole('button', { name: 'Create an account' }));
    await fillCredentials('taken@example.com', PASSWORD);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign up' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('An account with this email already exists.');
  });

  it('refuses an email with no top-level domain on sign-up and stays on the form', async () => {
    await launchApp();

    await fireEvent.press(await screen.findByRole('button', { name: 'Create an account' }));
    await fillCredentials('new@example', PASSWORD);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign up' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a valid email address.');
    expect(screen.getByRole('header', { name: 'Create account' })).toBeVisible();
    expect(fakeApi.findAccount('new@example')).toBeUndefined();
  });

  it('shows the message of a body the API refuses as validation_failed', async () => {
    server.use(
      http.post(
        '*/auth/login',
        () =>
          HttpResponse.json(
            { error: { code: 'validation_failed', message: 'email: Invalid input: expected string, received number' } },
            { status: 400 },
          ),
        { once: true },
      ),
    );
    await launchApp();

    await fillCredentials('lifter@example.com', PASSWORD);
    await fireEvent.press(screen.getByRole('button', { name: 'Log in' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'email: Invalid input: expected string, received number',
    );
    expect(screen.getByRole('header', { name: 'Log in' })).toBeVisible();
  });
});

describe('stored login', () => {
  it('restores a stored login on launch without asking to log in', async () => {
    const account = fakeApi.addAccount('lifter@example.com', PASSWORD, 'kg');
    secureStore.set(TOKEN_KEY, fakeApi.issueToken(account.id));

    await launchApp();

    expect(await screen.findByRole('header', { name: 'Workout' })).toBeVisible();
    expect(screen.queryByRole('header', { name: 'Log in' })).toBeNull();
  });

  it('drops a token the API rejects and shows log in', async () => {
    secureStore.set(TOKEN_KEY, 'expired-token');

    await launchApp();

    expect(await screen.findByRole('header', { name: 'Log in' })).toBeVisible();
    expect(secureStore.has(TOKEN_KEY)).toBe(false);
  });

  it("logs out from Profile's settings, clearing the token", async () => {
    const account = fakeApi.addAccount('lifter@example.com', PASSWORD, 'kg');
    secureStore.set(TOKEN_KEY, fakeApi.issueToken(account.id));
    await launchApp();
    await screen.findByRole('header', { name: 'Workout' });

    // The native tab bar isn't rendered in Jest, so switch tabs the way a
    // tab press does: by navigating.
    await act(async () => router.navigate('/profile'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Settings' }));
    expect(await screen.findByText('lifter@example.com')).toBeVisible();
    await fireEvent.press(screen.getByRole('button', { name: 'Log out' }));

    expect(await screen.findByRole('header', { name: 'Log in' })).toBeVisible();
    expect(secureStore.has(TOKEN_KEY)).toBe(false);
  });
});
