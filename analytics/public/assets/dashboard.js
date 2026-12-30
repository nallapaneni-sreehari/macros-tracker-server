// Analytics dashboard (design D4 · People): totals on top, groups on the left, people on the right.
(function () {
  const SEGMENTS = [
    { id: 'all', label: 'Everyone who signed in', tone: 'mute' },
    { id: 'active', label: 'Active this week', tone: 'good' },
    { id: 'slipping', label: 'Slipping, 8–30 days', tone: 'warn' },
    { id: 'gone', label: 'Gone, 30+ days', tone: 'mute' },
    { id: 'never', label: 'Never logged food', tone: 'bad' },
  ];
  const STATUS = {
    active: ['good', '● Active'],
    slipping: ['warn', '● Slipping'],
    gone: ['mute', '● Gone'],
  };
  const PAGE = 50;
  const state = { range: 30, segment: 'all', q: '', offset: 0 };
  const $ = (id) => document.getElementById(id);
  const fmt = (n) => Number(n || 0).toLocaleString('en-IN');

  async function getJson(url) {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (res.status === 401) { location.href = '/admin'; throw new Error('signed out'); }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  // ── Totals and groups ──
  async function loadSummary() {
    const s = await getJson(`/admin/api/summary?range=${state.range}`);
    const f = s.funnel;
    const label = state.range ? `last ${state.range} days` : 'all time';
    $('totals').innerHTML = [
      ['Visits', f.visits], ['Downloads', f.downloads], ['Web app', f.webApp],
      ['Signed in', f.signedIn], ['Logged food', f.loggedFood], ['Active 7 d', f.active7],
    ].map(([k, v]) => `<span class="total"><span>${k}</span><b>${fmt(v)}</b></span>`).join('') + `<span class="range-label">${label}</span>`;
    $('tracking-note').textContent = s.trackingSince
      ? `Visits, downloads and web app opens are unique visitors, counted since ${day(s.trackingSince)}. Downloaded but not signed in (estimate): ${fmt(s.downloadedNotSignedInEstimate)}.`
      : 'Visits, downloads and web app opens start counting from the first landing page visit after this update.';
    $('segments').innerHTML = SEGMENTS.map((g) => `
      <button class="segment${g.id === state.segment ? ' on' : ''}${g.id === 'never' ? ' alert' : ''}" data-segment="${g.id}">
        <span>${g.label}</span><span class="chip ${g.tone}">${fmt(s.segments[g.id])}</span>
      </button>`).join('');
    const current = SEGMENTS.find((g) => g.id === state.segment);
    $('segment-title').textContent = current.label;
    $('segment-count').className = `chip ${current.tone}`;
    $('segment-count').textContent = fmt(s.segments[state.segment]);
  }

  // ── People ──
  async function loadPeople(append) {
    if (!append) state.offset = 0;
    const params = new URLSearchParams({ segment: state.segment, q: state.q, offset: state.offset, limit: PAGE });
    const data = await getJson(`/admin/api/people?${params}`);
    const html = data.people.map(row).join('');
    $('rows').innerHTML = append ? $('rows').innerHTML + html : html;
    state.offset += data.people.length;
    $('empty').hidden = data.total > 0;
    $('more').hidden = state.offset >= data.total;
    $('export').href = `/admin/api/people.csv?${new URLSearchParams({ segment: state.segment, q: state.q })}`;
  }

  function row(p) {
    const [tone, text] = p.neverLogged ? ['bad', '✕ Never logged'] : STATUS[p.status];
    return `<tr data-email="${esc(p.email)}" tabindex="0">
      <td>${esc(mask(p.email))}</td>
      <td>${p.firstSeen ? day(p.firstSeen) : '<span class="muted">before tracking</span>'}</td>
      <td>${fmt(p.foodDays)}</td>
      <td>${ago(p.daysInactive)}</td>
      <td>${platform(p.platform)}</td>
      <td><span class="chip ${tone}">${text}</span></td>
    </tr>`;
  }

  // ── One person ──
  async function openPerson(email) {
    const p = await getJson(`/admin/api/person?email=${encodeURIComponent(email)}`);
    const [tone, text] = p.neverLogged ? ['bad', '✕ Never logged food'] : STATUS[p.status];
    $('drawer-body').innerHTML = `
      <button class="close" id="close" aria-label="Close">✕</button>
      <h2 class="email">${esc(p.email)}</h2>
      <p><span class="chip ${tone}">${text}</span> <button class="link" id="copy">Copy email</button></p>
      <dl class="facts">
        <div><dt>Signed in</dt><dd>${p.firstSeen ? day(p.firstSeen) : 'before tracking'}</dd></div>
        <div><dt>Last seen</dt><dd>${ago(p.daysInactive)}</dd></div>
        <div><dt>App opens</dt><dd>${p.opens ? fmt(p.opens) : '<span class="muted">not counted yet</span>'}</dd></div>
        <div><dt>Days with food</dt><dd>${fmt(p.foodDays)}</dd></div>
        <div><dt>Meals logged</dt><dd>${fmt(p.meals)}</dd></div>
        <div><dt>Platform</dt><dd>${platform(p.platform)}</dd></div>
      </dl>
      <h3>Recent days with food</h3>
      ${p.recentDays.length ? `<ul class="list">${p.recentDays.map((d) => `<li><span>${day(d.date)}</span><span>${d.meals} ${d.meals === 1 ? 'meal' : 'meals'} · ${fmt(d.calories)} kcal</span></li>`).join('')}</ul>` : '<p class="muted">No food logged yet.</p>'}
      <h3>Emails sent</h3>
      ${p.emails.length ? `<ul class="list">${p.emails.map((e) => `<li><span>${esc(e.subject || e.kind)}</span><span>${day(e.sentAt)}</span></li>`).join('')}</ul>` : '<p class="muted">None.</p>'}
      <h3>Phones</h3>
      ${p.devices.length ? `<ul class="list">${p.devices.map((d) => `<li><span>${platform(d.platform)}${d.appVersion ? ` · v${esc(d.appVersion)}` : ''}</span><span>last seen ${d.lastSeenAt ? day(d.lastSeenAt) : '—'}</span></li>`).join('')}</ul>` : '<p class="muted">No phone registered for reminders.</p>'}`;
    $('drawer').hidden = false;
    $('scrim').hidden = false;
    $('close').onclick = closePerson;
    $('copy').onclick = () => navigator.clipboard.writeText(p.email).then(() => { $('copy').textContent = 'Copied'; });
  }
  function closePerson() { $('drawer').hidden = true; $('scrim').hidden = true; }

  // ── Formatting ──
  function mask(email) {
    const [name, domain] = email.split('@');
    return `${name.slice(0, name.length > 3 ? 2 : 1)}•••@${domain}`;
  }
  function day(value) {
    const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value);
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  }
  function ago(days) {
    if (days === null || days === undefined) return '<span class="muted">unknown</span>';
    return days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  }
  function platform(p) { return { android: 'Android', web: 'Web', ios: 'iPhone' }[p] || '—'; }
  function esc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

  // ── Wiring ──
  document.querySelector('.range').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-range]');
    if (!b) return;
    state.range = Number(b.dataset.range);
    document.querySelectorAll('.range button').forEach((x) => x.classList.toggle('on', x === b));
    loadSummary().catch(console.error);
  });
  $('segments').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-segment]');
    if (!b) return;
    state.segment = b.dataset.segment;
    Promise.all([loadSummary(), loadPeople(false)]).catch(console.error);
  });
  let typing;
  $('search').addEventListener('input', (e) => {
    clearTimeout(typing);
    typing = setTimeout(() => { state.q = e.target.value; loadPeople(false).catch(console.error); }, 250);
  });
  $('more').addEventListener('click', () => loadPeople(true).catch(console.error));
  $('rows').addEventListener('click', (e) => {
    const tr = e.target.closest('tr[data-email]');
    if (tr) openPerson(tr.dataset.email).catch(console.error);
  });
  $('rows').addEventListener('keydown', (e) => {
    const tr = e.target.closest('tr[data-email]');
    if (tr && e.key === 'Enter') openPerson(tr.dataset.email).catch(console.error);
  });
  $('scrim').addEventListener('click', closePerson);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePerson(); });

  Promise.all([loadSummary(), loadPeople(false)]).catch(console.error);
})();
