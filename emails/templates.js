/**
 * The words and look of every email (design E3 "Green hero", approved 2026-12-28): a deep
 * green header with a white headline and Milo sitting on the edge of a white card.
 *
 * Built for mail apps, not browsers: tables, styles written inline, 600 px wide (full width
 * on phones), pictures are PNGs with alt text, and the code, numbers and buttons are real
 * text, so everything reads with pictures turned off. Apple Mail and iOS also get dark
 * colours (prefers-color-scheme). Every template returns
 *   { subject, preheader, html, text }
 * and takes `links` from links.js (linksFor(email)).
 */

const FONT = "'Plus Jakarta Sans',-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const C = {
  green: '#065F46', green2: '#047857', mint: '#A7F3D0', lime: '#D9F99D', ink: '#0B2A20', text: '#33524A',
  muted: '#7A8F87', page: '#F1F5F3', soft: '#F0FBF5', protein: '#0891B2', water: '#0369A1',
  bar: '#6EE7B7', over: '#FBBF24', miss: '#CBD5D1',
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n) => Math.round(Number(n) || 0).toLocaleString('en-US');

function button(label, href) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:22px"><tr>
<td align="center" bgcolor="${C.green}" class="btn" style="border-radius:14px;background:${C.green}">
<a href="${esc(href)}" target="_blank" style="display:block;padding:15px 20px;font-family:${FONT};font-size:16px;font-weight:800;color:#ffffff;text-decoration:none;border-radius:14px">${esc(label)}</a>
</td></tr></table>`;
}

function p(html, { align = 'left', size = 15, color = C.text, cls = 't2', top = 12 } = {}) {
  return `<p class="${cls}" style="margin:${top}px 0 0;font-family:${FONT};font-size:${size}px;line-height:1.6;color:${color};text-align:${align}">${html}</p>`;
}

/** A soft green box: small label over a bold line. */
function box(label, value) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:16px"><tr>
<td class="soft" bgcolor="${C.soft}" align="center" style="background:${C.soft};border-radius:14px;padding:14px">
<div class="m" style="font-family:${FONT};font-size:12px;color:${C.muted}">${esc(label)}</div>
<div class="t" style="font-family:${FONT};font-size:16px;font-weight:800;color:${C.ink};margin-top:2px">${esc(value)}</div>
</td></tr></table>`;
}

/**
 * The page around every email.
 * @param hero    { title, sub, mood, big }  big = huge lime headline (weekly report)
 * @param footer  why they got it (plain text); `unsubscribe` adds the email-settings links
 */
