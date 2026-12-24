import { createServerClient } from '@supabase/ssr';
import { NextRequest, NextResponse } from 'next/server';

/**
 * Where the links of our emails lead. Supabase has already checked the link by then, and its code signs in the browser that
 * asked for the email. The answer always goes to our own page, which tells what happened (see AuthControls):
 *  - verified: the address is confirmed and the browser is signed in.
 *  - confirmed: the address is confirmed, but the link was opened in another browser, which has to sign in.
 *  - recovery: signed in, to choose a new password.
 *  - expired, retry: the link of a confirmation or of a new password is of no use any more.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get('code');
  const isRecovery = searchParams.get('mode') === 'recovery';
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  const goBack = (auth: string) => NextResponse.redirect(new URL(`/?auth=${auth}`, request.url));

  if (!code || !supabaseUrl || !supabasePublishableKey) {
    return goBack(isRecovery ? 'retry' : 'expired');
  }

  const signedIn = goBack(isRecovery ? 'recovery' : 'verified');
  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value, options }) => {
          signedIn.cookies.set(name, value, options);
        });

        Object.entries(headers).forEach(([key, value]) => {
          signedIn.headers.set(key, value);
        });
      },
    },
  });

  const { error } = await supabase.auth.exchangeCodeForSession(code);

  return error ? goBack(isRecovery ? 'retry' : 'confirmed') : signedIn;
}
