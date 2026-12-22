import { supabase } from '../lib/supabase.ts';

const MAX_REPORTS_PER_SESSION = 10;
let installed = false;
let reports = 0;

const cut = (value: string | undefined, max: number) => (value ? value.slice(0, max) : null);

function report(message: string, stack?: string) {
  const client = supabase;
  if (!client || reports >= MAX_REPORTS_PER_SESSION) return;
  reports++;
  void (async () => {
    try {
      const { data } = await client.auth.getSession();
      if (!data.session) return;
      // Path only: the hash holds board IDs and share tokens, the query may hold anything.
      await client.from('client_errors').insert({
        message: cut(message, 2000) || 'Unknown error',
        stack: cut(stack, 2000),
        path: cut(window.location.pathname, 300),
        user_agent: cut(navigator.userAgent, 300),
      });
    } catch {
      // Reporting must never cause another error.
    }
  })();
}

/** Sends uncaught errors to `public.client_errors` (signed-in users only, at most 10 per page load). */
export function installErrorReporting(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', event => {
    const error = event.error as unknown;
    report(event.message || String(error), error instanceof Error ? error.stack : undefined);
  });
  window.addEventListener('unhandledrejection', event => {
    const reason = event.reason as unknown;
    report(reason instanceof Error ? reason.message : String(reason), reason instanceof Error ? reason.stack : undefined);
  });
}
