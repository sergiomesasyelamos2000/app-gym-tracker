/**
 * Authentication Service
 *
 * Handles all authentication-related API calls including login,
 * register, Google OAuth, logout, and token refresh.
 */

import {
  AuthResponseDto,
  ForgotPasswordRequestDto,
  ForgotPasswordResponseDto,
  GoogleAuthRequestDto,
  GoogleLoginRequestDto,
  LoginRequestDto,
  LogoutResponseDto,
  RefreshTokenRequestDto,
  RegisterRequestDto,
  RegisterResponseDto,
  ResendEmailVerificationRequestDto,
  ResendEmailVerificationResponseDto,
  ResetPasswordRequestDto,
  ResetPasswordResponseDto,
  UpdateUserProfileDto,
  UserResponseDto,
  VerifyEmailRequestDto,
} from "@sergiomesasyelamos2000/shared";
import { apiFetch } from "../../../api/client";

export interface AppleLoginRequestDto {
  identityToken: string;
  authorizationCode?: string;
  user?: string;
  email?: string;
  fullName?: {
    givenName?: string | null;
    familyName?: string | null;
  };
}

/**
 * Login with email and password
 */
export async function login(
  credentials: LoginRequestDto
): Promise<AuthResponseDto> {
  return await apiFetch<AuthResponseDto>("auth/login", {
    method: "POST",
    body: JSON.stringify(credentials),
  });
}

/**
 * Register new user with email and password (JWT after email verification).
 */
export async function register(
  userData: RegisterRequestDto
): Promise<RegisterResponseDto> {
  return await apiFetch<RegisterResponseDto>("auth/register", {
    method: "POST",
    body: JSON.stringify(userData),
  });
}

/**
 * Confirm email OTP and receive auth tokens.
 */
export async function verifyEmail(
  payload: VerifyEmailRequestDto
): Promise<AuthResponseDto> {
  return await apiFetch<AuthResponseDto>("auth/verify-email", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Resend email verification OTP (anti-enumeration generic message).
 */
export async function resendEmailVerification(
  payload: ResendEmailVerificationRequestDto
): Promise<ResendEmailVerificationResponseDto> {
  return await apiFetch<ResendEmailVerificationResponseDto>(
    "auth/resend-email-verification",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

/**
 * Authenticate with Google OAuth
 */
export async function googleAuth(
  googleData: GoogleAuthRequestDto
): Promise<AuthResponseDto> {
  return await apiFetch<AuthResponseDto>("auth/google/callback", {
    method: "POST",
    body: JSON.stringify(googleData),
  });
}

/**
 * Authenticate with Google ID token (recommended for mobile)
 */
export async function googleLogin(
  idToken: string
): Promise<AuthResponseDto> {
  const payload: GoogleLoginRequestDto = { idToken };
  return await apiFetch<AuthResponseDto>("auth/google/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Authenticate with Apple identity token (native iOS Sign in with Apple)
 */
export async function appleLogin(
  payload: AppleLoginRequestDto
): Promise<AuthResponseDto> {
  return await apiFetch<AuthResponseDto>("auth/apple/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Logout (invalidate tokens on server)
 */
export async function logout(): Promise<LogoutResponseDto> {
  try {
    return await apiFetch<LogoutResponseDto>("auth/logout", {
      method: "POST",
    });
  } catch (error) {
    // Even if server logout fails, we clear local state
    console.warn("Logout request failed, clearing local state anyway:", error);
    return { message: "Sesión cerrada localmente" };
  }
}

/**
 * Refresh access token using refresh token
 */
export async function refreshAccessToken(
  refreshToken: string
): Promise<AuthResponseDto> {
  const payload: RefreshTokenRequestDto = { refreshToken };
  return await apiFetch<AuthResponseDto>("auth/refresh", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Request password reset token
 */
export async function forgotPassword(
  payload: ForgotPasswordRequestDto
): Promise<ForgotPasswordResponseDto> {
  return await apiFetch<ForgotPasswordResponseDto>("auth/forgot-password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Verify password-reset OTP before allowing a new password.
 * (Contract also in shared 1.5.4+.)
 */
export async function verifyPasswordReset(payload: {
  email: string;
  code: string;
}): Promise<{ message: string }> {
  return await apiFetch<{ message: string }>("auth/verify-password-reset", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Reset password with token
 */
export async function resetPassword(
  payload: ResetPasswordRequestDto
): Promise<ResetPasswordResponseDto> {
  return await apiFetch<ResetPasswordResponseDto>("auth/reset-password", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

/**
 * Get current user profile
 */
export async function getCurrentUser(): Promise<UserResponseDto> {
  return await apiFetch<UserResponseDto>("auth/me", {
    method: "GET",
  });
}

/**
 * Update user profile
 */
export async function updateUserProfile(
  userId: string,
  updates: Partial<UpdateUserProfileDto>
): Promise<UserResponseDto> {
  return await apiFetch<UserResponseDto>(`auth/users/${userId}`, {
    method: "PUT",
    body: JSON.stringify(updates),
  });
}

/**
 * Permanently delete the authenticated user's account
 */
export async function deleteAccount(userId: string): Promise<void> {
  await apiFetch<void>(`auth/users/${userId}`, {
    method: "DELETE",
  });
}

/**
 * Verify token validity
 */
export async function verifyToken(): Promise<{
  valid: boolean;
  user?: UserResponseDto;
}> {
  try {
    const user = await getCurrentUser();
    return { valid: true, user };
  } catch (error) {
    return { valid: false };
  }
}
