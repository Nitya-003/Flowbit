import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { loginSchema } from '@flowbit/shared';
import { Lock, Mail } from 'lucide-react';
import { Button, ErrorState, Input, useToast } from '@/components/ui';
import { ApiClientError, authApi } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { AuthLayout } from './AuthLayout';

export function LoginPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const setSession = useAuthStore((s) => s.setSession);

  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const next: { email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === 'email') next.email = issue.message;
        if (issue.path[0] === 'password') next.password = issue.message;
      }
      setFieldErrors(next);
      return;
    }

    setSubmitting(true);
    try {
      const session = await authApi.login(parsed.data);
      setSession(session);
      toast({ title: 'Signed in', description: `Welcome back, ${session.user.name}.`, variant: 'success' });
      navigate('/app', { replace: true });
    } catch (err) {
      setFormError(
        err instanceof ApiClientError ? err.message : 'Unable to sign in right now.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Sign in to Flowbit"
      subtitle="Access your workspaces, projects, and collaborative workflows."
      footer={
        <span>
          New to Flowbit?{' '}
          <Link to="/signup" className="text-primary hover:underline font-medium">
            Create an account
          </Link>
        </span>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError && <ErrorState title="Sign in failed" description={formError} />}

        <Input
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="owner@flowbit.dev"
          leftIcon={<Mail className="h-4 w-4" />}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldErrors.email}
        />

        <div className="space-y-1">
          <Input
            label="Password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            leftIcon={<Lock className="h-4 w-4" />}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            error={fieldErrors.password}
          />
          <div className="flex justify-end">
            <Link
              to="/forgot-password"
              className="text-xs text-muted-foreground hover:text-foreground"
            >
              Forgot password?
            </Link>
          </div>
        </div>

        <Button type="submit" variant="primary" className="w-full" loading={submitting}>
          Sign in
        </Button>

        <div className="relative py-2">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t border-border" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-surface px-2 text-muted-foreground">or</span>
          </div>
        </div>

        <Button
          type="button"
          variant="secondary"
          className="w-full"
          onClick={async () => {
            setFormError(null);
            try {
              const { authorizationUrl } = await authApi.googleAuthorize();
              window.location.assign(authorizationUrl);
            } catch (err) {
              setFormError(
                err instanceof ApiClientError
                  ? err.message
                  : 'Google Sign-In is currently unavailable.',
              );
            }
          }}
        >
          Continue with Google
        </Button>
      </form>
    </AuthLayout>
  );
}
