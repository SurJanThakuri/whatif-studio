import { createBrowserRouter, createMemoryRouter, type RouteObject } from 'react-router-dom';
import { LoginScreen } from '@/features/auth/LoginScreen';
import { RegisterScreen } from '@/features/auth/RegisterScreen';
import { RedirectIfSignedIn, RequireAuth } from '@/features/auth/RequireAuth';
import {
  ForgotPasswordScreen,
  ResetPasswordScreen,
  VerifyEmailScreen,
} from '@/features/auth/RecoveryScreens';
import { OnboardingScreen } from '@/features/settings/OnboardingScreen';
import { SettingsScreen } from '@/features/settings/SettingsScreen';
import { DashboardScreen } from '@/features/decisions/DashboardScreen';
import { NewDecisionScreen } from '@/features/decisions/NewDecisionScreen';
import { WorkspaceScreen } from '@/features/decisions/WorkspaceScreen';
import { AppShell } from '@/layouts/AppShell';
import { PublicLayout } from '@/layouts/PublicLayout';
import { LandingScreen } from '@/screens/LandingScreen';
import { PrivacyScreen } from '@/screens/legal/PrivacyScreen';
import { SupportScreen } from '@/screens/legal/SupportScreen';
import { TermsScreen } from '@/screens/legal/TermsScreen';
import { NotFoundScreen } from '@/screens/NotFoundScreen';

export const routes: RouteObject[] = [
  {
    element: <PublicLayout />,
    children: [
      { index: true, element: <LandingScreen /> },
      {
        element: <RedirectIfSignedIn />,
        children: [
          { path: 'login', element: <LoginScreen /> },
          { path: 'register', element: <RegisterScreen /> },
        ],
      },
      { path: 'forgot-password', element: <ForgotPasswordScreen /> },
      { path: 'reset-password', element: <ResetPasswordScreen /> },
      { path: 'verify-email', element: <VerifyEmailScreen /> },
      { path: 'privacy', element: <PrivacyScreen /> },
      { path: 'terms', element: <TermsScreen /> },
      { path: 'support', element: <SupportScreen /> },
      { path: '*', element: <NotFoundScreen /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      { path: 'onboarding', element: <OnboardingScreen /> },
      { path: 'app/decisions/:id', element: <WorkspaceScreen /> },
      {
        path: 'app',
        element: <AppShell />,
        children: [
          { index: true, element: <DashboardScreen /> },
          { path: 'decisions/new', element: <NewDecisionScreen /> },
          { path: 'settings', element: <SettingsScreen /> },
        ],
      },
    ],
  },
];

export const createAppRouter = () => createBrowserRouter(routes);
export const createTestRouter = (initialEntries: string[]) => createMemoryRouter(routes, { initialEntries });
