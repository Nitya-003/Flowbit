import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { signUpSchema } from '@flowbit/shared';
import { Lock, Mail, User } from 'lucide-react';
import { Button, ErrorState, Input, useToast } from '@/components/ui';
import { ApiClientError, authApi } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { AuthLayout } from './AuthLayout';

export function SignUpPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const setSession = useAuthStore((s) => s.setSession);

  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [fieldErrors, setFieldErrors] = React.useState<{
    name?: string;
    email?: string;
    password?: string;
  }>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const parsed = signUpSchema.safeParse({ name, email, password });
    if (!parsed.success) {
      const next: { name?: string; email?: string; password?: string } = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (key === 'name' || key === 'email' || key === 'password') {
          next[key] = issue.message;
        }
      }
      setFieldErrors(next);
      return;
    }

    setSubmitting(true);
    try {
      const session = await authApi.signup(parsed.data);
      setSession(session);
      toast({
        title: 'Account created',
        description: 'Check your email for a verification link.',
        variant: 'success',
      });
      navigate('/onboarding', { replace: true });
    } catch (err) {
      setFormError(
        err instanceof ApiClientError ? err.message : 'Unable to create account.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthLayout
      title="Create your Flowbit account"
      subtitle="Start with a workspace and invite your engineering team."
      footer={
        <span>
          Already have an account?{' '}
          <Link to="/login" className="text-primary hover:underline font-medium">
            Sign in
          </Link>
        </span>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {formError && <ErrorState title="Sign up failed" description={formError} />}

        <Input
          label="Full Name"
          placeholder="Ava Patel"
          leftIcon={<User className="h-4 w-4" />}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={fieldErrors.name}
        />

        <Input
          label="Work Email"
          type="email"
          placeholder="ava@flowbit.dev"
          leftIcon={<Mail className="h-4 w-4" />}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldErrors.email}
        />

        <Input
          label="Password"
          type="password"
          placeholder="At least 8 characters"
          leftIcon={<Lock className="h-4 w-4" />}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
        />

        <Button type="submit" variant="primary" className="w-full" loading={submitting}>
          Create account
        </Button>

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
