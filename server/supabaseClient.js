// Ensure WebSocket support in Node 20
if (typeof WebSocket === 'undefined') {
  global.WebSocket = require('ws');
}

const { createClient } = require('@supabase/supabase-js');
require('dotenv').config();

const supabaseUrl = process.env.SUPABASE_URL || 'https://oqfdemsmuycvjkehtpki.supabase.co';
const supabasePublishableKey = process.env.SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_pAl4C8KlxoqcrF7vqpq2jA_mZjyLj3Q';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Standard client for public / unauthenticated operations
const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: { persistSession: false }
});

// Admin client: Uses service key if present, otherwise falls back to standard client with security definer RPCs
const supabaseAdmin = supabaseServiceKey
  ? createClient(supabaseUrl, supabaseServiceKey, { auth: { persistSession: false } })
  : supabase;

// Helper to create client authenticated with the user's JWT token (bypasses RLS for that user)
function getAuthenticatedClient(token) {
  if (!token) return supabaseAdmin;
  return createClient(supabaseUrl, supabasePublishableKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false }
  });
}

module.exports = {
  supabase,
  supabaseAdmin,
  supabaseUrl,
  supabasePublishableKey,
  getAuthenticatedClient
};
