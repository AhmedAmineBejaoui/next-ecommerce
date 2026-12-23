function normalizedEmail(value) {
  if (typeof value !== 'string') return '';
  const email = value.trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+$/.test(email) ? email : '';
}

export function isAdminEmail(email, configured = process.env.ADMIN_EMAILS) {
  const candidate = normalizedEmail(email);
  if (!candidate || typeof configured !== 'string') return false;
  return configured.split(',').map(normalizedEmail).filter(Boolean).includes(candidate);
}

export function canGoogleSignIn({ user, account, profile }, configured = process.env.ADMIN_EMAILS) {
  return account?.provider === 'google' && profile?.email_verified === true &&
    normalizedEmail(profile.email) === normalizedEmail(user?.email) &&
    isAdminEmail(user?.email, configured);
}

// The session source is injected for isolated regression tests.
export function createAdminGuard(getSession, isAllowed = isAdminEmail) {
  return async (req, res) => {
    let session;
    try {
      session = await getSession(req, res);
    } catch {
      res.status(503).json({ message: 'Authentication unavailable' });
      return false;
    }
    if (!session?.user?.email) {
      res.status(401).json({ message: 'Authentication required' });
      return false;
    }
    if (!isAllowed(session.user.email)) {
      res.status(403).json({ message: 'Access denied' });
      return false;
    }
    return true;
  };
}
