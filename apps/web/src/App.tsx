import { Navigate, Route, Routes } from 'react-router-dom';
import { AcceptInvitePage } from '@/pages/AcceptInvitePage';
import { AppEntryPage } from '@/pages/AppEntryPage';
import { DesignPage } from '@/pages/DesignPage';
import { MembersPage } from '@/pages/MembersPage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { ProjectOverviewPage } from '@/pages/ProjectOverviewPage';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { GoogleCallbackPage } from '@/pages/auth/GoogleCallbackPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import {
  ForgotPasswordPage,
  ResetPasswordPage,
} from '@/pages/auth/PasswordResetPages';
import { SignUpPage } from '@/pages/auth/SignUpPage';
import { VerifyEmailPage } from '@/pages/auth/VerifyEmailPage';

export function App() {
  return (
    <Routes>
      <Route path="/design" element={<DesignPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignUpPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/auth/google/callback" element={<GoogleCallbackPage />} />
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route path="/accept-invite" element={<AcceptInvitePage />} />
      <Route path="/app" element={<AppEntryPage />} />
      <Route path="/w/:slug/projects" element={<ProjectsPage />} />
      <Route path="/w/:slug/projects/:projectId" element={<ProjectOverviewPage />} />
      <Route path="/w/:slug/members" element={<MembersPage />} />
      <Route path="*" element={<Navigate to="/design" replace />} />
    </Routes>
  );
}
