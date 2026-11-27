const { supabase } = require('../supabaseClient');

/**
 * Middleware to authenticate requests using Supabase Auth JWT
 */
const requireAuth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Authorization token required' });
    }

    const token = authHeader.split(' ')[1];
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error || !user) {
      return res.status(401).json({ error: 'Invalid or expired session token' });
    }

    // Fetch profile to verify role and full name
    const { data: profile } = await supabase
      .from('profiles')
      .select('id, full_name, username, email, is_admin')
      .eq('id', user.id)
      .single();

    req.user = {
      ...user,
      profile: profile || { is_admin: false }
    };
    req.token = token;

    next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    res.status(500).json({ error: 'Internal authentication error' });
  }
};

/**
 * Middleware to enforce administrator privileges
 */
const requireAdmin = async (req, res, next) => {
  await requireAuth(req, res, async () => {
    if (!req.user?.profile?.is_admin) {
      return res.status(403).json({ error: 'Access denied: Administrator privileges required' });
    }
    next();
  });
};

module.exports = {
  requireAuth,
  requireAdmin
};
