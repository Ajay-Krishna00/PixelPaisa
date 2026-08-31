/**
 * Helpers for transaction and recurring rule notes, including internal metadata tags.
 */

const SAVINGS_TAG_REGEX = /\s*\[savings:[^\]]+\]/g;

/**
 * Returns a user-facing note without internal metadata tags like `[savings:uuid]`.
 */
export function cleanNote(note?: string | null): string {
  if (!note) return "";
  return note.replace(SAVINGS_TAG_REGEX, "").trim();
}

/**
 * Generates the metadata tag to attach to a recurring rule note.
 */
export function savingsRuleTag(accountId: string): string {
  return `[savings:${accountId}]`;
}

/**
 * Checks if a rule note is linked to a specific savings account.
 */
export function isLinkedToSavings(note?: string | null, accountId?: string): boolean {
  if (!note || !accountId) return false;
  return note.includes(`[savings:${accountId}]`);
}
