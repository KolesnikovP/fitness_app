import { emailSchema } from '@fitness/contracts';
import { useState } from 'react';
import { Text } from 'react-native';

import { errorMessage } from '@/shared/api';
import { Button, makeStyles, TextField } from '@/shared/ui';

type AuthFormProps = {
  submitLabel: string;
  onSubmit: (email: string, password: string) => Promise<void>;
  /** "new-password" lets password managers suggest a strong password on sign-up. */
  passwordAutoComplete: 'password' | 'new-password';
  /** Refuses an email the API's sign-up would refuse, before sending it. */
  checksEmail?: boolean;
};

/** Email + password form shared by sign-up and log-in. */
export function AuthForm({ submitLabel, onSubmit, passwordAutoComplete, checksEmail = false }: AuthFormProps) {
  const styles = useStyles();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    const trimmed = email.trim();
    if (checksEmail && !emailSchema.safeParse(trimmed).success) {
      setError('Enter a valid email address.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(trimmed, password);
    } catch (e) {
      setError(errorMessage(e));
      setSubmitting(false);
    }
    // On success the login state changes and this screen unmounts, so
    // `submitting` is intentionally left on.
  }

  return (
    <>
      <TextField
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
        returnKeyType="next"
      />
      <TextField
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete={passwordAutoComplete}
        textContentType={passwordAutoComplete === 'new-password' ? 'newPassword' : 'password'}
        returnKeyType="go"
        onSubmitEditing={handleSubmit}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Button label={submitLabel} onPress={handleSubmit} loading={submitting} />
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  error: { color: colors.danger, fontSize: 15 },
}));
