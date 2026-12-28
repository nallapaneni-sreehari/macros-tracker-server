/**
 * The newest Android app the phones should update to: the latest *published* GitHub release
 * (drafts and pre-releases are never offered), read once an hour. The app shows it on its
 * full-screen "What's new" page and downloads the APK itself (src/app/services/app-update.service.ts).
 *
 * Read from the release:
 *   - the APK: the first asset ending in .apk (URL, size, SHA-256 from GitHub's digest)
 *   - `**versionCode**: 5` (required: releases without it are ignored), `**versionName**: 1.4`
 *   - optional `**minVersionCode**: 4`: phones below it must update (a page they can't close)
 *   - the headline: the first `> ` line. Its first sentence is the title, the rest the subtitle
 *   - the features: each `### ` heading under `## What's New`, with its first bullet
 * Env: APP_RELEASES_URL (default: this repo's /releases/latest on the GitHub API), GITHUB_TOKEN (optional).
 */

const DEFAULT_URL = 'https://api.github.com/repos/nallapaneni-sreehari/macro-tracker/releases/latest';
const TTL_MS = 60 * 60 * 1000;
const RETRY_MS = 5 * 60 * 1000;
const MAX_FEATURES = 6;

const plain = (s) => String(s || '')
  .replace(/\*\*(.+?)\*\*/g, '$1')
  .replace(/`([^`]+)`/g, '$1')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .trim();

/** Drops leading emoji and symbols from a heading ("📱 Home Screen Widgets" → "Home Screen Widgets"). */
const noEmoji = (s) => s.replace(/^[^\p{L}\p{N}]+/u, '').trim();

const field = (body, name) => {
  const m = body.match(new RegExp(`\\*\\*${name}\\*\\*\\s*:\\s*([^\\s|]+)`, 'i'));
  return m ? m[1].trim() : null;
};

function headline(body) {
  const line = body.split(/\r?\n/).find((l) => /^>\s+\S/.test(l));
  if (!line) return { title: '', sub: '' };
  const text = plain(line.replace(/^>\s+/, ''));
  const m = text.match(/^(.+?[.!?])\s+(.+)$/);
  if (m && m[1].length <= 48) return { title: m[1].replace(/\.$/, ''), sub: m[2] };
  return { title: text, sub: '' };
}

function features(body) {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((l) => /^##\s+what'?s\s+new/i.test(l));
  if (start < 0) return [];
  const out = [];
  let cur = null;
  for (const l of lines.slice(start + 1)) {
    if (/^##\s/.test(l)) break;
    const h = l.match(/^###\s+(.+)$/);
    if (h) {
      cur = { title: noEmoji(plain(h[1])), text: '' };
      if (cur.title) out.push(cur);
      continue;
    }
    const b = l.match(/^\s*[-*]\s+(.+)$/);
    if (cur && !cur.text && b) cur.text = plain(b[1]);
  }
  return out.slice(0, MAX_FEATURES);
}

/** A GitHub release (API JSON) → what the app needs, or null when it can't be offered. */
function parseRelease(rel) {
  if (!rel || rel.draft || rel.prerelease) return null;
  const body = String(rel.body || '');
  const versionCode = parseInt(field(body, 'versionCode'), 10);
  if (!Number.isFinite(versionCode) || versionCode <= 0) return null;
  const asset = (rel.assets || []).find((a) => /\.apk$/i.test(a.name || '') && a.state !== 'starter');
  if (!asset || !asset.browser_download_url) return null;
  const digest = /^sha256:([0-9a-f]{64})$/i.exec(asset.digest || '');
  const min = parseInt(field(body, 'minVersionCode'), 10);
  const versionName = field(body, 'versionName') || String(rel.tag_name || '').replace(/^v/i, '');
  return {
    versionCode,
    versionName,
    tag: rel.tag_name || null,
    publishedAt: rel.published_at || null,
    minVersionCode: Number.isFinite(min) ? min : 0,
    apk: { url: asset.browser_download_url, size: asset.size || 0, sha256: digest ? digest[1].toLowerCase() : null },
    ...headline(body),
    features: features(body),
    notesUrl: rel.html_url || null,
  };
}

/** latest(): the parsed release (cached for an hour; a stale copy if GitHub can't be reached), or null. */
function createAppRelease({ env = process.env, fetchImpl = globalThis.fetch, logger = console, now = Date.now } = {}) {
  const url = env.APP_RELEASES_URL || DEFAULT_URL;
  let cached = null;
  let until = 0;
  let pending = null;

  async function load() {
    const headers = { 'user-agent': 'MacroTracker-server', accept: 'application/vnd.github+json' };
    if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;
    const r = await fetchImpl(url, { headers });
    if (r.status === 404) return null; // no published release yet
    if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
    const release = parseRelease(await r.json());
    if (!release) logger.warn('[app-release] the latest release has no APK or no versionCode; nothing offered');
    return release;
  }

  async function latest() {
    if (now() < until) return cached;
    if (!pending) {
      pending = load()
        .then((rel) => { cached = rel; until = now() + TTL_MS; })
        .catch((err) => { logger.warn('[app-release]', err.message); until = now() + RETRY_MS; })
        .finally(() => { pending = null; });
    }
    await pending;
    return cached;
  }

  return { latest };
}

module.exports = { createAppRelease, parseRelease };
