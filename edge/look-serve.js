// SPDX-License-Identifier: Apache-2.0
// Serves /look.css and /look.json on a public tool site: the look saved in the tools admin (KV namespace tools-look,
// bound as LOOK, keys <site>/look.css and <site>/look.json), or the site's own static file when nothing is saved
// or the store cannot be reached. Same origin as the page, so the page's Content-Security-Policy is unchanged.
// The canonical copy lives in the tools-admin repo (edge/look-serve.js); each site keeps an exact copy at edge/look-serve.js.

export const MAX_AGE = 60;
const TYPES = { 'look.css': 'text/css; charset=utf-8', 'look.json': 'application/json; charset=utf-8' };
const EMPTY = { 'look.css': '/* No look published: the Fournee defaults apply. */\n', 'look.json': '{}\n' };

function reply(name, body, status, source, method) {
  return new Response(method === 'HEAD' ? null : body, {
    status,
    headers: {
      'content-type': TYPES[name],
      // private: the zone's Browser Cache TTL would stretch a public max-age to hours; it leaves private alone
      'cache-control': `private, max-age=${MAX_AGE}`,
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'x-look-source': source,
    },
  });
}

/** site: this site's id in the tools admin (sites.js); name: 'look.css' or 'look.json'. */
export async function serveLook({ request, env }, site, name) {
  const method = request.method.toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return new Response('GET only', { status: 405, headers: { allow: 'GET, HEAD' } });
  try {
    const saved = env && env.LOOK ? await env.LOOK.get(`${site}/${name}`) : null;
    if (typeof saved === 'string' && saved.length) return reply(name, saved, 200, 'saved', method);
  } catch { /* the store is unreachable: fall back to the static file */ }
  try {
    const r = env && env.ASSETS ? await env.ASSETS.fetch(new Request(new URL('/' + name, request.url), { method: 'GET' })) : null;
    // a missing file can come back as the site's index page (Pages serves index.html for unknown paths): not a look
    const type = r ? r.headers.get('content-type') || '' : '';
    if (r && r.ok && (name === 'look.css' ? /text\/css/i.test(type) : /json/i.test(type))) return reply(name, await r.text(), 200, 'static', method);
  } catch { /* no static file either */ }
  return reply(name, EMPTY[name], 200, 'default', method);
}
