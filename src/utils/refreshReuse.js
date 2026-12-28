const GRACE_MS = 60 * 1000;

/**
 * Refresh tokens are single-use. If a page is reloaded while it is refreshing, the server has
 * already replaced the token but the browser never saved the new one, so it sends the old one
 * again. That must not sign the user out.
 *
 * An already replaced token is accepted again when its session is still open and either
 * - it was replaced only moments ago, or
 * - the token that replaced it was never used, so the browser cannot have received it. That
 *   unused token is revoked, so only one of the two can carry on.
 *
 * Any other reuse still means a copied token. `tokens` is the refresh token model to look in.
 */
export async function canReuseRefreshToken(tokens, record, now = new Date(), newHash = null) {
  if (!record?.replacedByTokenHash) return false; // ended by sign-out or a password change

  if (now - record.revokedAt <= GRACE_MS) {
    const open = await tokens.findFirst({ where: { familyId: record.familyId, revokedAt: null } });
    return Boolean(open);
  }

  const { count } = await tokens.updateMany({
    where: { tokenHash: record.replacedByTokenHash, revokedAt: null },
    data: {
      revokedAt: now,
      ...(newHash ? { replacedByTokenHash: newHash } : {}),
    },
  });
  return count === 1;
}
