import assert from 'node:assert/strict';
import test, { afterEach, beforeEach } from 'node:test';
import { NextRequest } from 'next/server';
import { GET } from './route';

const originalFetch = globalThis.fetch;
const { NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key } = process.env;
const session = { access_token: 'a.b.c', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user: { id: 'me' } };
let answer: () => Response;

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://project.supabase.test';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'key';
  answer = () => Response.json(session);
  globalThis.fetch = async () => answer();
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  for (const [name, value] of Object.entries({ NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key })) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
});

/** Opens the link of an email, in the browser that asked for it or in another one. */
async function open(query: string, { sameBrowser = true } = {}) {
  const cookie = `sb-project-auth-token-code-verifier=${encodeURIComponent(JSON.stringify('verifier'))}`;
  const response = await GET(new NextRequest(`https://site.test/auth/callback${query}`, { headers: sameBrowser ? { cookie } : {} }));

  return { to: response.headers.get('location'), signsIn: response.cookies.getAll().some(({ name, value }) => /auth-token(\.\d+)?$/.test(name) && value !== '') };
}

test('the link of an email signs in the browser that asked for it', async () => {
  assert.deepEqual(await open('?code=1'), { to: 'https://site.test/?auth=verified', signsIn: true });
  assert.deepEqual(await open('?code=1&mode=recovery'), { to: 'https://site.test/?auth=recovery', signsIn: true });
});

test('in another browser the address is confirmed, and one has to sign in', async () => {
  assert.deepEqual(await open('?code=1', { sameBrowser: false }), { to: 'https://site.test/?auth=confirmed', signsIn: false });
  assert.deepEqual(await open('?code=1&mode=recovery', { sameBrowser: false }), { to: 'https://site.test/?auth=retry', signsIn: false });
});

test('a link that is of no use says so', async () => {
  assert.equal((await open('?error=access_denied&error_code=otp_expired')).to, 'https://site.test/?auth=expired');
  assert.equal((await open('?mode=recovery&error=access_denied')).to, 'https://site.test/?auth=retry');
  answer = () => Response.json({ error_code: 'flow_state_not_found', msg: 'gone' }, { status: 404 });
  assert.deepEqual(await open('?code=1'), { to: 'https://site.test/?auth=confirmed', signsIn: false });
});

test('it never leads to another site', async () => {
  for (const next of ['//evil.test', '/%5Cevil.test', 'https://evil.test', '/%09/evil.test']) {
    for (const query of [`?next=${next}`, `?code=1&next=${next}`]) assert.equal(new URL((await open(query)).to!).origin, 'https://site.test', query);
  }
});
