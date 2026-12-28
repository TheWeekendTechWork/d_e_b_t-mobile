/** Muted solid card backgrounds for the Dashboard Accounts carousel. */
export const ACCOUNT_CARD_COLORS = [
  '#DCE8D8',
  '#DCE6F2',
  '#E8DDEB',
  '#F2E2CC',
  '#DDE8E7',
  '#E8E0D4',
  '#E2E4D5',
  '#E5DCE2',
] as const;

/** Stable identity: account id, falling back to name if id is missing. */
export function accountCardColor(accountId: string, accountName = ''): string {
  const identity = accountId || accountName;
  let hash = 0;
  for (let i = 0; i < identity.length; i += 1) {
    // eslint-disable-next-line no-bitwise
    hash = (hash * 31 + identity.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % ACCOUNT_CARD_COLORS.length;
  return ACCOUNT_CARD_COLORS[index];
}
