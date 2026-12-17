/** Rules and wording for Settings → Account & Security, kept free of React
 * so the audit suite can hold them to account. */

export const MIN_PASSWORD = 8;

/** Plain words for the Firebase errors these two forms can meet. */
export function accountErrorMessage(code: string): string {
  switch (code) {
    case "auth/wrong-password":
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
      return "Current password is wrong.";
    case "auth/weak-password":
    case "auth/password-does-not-meet-requirements":
      return `New password is too weak — use at least ${MIN_PASSWORD} characters.`;
    case "auth/invalid-email":
    case "auth/invalid-new-email":
      return "That email address is not valid.";
    case "auth/email-already-in-use":
      return "Another login already uses that email.";
    case "auth/too-many-requests":
      return "Too many tries. Wait a few minutes and try again.";
    case "auth/network-request-failed":
      return "No internet connection. Check your network and try again.";
    case "auth/requires-recent-login":
      return "For safety, log out and sign in again, then try once more.";
    case "auth/operation-not-allowed":
      return "Email change is turned off for this business's login service.";
    default:
      return "Could not save. Please try again.";
  }
}

/** What is wrong with a new password, or "" when it can be used. */
export function passwordProblem(current: string, next: string, confirm: string): string {
  if (!current) return "Enter your current password.";
  if (next.length < MIN_PASSWORD)
    return `New password must be at least ${MIN_PASSWORD} characters.`;
  if (next === current) return "New password must be different from the current one.";
  if (next !== confirm) return "The two new passwords do not match.";
  return "";
}
