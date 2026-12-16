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

export interface MessageResponse {
  message: string;
}
