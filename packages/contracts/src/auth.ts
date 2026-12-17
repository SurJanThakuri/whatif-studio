export interface UserDto {
  id: string;
  email: string;
  displayName: string | null;
  locale: string;
  timezone: string;
  /** Display preference only; null until the user chooses one. */
  preferredCurrency: string | null;
  emailVerified: boolean;
  aiAssistanceEnabled: boolean;
  onboardingCompleted: boolean;
  createdAt: string;
}

export interface AuthResponse {
  user: UserDto;
}

/** Returned (202) by sign-up when the server runs in verify mode; identical whether or not the email already had an account. */
export interface RegisterPendingResponse {
  status: 'verification_required';
  message: string;
}

export interface MessageResponse {
  message: string;
}
