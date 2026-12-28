/**
 * The small web pages behind the links in emails: email settings and unsubscribe.
 * Unsubscribing from a link asks for one tap first (link checkers open links on their
 * own, and must not unsubscribe anyone); the one-click POST from Gmail's own
 * "Unsubscribe" button (List-Unsubscribe-Post) works straight away.
 */

const { esc } = require('./templates');

const NAMES = {
  weekly: { title: 'Weekly report', sub: 'Your week in numbers, Monday mornings' },
  nudges: { title: 'We miss you', sub: 'A note from Milo after 5 quiet days, at most once a month' },
};

function page(title, inner) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)} · MacroTracker</title>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;800&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}body{margin:0;background:#F1F5F3;font-family:'Plus Jakarta Sans',system-ui,sans-serif;color:#0B2A20}
.hero{background:linear-gradient(180deg,#065F46,#047857);color:#fff;padding:22px 24px 56px}.brand{font-size:16px;letter-spacing:-.3px}.brand b{font-weight:800}
.wrap{max-width:520px;margin:0 auto}.hero h1{margin:22px 0 4px;font-size:26px;font-weight:800;letter-spacing:-.5px}.hero p{margin:0;color:#A7F3D0;font-weight:600}
.card{background:#fff;border-radius:22px;margin:-34px 16px 0;padding:22px;box-shadow:0 6px 20px rgba(6,95,70,.1)}
.row{display:flex;align-items:center;gap:14px;padding:14px 0;border-bottom:1px solid #EEF1EF}.row:last-of-type{border-bottom:0}
.row div{flex:1}.row b{display:block;font-size:15px}.row span{font-size:13px;color:#7A8F87}
input[type=checkbox]{width:22px;height:22px;accent-color:#065F46}
button{width:100%;border:0;border-radius:14px;background:#065F46;color:#fff;font:inherit;font-size:16px;font-weight:800;padding:15px;margin-top:16px;cursor:pointer}
.ok{background:#F0FBF5;color:#065F46;border-radius:14px;padding:12px 14px;font-weight:700;margin-bottom:8px}
p.t{line-height:1.6;color:#33524A}a{color:#065F46;font-weight:700}.small{font-size:13px;color:#7A8F87;text-align:center;margin-top:14px}
</style></head><body><div class="hero"><div class="wrap"><div class="brand"><b>macro</b>tracker</div>${inner.hero}</div></div>
<div class="wrap"><div class="card">${inner.body}</div><p class="small">Sign-in codes and the welcome email are always sent.</p></div></body></html>`;
}

function preferencesPage({ email, prefs, token, saved }) {
  const row = (k) => `<label class="row"><div><b>${NAMES[k].title}</b><span>${NAMES[k].sub}</span></div><input type="checkbox" name="${k}" value="on"${prefs[k] ? ' checked' : ''}></label>`;
  return page('Email settings', {
    hero: `<h1>Email settings</h1><p>${esc(email)}</p>`,
    body: `${saved ? '<div class="ok">Saved</div>' : ''}<form method="post" action="/email/preferences?t=${encodeURIComponent(token)}">
${row('weekly')}${row('nudges')}<button type="submit">Save</button></form>`,
  });
}

function unsubscribePage({ email, kind, token, done }) {
  const name = NAMES[kind]?.title || 'these emails';
  const back = `/email/preferences?t=${encodeURIComponent(token)}`;
  if (done) {
    return page('Unsubscribed', {
      hero: `<h1>You're unsubscribed</h1><p>${esc(email)}</p>`,
      body: `<p class="t">You won't get the <b>${esc(name.toLowerCase())}</b> email anymore. Milo will still be in the app whenever you need him.</p>
<p class="t">Changed your mind? <a href="${back}">Email settings</a></p>`,
    });
  }
  return page('Unsubscribe', {
    hero: `<h1>Stop the ${esc(name.toLowerCase())} email?</h1><p>${esc(email)}</p>`,
    body: `<form method="post" action="/email/unsubscribe?t=${encodeURIComponent(token)}&k=${encodeURIComponent(kind)}">
<p class="t">${esc(NAMES[kind]?.sub || '')}.</p><button type="submit">Unsubscribe</button></form>
<p class="small"><a href="${back}">Choose which emails you get</a></p>`,
  });
}

function badLinkPage() {
  return page('Link not valid', {
    hero: '<h1>This link doesn\'t work</h1><p>It may have been cut off when it was copied.</p>',
    body: '<p class="t">Open the link straight from the email, or change your emails in the app: Settings → Emails.</p>',
  });
}

module.exports = { preferencesPage, unsubscribePage, badLinkPage, EMAIL_NAMES: NAMES };
