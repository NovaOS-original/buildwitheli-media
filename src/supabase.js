import { createClient } from '@supabase/supabase-js';
import { createAuthFetch } from './auth-fetch.js';
import { createBrowserAuthOptions } from './auth-options.js';

const url = import.meta.env.VITE_SUPABASE_URL || 'https://xtchvetdluriblzyknhp.supabase.co';
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_x09bPZTKwfqbMeYJh7llWQ_5IWavdcK';

export const supabase = createClient(url, publishableKey, {
  global: {
    fetch: createAuthFetch()
  },
  auth: createBrowserAuthOptions()
});
