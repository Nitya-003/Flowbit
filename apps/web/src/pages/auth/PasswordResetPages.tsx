import * as React from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { forgotPasswordSchema, resetPasswordSchema } from '@flowbit/shared';
import { CheckCircle2, Lock, Mail } from 'lucide-react';
import { Button, ErrorState, Input } from '@/components/ui';
import { ApiClientError, authApi } from '@/lib/api';
import { AuthLayout } from './AuthLayout';

export function ForgotPasswordPage() {
  const [email, setEmail] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Enter a valid email.');
      return;
    }
    setLoading(true);
    try {
      await authApi.forgotPassword(parsed.data.email);
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Reset your password"
      subtitle="Enter your email to receive a timed password reset link."
      footer={
        <Link to="/login" className="text-primary hover:underline font-medium">
          Return to sign in
        </Link>
      }
    >
      {sent ? (
        <div className="flex flex-col items-center text-center space-y-3 py-2">
          <CheckCircle2 className="h-9 w-9 text-success" />
          <p className="text-sm text-foreground">
            If an account exists for <span className="font-medium">{email}</span>, a reset
            link has been sent.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && <ErrorState description={error} />}
          <Input
            label="Email"
            type="email"
            leftIcon={<Mail className="h-4 w-4" />}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ava@flowbit.dev"
          />
          <Button type="submit" variant="primary" className="w-full" loading={loading}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const [token, setToken] = React.useState(params.get('token') ?? '');
  const [newPassword, setNewPassword] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);
  const [loading, setLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsed = resetPasswordSchema.safeParse({ token, newPassword });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Invalid input.');
      return;
    }
    setLoading(true);
    try {
      await authApi.resetPassword(parsed.data);
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to reset password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout
      title="Choose a new password"
      subtitle="All existing sessions will be signed out once your password updates."
      footer={
        <Link to="/login" className="text-primary hover:underline font-medium">
          Back to sign in
        </Link>
      }
    >
      {done ? (
        <div className="flex flex-col items-center text-center space-y-3 py-2">
          <CheckCircle2 className="h-9 w-9 text-success" />
          <p className="text-sm text-foreground">Password updated successfully.</p>
          <Button asChild variant="primary">
            <Link to="/login">Sign in</Link>
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {error && <ErrorState description={error} />}
          <Input
            label="Reset Token"
            monospace
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Reset token"
          />
          <Input
            label="New Password"
            type="password"
            leftIcon={<Lock className="h-4 w-4" />}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="At least 8 characters"
          />
          <Button type="submit" variant="primary" className="w-full" loading={loading}>
            Reset password
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
