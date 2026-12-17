import type { AuthResponse, MessageResponse, RegisterPendingResponse, UserDto } from '@whatif/contracts';
import type {
  ChangePasswordInput,
  DeleteAccountInput,
  ForgotPasswordInput,
  LoginInput,
  RegisterInput,
  ResetPasswordInput,
  UpdateProfileInput,
} from '@whatif/validation';
import { ApiError, apiRequest } from '@/lib/api';

export const authApi = {
  /** Resolves to null when signed out (401) instead of throwing. */
  async me(signal?: AbortSignal): Promise<UserDto | null> {
    try {
      return (await apiRequest<AuthResponse>('GET', '/users/me', undefined, signal)).user;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }
  },
  register: (b: RegisterInput) =>
    apiRequest<AuthResponse | RegisterPendingResponse>('POST', '/auth/register', b),
  login: (b: LoginInput) => apiRequest<AuthResponse>('POST', '/auth/login', b),
  logout: () => apiRequest<void>('POST', '/auth/logout'),
  forgotPassword: (b: ForgotPasswordInput) => apiRequest<MessageResponse>('POST', '/auth/forgot-password', b),
  resetPassword: (b: ResetPasswordInput) => apiRequest<MessageResponse>('POST', '/auth/reset-password', b),
  verifyEmail: (token: string) => apiRequest<MessageResponse>('POST', '/auth/verify-email', { token }),
  resendVerification: () => apiRequest<MessageResponse>('POST', '/auth/resend-verification'),
  updateProfile: (b: UpdateProfileInput) => apiRequest<AuthResponse>('PATCH', '/users/me', b),
  changePassword: (b: ChangePasswordInput) => apiRequest<void>('POST', '/users/me/password', b),
  deleteAccount: (b: DeleteAccountInput) => apiRequest<void>('DELETE', '/users/me', b),
};
