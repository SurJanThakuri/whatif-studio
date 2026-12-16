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
import { AppShell } from '@/layouts/AppShell';
import { PublicLayout } from '@/layouts/PublicLayout';
import { HomeScreen } from '@/screens/HomeScreen';
import { LandingScreen } from '@/screens/LandingScreen';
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
      { path: '*', element: <NotFoundScreen /> },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      { path: 'onboarding', element: <OnboardingScreen /> },
      {
        path: 'app',
        element: <AppShell />,
        children: [
          { index: true, element: <HomeScreen /> },
          { path: 'settings', element: <SettingsScreen /> },
        ],
      },
    ],
  },
];

export const createAppRouter = () => createBrowserRouter(routes);
export const createTestRouter = (initialEntries: string[]) => createMemoryRouter(routes, { initialEntries });