function layout({ subject, preheader, hero, body, footer, links, unsubscribe }) {
  const milo = links.image(`milo-${hero.mood || 'happy'}`);
  const titleStyle = hero.big
    ? `font-size:46px;line-height:1.05;color:${C.lime}`
    : `font-size:28px;line-height:1.15;color:#ffffff`;
  const manage = unsubscribe
    ? `<br><a href="${esc(links.preferences)}" style="color:${C.muted};text-decoration:underline">Email settings</a> &nbsp;·&nbsp; <a href="${esc(links.unsubscribe(unsubscribe))}" style="color:${C.muted};text-decoration:underline">Unsubscribe</a>`
    : '';
  return `<!doctype html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">
<title>${esc(subject)}</title>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@500;600;800&display=swap" rel="stylesheet">
<style>
body{margin:0;padding:0;-webkit-text-size-adjust:100%}
img{border:0;outline:none;text-decoration:none}
@media (max-width:620px){.wrap{width:100%!important}.px{padding-left:20px!important;padding-right:20px!important}.hx{padding-left:20px!important;padding-right:16px!important}.h1{font-size:25px!important}.h1.big{font-size:42px!important}}
@media (prefers-color-scheme:dark){.page{background:#0B1A15!important}.card{background:#12241E!important}.t{color:#E6F6EE!important}.t2{color:#B9D6CA!important}.m{color:#9CC3B3!important}.soft{background:#173A30!important}.code{color:#6EE7B7!important}.tp{color:#67E8F9!important}.tw{color:#7DD3FC!important}.ft,.ft a{color:#6B8F81!important}}
</style></head>
<body class="page" style="margin:0;padding:0;background:${C.page}">
<div style="display:none;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all">${esc(preheader)}${'&#8204;&nbsp;'.repeat(40)}</div>
<table role="presentation" class="page" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.page}" style="background:${C.page}"><tr><td align="center">
<table role="presentation" class="wrap" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;max-width:600px">
<tr><td class="hx" bgcolor="${C.green}" style="background:${C.green};background-image:linear-gradient(180deg,${C.green} 0%,${C.green2} 100%);padding:24px 28px 0 32px">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="padding-right:7px;vertical-align:middle"><img src="${esc(links.image('sprout-white'))}" width="22" height="22" alt="" style="display:block"></td>
    <td style="vertical-align:middle;font-family:${FONT};font-size:16px;letter-spacing:-0.3px;color:#ffffff"><b style="font-weight:800">macro</b>tracker</td>
  </tr></table>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
    <td style="padding:26px 10px 30px 0;vertical-align:top">
      <h1 class="h1${hero.big ? ' big' : ''}" style="margin:0;font-family:${FONT};font-weight:800;letter-spacing:-0.5px;${titleStyle}">${esc(hero.title)}</h1>
      <p style="margin:8px 0 0;font-family:${FONT};font-size:15px;line-height:1.45;font-weight:600;color:${C.mint}">${esc(hero.sub)}</p>
    </td>
    <td width="92" style="vertical-align:bottom;width:92px"><img src="${esc(milo)}" width="88" height="88" alt="Milo" style="display:block;width:88px;height:88px"></td>
  </tr></table>
</td></tr>
<tr><td bgcolor="${C.green2}" style="background:${C.green2};padding:0 16px;font-size:0;line-height:0">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="card" bgcolor="#ffffff" height="26" style="background:#ffffff;border-radius:22px 22px 0 0;height:26px;font-size:0;line-height:0">&nbsp;</td></tr></table>
</td></tr>
<tr><td style="padding:0 16px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="card px" bgcolor="#ffffff" style="background:#ffffff;border-radius:0 0 22px 22px;padding:2px 28px 28px">
${body}
  </td></tr></table>
</td></tr>
<tr><td class="ft" align="center" style="padding:20px 28px 30px;font-family:${FONT};font-size:12px;line-height:1.6;color:${C.muted}">
${esc(footer)}${manage}<br><a href="${esc(links.site)}" style="color:${C.muted};text-decoration:none">MacroTracker</a>
</td></tr>
</table></td></tr></table></body></html>`;
}

/** The plain-text copy every email carries. */
function plain(lines, links, unsubscribe) {
  const out = lines.filter((l) => l !== null && l !== undefined).join('\n');
  const manage = unsubscribe ? `\n\nEmail settings: ${links.preferences}\nUnsubscribe: ${links.unsubscribe(unsubscribe)}` : '';
  return `${out}${manage}\n\nMacroTracker · ${links.site}\n`;
}

// ── Sign-in code ──

function signInCode({ code, links }) {
  const subject = `Your MacroTracker code: ${code}`;
  const preheader = 'It works for 10 minutes. Never share it.';
  const body = `<div class="code" style="font-family:${FONT};font-size:40px;font-weight:800;letter-spacing:8px;text-align:center;color:${C.green};padding:8px 0 4px">${esc(code)}</div>
${p('Type this code in MacroTracker to sign in.', { align: 'center', top: 8 })}
${p("Never share it. We'll never ask you for it.", { align: 'center', size: 13, color: C.muted, cls: 'm', top: 6 })}`;
  const footer = "You're getting this because someone asked to sign in to MacroTracker with this email. If it wasn't you, ignore it; your account is safe.";
  return {
    subject,
    preheader,
    html: layout({ subject, preheader, hero: { title: 'Your sign-in code', sub: 'Use it in the app within 10 minutes', mood: 'happy' }, body, footer, links }),
    text: plain([`Your MacroTracker sign-in code: ${code}`, '', 'It works for 10 minutes. Never share it; we will never ask you for it.', '', footer], links),
  };
}

