import { createClient } from '@supabase/supabase-js';
import { createAuthFetch } from './auth-fetch.js';

const url = import.meta.env.VITE_SUPABASE_URL || 'https://xtchvetdluriblzyknhp.supabase.co';
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_x09bPZTKwfqbMeYJh7llWQ_5IWavdcK';

export const supabase = createClient(url, publishableKey, {
  global: {
    fetch: createAuthFetch()
  },
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    // GitHub Pages sites share one origin and localStorage across paths.
    // Isolate BUILDWITHELI MEDIA from other Nova OS apps using this Supabase project.
    storageKey: 'bwm-media-auth-v1'
    // Keep Supabase JS's default lockless auth coordination.
    // Since supabase-js 2.107+, it deduplicates in-tab refreshes and lets
    // Supabase Auth resolve cross-tab refresh races. Supplying a custom
    // lock opts back into the deprecated legacy auth-operation lock path.
  }
});
