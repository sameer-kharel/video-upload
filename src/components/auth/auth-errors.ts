type AuthClientError = { code?: string; message?: string; status?: number };

/** Turns Better Auth errors into plain, friendly sentences. */
export function describeAuthError(error: AuthClientError): string {
  if (error.status === 429) return "Too many attempts. Wait a minute, then try again.";
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
    case "INVALID_USERNAME_OR_PASSWORD":
      return "Those details don't match an account. Check them and try again.";
    case "USERNAME_IS_ALREADY_TAKEN":
      return "That username is taken. Try another one.";
    case "USERNAME_TOO_SHORT":
    case "USERNAME_TOO_LONG":
    case "INVALID_USERNAME":
      return "Use 3–30 letters, numbers, dots or underscores for your username.";
    case "USERNAME_REQUIRED":
      return "Choose a username.";
    case "USER_ALREADY_EXISTS":
    case "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL":
      return "That email is already registered. Log in instead?";
    case "PASSWORD_TOO_SHORT":
      return "Use at least 8 characters for your password.";
    case "PASSWORD_TOO_LONG":
      return "That password is too long. Use 128 characters or fewer.";
    case "INVALID_EMAIL":
      return "Enter a valid email address.";
    default:
      return error.message || "Something went wrong. Please try again.";
  }
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Same rule as the server: 3–30 letters, numbers, "_" or ".". */
export const USERNAME_PATTERN = /^[a-zA-Z0-9_.]{3,30}$/;