// ── Welcome ──

function welcome({ name, links }) {
  const subject = "Welcome to MacroTracker, I'm Milo";
  const preheader = 'Three small steps to your first good day.';
  const step = (n, label) => `<td width="33%" style="padding:0 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td class="soft" bgcolor="${C.soft}" align="center" style="background:${C.soft};border-radius:14px;padding:14px 4px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td width="30" height="30" align="center" bgcolor="${C.green}" style="width:30px;height:30px;border-radius:15px;background:${C.green};font-family:${FONT};font-size:14px;font-weight:800;color:#ffffff">${n}</td></tr></table>
<div class="t" style="font-family:${FONT};font-size:13px;font-weight:800;color:${C.ink};margin-top:7px">${label}</div>
</td></tr></table></td>`;
  const body = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px"><tr>${step(1, 'Set goals')}${step(2, 'Log a meal')}${step(3, 'Add Milo')}</tr></table>
${p("Set your calorie and protein goals, then tell me what you eat: speak it, snap it or type it. I'll count the calories and protein for you.", { align: 'center', top: 16 })}
${p('Tip: put me on your home screen, and logging takes seconds.', { align: 'center', size: 13, color: C.muted, cls: 'm', top: 8 })}
${button('Get started', links.app)}`;
  const footer = 'You signed up for MacroTracker with this email.';
  const title = name ? `Welcome aboard, ${name}` : 'Welcome aboard';
  return {
    subject,
    preheader,
    html: layout({ subject, preheader, hero: { title, sub: "I'm Milo. Let's make today a good day.", mood: 'happy' }, body, footer, links }),
    text: plain([`${title}!`, '', "I'm Milo, your MacroTracker helper. Three small steps:", '1. Set your calorie and protein goals', '2. Log a meal: speak it, snap it or type it', '3. Put Milo on your home screen', '', `Get started: ${links.app}`, '', footer], links),
  };
}

// ── Weekly report ──

/** The 7-day bar chart: a bar per day, amber when over goal, a grey dot when nothing was logged. */
function barChart(days, goal) {
  const max = Math.max(goal * 1.15, ...days.map((d) => d.calories), 1);
  const cells = days.map((d) => {
    const h = d.logged ? Math.max(6, Math.round((d.calories / max) * 84)) : 0;
    const bar = d.logged
      ? `<table role="presentation" width="26" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td height="${h}" bgcolor="${d.over ? C.over : C.bar}" style="height:${h}px;background:${d.over ? C.over : C.bar};border-radius:6px 6px 2px 2px;font-size:0;line-height:0">&nbsp;</td></tr></table>`
      : `<table role="presentation" width="7" cellpadding="0" cellspacing="0" border="0" align="center"><tr><td height="7" bgcolor="${C.miss}" style="height:7px;background:${C.miss};border-radius:4px;font-size:0;line-height:0">&nbsp;</td></tr></table>`;
    return `<td align="center" valign="bottom" style="height:90px;vertical-align:bottom;padding:0 2px">${bar}</td>`;
  });
  const labels = days.map((d) => `<td align="center" class="m" style="font-family:${FONT};font-size:11px;font-weight:700;color:${C.muted};padding-top:6px">${d.label}</td>`);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;border-top:1px dashed #CFE3DA"><tr>${cells.join('')}</tr><tr>${labels.join('')}</tr></table>`;
}

/**
 * @param r  a report from weekly.js weekReport(): { range, daysLogged, avg, goals, days, proteinDays,
 *           proteinChange, insight: { title, text }, subject, heroSub, mood }
 */
function weekly({ r, links }) {
  const subject = r.subject;
  const preheader = `${r.insight.title}: ${r.insight.text}`.slice(0, 140);
  const stat = (value, label, color, cls = 't') => `<td width="33%" align="center" style="padding:4px 2px">
<div class="${cls}" style="font-family:${FONT};font-size:21px;font-weight:800;color:${color}">${value}</div>
<div class="m" style="font-family:${FONT};font-size:11.5px;font-weight:700;color:${C.muted};margin-top:2px">${label}</div></td>`;
  const body = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:6px"><tr>
${stat(fmt(r.avg.calories), 'kcal / day', C.ink)}${stat(`${fmt(r.avg.protein)} g`, 'protein / day', C.protein, 'tp')}${stat(`${r.avg.water.toFixed(1)} L`, 'water / day', C.water, 'tw')}
</tr></table>
${barChart(r.days, r.goals.calories)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px"><tr>
<td class="soft" bgcolor="${C.soft}" style="background:${C.soft};border-radius:14px;padding:12px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="44" valign="top" style="width:44px;padding-right:10px"><img src="${esc(links.image('milo-think'))}" width="40" height="40" alt="" style="display:block"></td>
<td valign="top" style="font-family:${FONT};font-size:13.5px;line-height:1.5;color:${C.text}" class="t2"><b class="t" style="color:${C.green};display:block">${esc(r.insight.title)}</b>${esc(r.insight.text)}</td>
</tr></table></td></tr></table>
${button('See your week', links.week)}`;
  const footer = 'You get this every Monday when you logged at least 2 days the week before.';
  return {
    subject,
    preheader,
    html: layout({ subject, preheader, hero: { title: `${r.daysLogged} of 7 days`, sub: r.heroSub, mood: r.mood, big: true }, body, footer, links, unsubscribe: 'weekly' }),
    text: plain([
      `Your week, ${r.range}: ${r.daysLogged} of 7 days logged`,
      '',
      `Calories: ${fmt(r.avg.calories)} a day (goal ${fmt(r.goals.calories)})`,
      `Protein: ${fmt(r.avg.protein)} g a day (goal ${fmt(r.goals.protein)} g), goal hit on ${r.proteinDays} of 7 days`,
      `Water: ${r.avg.water.toFixed(1)} L a day (goal ${r.goals.water} L)`,
      '',
      `${r.insight.title}: ${r.insight.text}`,
      '',
      `See your week: ${links.week}`,
      '',
      footer,
    ], links, 'weekly'),
  };
}

// ── We miss you (a win-back series, jobs/miss-you.js) ──

/** Three soft tiles in a row: a green word on top, a short label under it. */
function tiles(items) {
  const cell = ([top, label]) => `<td width="33%" style="padding:0 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td class="soft" bgcolor="${C.soft}" align="center" style="background:${C.soft};border-radius:14px;padding:14px 4px">
<div style="font-family:${FONT};font-size:15px;font-weight:800;color:${C.green}">${esc(top)}</div>
<div class="t" style="font-family:${FONT};font-size:12.5px;font-weight:700;color:${C.ink};margin-top:4px">${esc(label)}</div>
</td></tr></table></td>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px"><tr>${items.map(cell).join('')}</tr></table>`;
}

/**
 * What each email of the series says. `stage` is 1–4 (4 = Milo's last note);
 * `variant` is 'first-meal' (never logged food), 'long' (quiet for over a month) or 'recent'.
 */
function missYouCopy({ name, days, goal, variant, stage }) {
  const hi = (s, end = '') => (name ? `${s}, ${name}${end}` : `${s}${end}`);
  if (stage >= 4) {
    return {
      subject: hi('Should I stop writing', '?'),
      preheader: "This is my last note. I won't email again unless you come back.",
      hero: { title: 'My last note', sub: "I won't email again unless you come back.", mood: 'happy' },
      lines: ['No hard feelings. Whenever you want to start again, your goals and history will be right where you left them.', 'One meal is all it takes.'],
      button: 'Come back to MacroTracker',
    };
  }
  if (variant === 'first-meal') {
    return [null, {
      subject: hi('Your first meal is waiting'),
      preheader: 'It takes about 10 seconds. Speak it, snap it or type it.',
      hero: { title: "Let's log your first meal", sub: 'It takes about 10 seconds.', mood: 'hungry' },
      tiles: [['Speak', 'Say what you ate'], ['Snap', 'Take a photo'], ['Type', 'Just the name']],
      lines: ["Tell me what you had, and I'll count the calories and protein for you."],
      button: 'Log my first meal',
    }, {
      subject: 'Not sure where to start?',
      preheader: 'Start with whatever you ate last. Milo does the counting.',
      hero: { title: 'Start with your last meal', sub: "Whatever it was, I'll count it.", mood: 'happy' },
      lines: ['No need to plan or weigh anything. Say "two rotis and dal" and I\'ll work out the rest.'],
      button: 'Log a meal',
    }, {
      subject: hi('Want me to suggest a meal', '?'),
      preheader: 'Ask Milo what to eat, and log it in one tap.',
      hero: { title: 'Ask me what to eat', sub: 'I suggest meals that fit your goals.', mood: 'happy' },
      lines: ["Open the app around lunch or dinner and I'll have a few ideas ready. Tap one to log it."],
      button: "See Milo's ideas",
    }][stage];
  }
  const goalBox = goal ? { box: ['Your goals are still', goal] } : {};
  return [null,
    variant === 'long'
      ? {
        subject: hi("It's been a while"),
        preheader: 'Your goals are saved. One meal today is a fresh start.',
        hero: { title: 'Milo misses you', sub: 'Ready for a fresh start?', mood: 'hungry' },
        lines: ['A lot can change in a few weeks. Nothing to catch up on: log one meal today and start fresh.'],
        ...goalBox,
        button: 'Log one meal',
      }
      : {
        subject: hi(`It's been ${days} days`),
        preheader: 'No catching up needed. One meal is all it takes.',
        hero: { title: 'Milo misses you', sub: `It's been ${days} days. Come say hi?`, mood: 'hungry' },
        lines: ['No catching up needed. Log one meal today and your week starts fresh.'],
        ...goalBox,
        button: 'Log one meal',
        note: 'Takes about 10 seconds with your voice.',
      },
    {
      subject: hi('One meal is enough'),
      preheader: "Say it, snap it or type it. I'll do the counting.",
      hero: { title: 'Just one meal', sub: "That's all it takes to get back on track.", mood: 'happy' },
      lines: ["Say it, snap it or type it. I'll do the counting, you just eat."],
      button: 'Log one meal',
    },
    {
      subject: 'Your goals are still here',
      preheader: 'Pick up where you left off, whenever you like.',
      hero: { title: 'Your goals are still here', sub: 'Pick up where you left off.', mood: 'happy' },
      lines: ['Your goals, history and favourite meals are saved. Log one meal and Milo will help with the rest.'],
      ...goalBox,
      button: 'Open MacroTracker',
    },
  ][stage];
}

function missYou({ name, days, goals, variant = 'recent', stage = 1, links }) {
  const goal = goals?.calories ? `${fmt(goals.calories)} kcal · ${fmt(goals.protein)} g protein` : null;
  const c = missYouCopy({ name, days, goal, variant, stage });
  const body = [
    c.tiles ? tiles(c.tiles) : '',
    ...c.lines.map((l, i) => p(esc(l), { align: 'center', top: i ? 8 : c.tiles ? 16 : 6 })),
    c.box ? box(c.box[0], c.box[1]) : '',
    button(c.button, links.app),
    c.note ? p(esc(c.note), { align: 'center', size: 13, color: C.muted, cls: 'm', top: 12 }) : '',
  ].join('\n');
  const footer = stage >= 4 ? 'This is the last of these notes.' : "You're getting this because you haven't logged anything for a while.";
  return {
    subject: c.subject,
    preheader: c.preheader,
    html: layout({ subject: c.subject, preheader: c.preheader, hero: c.hero, body, footer, links, unsubscribe: 'nudges' }),
    text: plain([
      `${c.hero.title}. ${c.hero.sub}`,
      '',
      ...(c.tiles ? [c.tiles.map(([a, b]) => `${a}: ${b}`).join(' · '), ''] : []),
      ...c.lines,
      c.box ? `${c.box[0]}: ${c.box[1]}` : null,
      '',
      `${c.button}: ${links.app}`,
      '',
      footer,
    ], links, 'nudges'),
  };
}

module.exports = { signInCode, welcome, weekly, missYou, layout, esc };
