/* Automated checks for the Sponsorship Portal and the three prospectuses (November 7, 2026).

   Run before publishing a change to either repo:
       cd tests && npm install && npx playwright install chromium   (first time only)
       node checks.js                       portal, plus the prospectuses if ../../Sponsorship-Prospectus is there
       node checks.js /path/to/Sponsorship-Prospectus
   They also run on GitHub after every change (.github/workflows/checks.yml); a red X on the
   commit means something below failed, and GitHub emails whoever made the change.

   Every check opens the pages with ?practice, so they run on the made-up data in
   ../practice-data.json and nothing real is read, saved or emailed. Each one says in plain
   words what it protects; when one fails, the message says what went wrong. */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');

/* Date-proof (CN-278, December 6, 2026): no check may depend on today's date. To prove it, run them with the
   clock set to another day, for example a month-end and December 31:
       CHECK_CLOCK=2026-11-30T15:00:00 node checks.js ...
       CHECK_CLOCK=2026-12-31T15:00:00 node checks.js ...
   The clock starts at that moment and runs on from there, both here and in every page the checks open. */
const CLOCK = process.env.CHECK_CLOCK ? new Date(process.env.CHECK_CLOCK) : null;
if (process.env.CHECK_CLOCK && isNaN(CLOCK)) { console.log('CHECK_CLOCK is not a date: ' + process.env.CHECK_CLOCK); process.exit(1); }
const SHIFT = CLOCK ? CLOCK.getTime() - Date.now() : 0;
if (CLOCK) {
  const RealDate = Date, shift = SHIFT;
  class ShiftedDate extends RealDate {
    constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + shift); }
    static now() { return RealDate.now() + shift; }
  }
  global.Date = ShiftedDate;
  console.log('Clock set to ' + CLOCK.toString());
}

const PORTAL = path.resolve(__dirname, '..');
const PROS = path.resolve(process.argv[2] || path.join(PORTAL, '..', 'Sponsorship-Prospectus'));
const HAVE_PROS = fs.existsSync(path.join(PROS, 'index.html'));
const PORT = 8790 + Math.floor(Math.random() * 100);
const ORIGIN = 'http://localhost:' + PORT;

/* resources.mismo.org, in miniature: /sponsorship/ and /Sponsorship-Prospectus/ side by side, and a
   made-up website sponsor list at /sponsors/ (tests/fixtures/sponsors/) */
const ROOTS = { '/sponsorship/': PORTAL + '/', '/Sponsorship-Prospectus/': PROS + '/', '/sponsors/': path.join(__dirname, 'fixtures', 'sponsors') + '/' };
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html', '.png': 'image/png', '.svg': 'image/svg+xml' };
/* the shared Back button (CN-033): /assets/back.js is served from the live copy on resources.mismo.org,
   never a copy kept here, as Summit HQ's harness does. Fetched once before the checks start. */
let BACK_JS = null;
/* the December hat (CN-052): /assets/holiday.js, also served from the live copy, never kept here */
let HOLIDAY_JS = null;
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/assets/back.js' || p === '/assets/holiday.js') {
    const js = p === '/assets/back.js' ? BACK_JS : HOLIDAY_JS;
    if (!js) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
    return res.end(js);
  }
  if (p.endsWith('/')) p += 'index.html';
  let f = null;
  for (const k in ROOTS) if (p.startsWith(k)) f = ROOTS[k] + p.slice(k.length);
  if (!f || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': (TYPES[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8' });
  fs.createReadStream(f).pipe(res);
});

const results = [];
function pass(name) { results.push({ ok: true, name }); console.log('  ✓ ' + name); }
function fail(name, why) { results.push({ ok: false, name, why }); console.log('  ✗ ' + name + '\n      ' + why); }
async function check(name, fn) {
  try { await fn(); pass(name); } catch (e) { fail(name, (e && e.message) || String(e)); }
}
function expect(cond, msg) { if (!cond) throw new Error(msg); }

let browser;
/* a fresh browser profile = fresh practice data */
async function open(url, opts = {}) {
  const ctx = opts.ctx || await browser.newContext({ viewport: opts.viewport || { width: 1400, height: 900 } });
  const page = await ctx.newPage();
  page.errors = []; page.outside = [];
  page.on('pageerror', e => page.errors.push(String(e).split('\n')[0]));
  page.on('dialog', d => d.accept());
  if (!opts.ctx) await ctx.route(u => !u.href.startsWith(ORIGIN), r => {
    const u = new URL(r.request().url()), h = u.hostname;
    /* the browser fetches the tab icon by itself (the shared MISMO icon, CN-030); it sends nothing, and whether
       it is asked for before a check ends is a matter of timing, so it is answered empty and not counted
       (Dec 7, 2026: it failed two runs at random). Anything else outside is named in full. */
    if (h === 'resources.mismo.org' && u.pathname === '/assets/favicon-48x48.png') return r.fulfill({ status: 204, body: '' });
    if (!/fonts\.(googleapis|gstatic)\.com$/.test(h)) page.outside.push(h + u.pathname);
    return r.abort();
  });
  /* who asked for an outside address (the page's own code, the parser, an image), so a failure says where to look */
  ctx.__why = ctx.__why || []; page.outsideWhy = ctx.__why;
  try {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    cdp.on('Network.requestWillBeSent', e => {
      if (!/^https?:\/\/resources\.mismo\.org\//.test(e.request.url)) return;
      const i = e.initiator || {}, f = (i.stack && i.stack.callFrames && i.stack.callFrames[0]) || {};
      ctx.__why.push(page.url().replace(/^https?:\/\/[^/]+/, '') + ': ' + e.type + ' via ' + i.type + (i.url ? ' ' + i.url.replace(/^https?:\/\/[^/]+/, '') + ':' + i.lineNumber : '') + (f.functionName != null ? ' in ' + (f.functionName || '(anonymous)') + ' line ' + f.lineNumber : ''));
    });
  } catch (e) {}
  /* the page safety list (CN-229): anything it blocks is noted here, and the checks fail on it */
  await page.addInitScript(() => {
    window.__cspBlocked = [];
    document.addEventListener('securitypolicyviolation', e => window.__cspBlocked.push(e.violatedDirective + ' ' + (e.blockedURI || 'inline')));
  });
  await page.goto(ORIGIN + url, { waitUntil: 'load' });
  await page.waitForTimeout(opts.wait || 3000);
  page.ctx = ctx;
  return page;
}
const P = (page, fn, arg) => page.evaluate(fn, arg);
/* Waits until fn() is true in the page. Never page.waitForFunction: after its first look it runs as eval inside the
   page, which the page safety list refuses (CN-229), so it failed whenever the portal took a moment. */
async function until(page, fn, timeout = 25000) {
  for (const end = Date.now() + timeout; !(await page.evaluate(fn));) {
    if (Date.now() > end) throw new Error('still waiting after ' + timeout / 1000 + ' seconds for: ' + fn);
    await page.waitForTimeout(200);
  }
}
const apps = page => P(page, () => { const d = window.__practice.file('applications').docs; return Object.keys(d).map(id => Object.assign({ id }, d[id])); });
const appBy = async (page, test) => (await apps(page)).find(test);

(async () => {
  await new Promise(r => server.listen(PORT, r));
  try {
    const r = await fetch('https://resources.mismo.org/assets/back.js');
    if (r.ok) BACK_JS = await r.text();
  } catch (e) {}
  try {
    const r = await fetch('https://resources.mismo.org/assets/holiday.js');
    if (r.ok) HOLIDAY_JS = await r.text();
  } catch (e) {}
  browser = await chromium.launch();
  if (CLOCK) {
    /* every page the checks open (and every reload) is moved by the same amount, so its clock agrees with this one;
       timers run as usual */
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async o => {
      const c = await newContext(o);
      await c.addInitScript(shift => {
        const RealDate = Date;
        class ShiftedDate extends RealDate {
          constructor(...a) { if (a.length) super(...a); else super(RealDate.now() + shift); }
          static now() { return RealDate.now() + shift; }
        }
        window.Date = ShiftedDate;
      }, SHIFT);
      return c;
    };
  }

  if (HAVE_PROS) {
    console.log('\nPrice list (Sponsorship-Prospectus/catalog.json)');
    const L = require('./catalog-lib');
    let cat = null;
    await check('the price list is readable and complete', async () => {
      cat = L.loadCatalog(PROS);
      expect(cat.tiers && cat.tiers.length === 5, 'expected 5 tiers, found ' + (cat.tiers || []).length);
      for (const t of cat.tiers) {
        expect(t.single > 0 && t.series > 0 && t.comps > 0, t.name + ' is missing a price or registration count');
        expect(Math.abs(t.series - t.single * 3 * 0.9) < 0.01, t.name + ' series price ' + t.series + ' is not three summits less 10% (' + t.single * 2.7 + ')');
      }
    });
    if (cat) {
      await check('all three prospectuses match the price list', async () => {
        const d = L.comparePages(PROS, cat);
        expect(!d.length, d.join('; ') + '. Run node apply-catalog.js to fix.');
      });
      await check('each prospectus shows exactly the contract wording it says it shows', async () => {
        const crypto = require('crypto');
        const norm = h => h.replace(/\s+/g, ' ').trim();
        const sha = h => crypto.createHash('sha256').update(norm(h)).digest('hex');
        const vf = path.join(PROS, 'contracts', 'versions.json');
        expect(fs.existsSync(vf), 'contracts/versions.json is missing');
        const versions = JSON.parse(fs.readFileSync(vf, 'utf8')).versions;
        for (const v of versions) {
          const f = path.join(PROS, 'contracts', v.file);
          expect(fs.existsSync(f), 'the saved wording for ' + v.version + ' (' + v.file + ') is missing');
          const t = fs.readFileSync(f, 'utf8'), m = /<div class="contract-terms"[^>]*>([\s\S]*?)\n<\/div>/.exec(t);
          expect(m && sha(m[1]) === v.sha256, 'the saved wording for ' + v.version + ' has been changed. A signed version must never change; save new wording as a new version');
        }
        for (const pg of L.PAGES) {
          const t = fs.readFileSync(path.join(PROS, pg.file), 'utf8');
          const m = /<div class="contract-box" data-contract-version="([^"]+)">([\s\S]*?)<\/div>/.exec(t);
          expect(m, pg.file + ': the contract box has no data-contract-version');
          const v = versions.find(x => x.version === m[1]);
          expect(v, pg.file + ' says it shows contract ' + m[1] + ', which is not in contracts/versions.json');
          expect(sha(m[2]) === v.sha256, pg.file + ': the contract wording differs from version ' + m[1] + '. If the contract changed, save it as a new version in contracts/ and point the page at it');
          expect(/contractVersion:/.test(t), pg.file + ' does not send the contract version with an application');
        }
      });
      await check('every prospectus is exactly what tools/build.py makes from the template', async () => {
        const os = require('os'), cp = require('child_process');
        const out = fs.mkdtempSync(path.join(os.tmpdir(), 'pros-'));
        cp.execFileSync('python3', [path.join(PROS, 'tools', 'build.py'), out], { stdio: 'pipe' });
        const conf = JSON.parse(fs.readFileSync(path.join(PROS, 'tools', 'prospectuses.json'), 'utf8'));
        const files = ['index.html'].concat(conf.pages.map(p => p.folder + '/index.html'), ['app/index.html']);
        const off = files.filter(f => !fs.existsSync(path.join(PROS, f)) || fs.readFileSync(path.join(PROS, f), 'utf8') !== fs.readFileSync(path.join(out, f), 'utf8'));
        expect(!off.length, off.join(', ') + ' differ from the build. Make the change in tools/template.html (or tools/prospectuses.json), run python3 tools/build.py, and publish what it writes');
      });
      await check('the portal matches the price list', async () => {
        const d = L.comparePortal(path.join(PORTAL, 'index.html'), cat);
        expect(!d.length, d.join('; ') + '. Run node apply-catalog.js to fix.');
      });
    }
  }

  console.log('\nMember 360 list (tools/member360-feed.js)');
  await require('./feed-check').run(check, expect);

  console.log('\nSponsorship Portal');
  const portal = await open('/sponsorship/?practice');
  /* A record opens inside its company's card now (November 21, 2026), and the card covers the page. A
     person closes it before working on the page behind; the checks do the same before any click on
     something that isn't in an open panel. */
  {
    const click0 = portal.click.bind(portal);
    portal.click = async (sel, opts) => {
      await portal.evaluate(sel => {
        const cp = document.getElementById('co-panel'); if (!cp || !cp.classList.contains('on')) return;
        let el = null; try { el = document.querySelector(sel); } catch (e) { return; }
        if (!el || el.closest('#co-panel, .drawer.on, #toast, .stagedrawer, .impdrawer')) return;
        ['d-close', 'bd-close', 'ld-close'].forEach(id => { const d = document.getElementById(id); const dr = d && d.closest('.drawer'); if (dr && dr.classList.contains('on')) { d.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } });
        const c = document.getElementById('co-close'); if (c && cp.classList.contains('on')) c.click();
      }, sel).catch(() => {});
      return click0(sel, opts);
    };
  }
  /* open a record the way a person does since the record pages were folded into the Pipeline
     (Nov 18, 2026): its Pipeline row (All, every type) opens its company, and the company's
     own row for it opens the record itself */
  const openRec = async id => {
    await P(portal, () => { ['d-close','ld-close','bd-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
    await portal.click('.tab[data-view="flow"]'); await portal.waitForTimeout(200);
    await portal.click('[data-fgroup="all"]');
    await portal.selectOption('#flow-owner', ''); await portal.fill('#flow-q', ''); await portal.waitForTimeout(150);
    /* the Pipeline shows one kind at a time (November 21, 2026): find the kind the record is */
    for (const k of ['summit', 'workgroup', 'other']) {
      await portal.click('[data-ftype="' + k + '"]'); await portal.waitForTimeout(150);
      if (await portal.isVisible('#flow-body tr[data-fid="' + id + '"]')) break;
    }
    await portal.click('#flow-body tr[data-fid="' + id + '"] td:first-child'); await portal.waitForTimeout(400);
    if (await portal.isVisible('#co-panel.on')) {
      const direct = '#co-panel [data-fid="' + id + '"][data-direct]';
      if (!(await portal.isVisible(direct))) { await portal.click('#co-panel [data-cotab="sponsorships"]'); await portal.waitForTimeout(250); }
      await portal.click(direct); await portal.waitForTimeout(300);
      /* the record now opens inside its company's card */
    }
  };

  await check('opens with no errors, in practice mode', async () => {
    expect(await P(portal, () => !!window.__practice && !!document.getElementById('practice-bar')), 'the practice bar is missing, so practice.js did not load');
    expect(!portal.errors.length, 'page errors: ' + portal.errors.join(' | '));
    expect(await P(portal, () => { const b = document.getElementById('conn-banner'); return !b || b.style.display === 'none' || !b.textContent.trim(); }),
      'a connection warning is showing: ' + await P(portal, () => document.getElementById('conn-banner').textContent));
  });

  await check('every section on the left opens without an error', async () => {
    const views = await P(portal, () => [...document.querySelectorAll('.tab[data-view]')].map(t => t.getAttribute('data-view')));
    expect(views.length >= 6, 'expected the left panel sections, found ' + views.length);
    for (const v of views) {
      await portal.click('.tab[data-view="' + v + '"]');
      await portal.waitForTimeout(250);
      const shown = await P(portal, v => { const s = document.getElementById('view-' + v); return !!s && s.offsetParent !== null && s.textContent.trim().length > 20; }, v);
      expect(shown, 'the "' + v + '" section did not show');
    }
    expect(!portal.errors.length, 'page errors while switching sections: ' + portal.errors.join(' | '));
    await portal.click('.tab[data-view="flow"]').catch(() => {});
  });

  await check('the page safety list (Content-Security-Policy) is in place and blocks nothing the portal uses (CN-229)', async () => {
    const src = fs.readFileSync(path.join(PORTAL, 'index.html'), 'utf8');
    const m = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(src);
    expect(m, 'index.html has no page safety list: put back the <meta http-equiv="Content-Security-Policy"> near the top of <head>');
    expect(m.index < src.search(/<script[\s>]/), 'the page safety list must come before the first <script>, or scripts above it run unchecked');
    const dir = {};
    m[1].split(';').forEach(d => { const w = d.trim().split(/\s+/); if (w[0]) dir[w[0]] = w.slice(1); });
    for (const d of ['default-src', 'script-src', 'connect-src', 'object-src', 'base-uri', 'form-action'])
      expect(dir[d], 'the page safety list has no ' + d);
    for (const d of ['default-src', 'script-src', 'connect-src'])
      expect(!dir[d].some(v => v === '*' || v === 'https:' || v === 'http:' || v === 'data:' || v === 'blob:'), d + ' lets the page reach anywhere (' + dir[d].join(' ') + '); list the exact places instead');
    expect(!dir['script-src'].includes("'unsafe-eval'"), "script-src must not allow 'unsafe-eval'");
    const relay = (/var RELAY_URL = "([^"]+)"/.exec(src) || [])[1];
    expect(relay && dir['connect-src'].includes(relay), 'connect-src does not list the save relay (' + relay + '), so nothing could load or save');
    expect(dir['connect-src'].some(v => /powerplatform\.com$/.test(v)), 'connect-src does not list the Availability flow (powerplatform.com), so the Sponsorship Requests list check would be blocked');
    const blocked = await P(portal, () => window.__cspBlocked || []);
    expect(!blocked.length, 'the page safety list blocked: ' + blocked.join(' | ') + '. Add the place to the list in index.html if the portal really needs it');
  });

  await check('an application from the prospectus inbox becomes a record on the right summit', async () => {
    const a = await appBy(portal, x => x.prospectusRef === 'MS27-T0006');
    expect(a, 'the Spring application waiting in the inbox (MS27-T0006) was not turned into a record');
    expect(a.event === 'Spring 2027', 'it was filed under "' + a.event + '", not Spring 2027');
    expect(a.status === 'Submitted', 'its status is ' + a.status);
    expect(Number(a.amountDue) === 5000, 'amount due is ' + a.amountDue + ', expected 5000');
    expect(a.day === 'Wednesday', 'day is ' + a.day);
    const all = await apps(portal);
    expect(new Set(all.map(x => x.appNo)).size === all.length, 'two records share an application number');
    /* several applications arriving together are each taken exactly once */
    const nos = all.map(x => +String(x.appNo).replace(/\D/g, '')).sort((a, b) => a - b);
    expect(nos.every((n, i) => !i || n === nos[i - 1] + 1), 'application numbers skip (' + nos.join(', ') + '), so something was taken twice');
    const log = (await P(portal, () => window.__practice.file('log').entries)).filter(e => /received from the online prospectus/.test(e.text || e.what || JSON.stringify(e)));
    expect(log.length === 3, log.length + ' "received from the online prospectus" entries for 3 applications');
  });

  await check('a custom package can set the day at each summit, and the list hears about it', async () => {
    await openRec('app-t-custom');
    await portal.waitForTimeout(500);
    expect(await portal.isVisible('#x-cday-Spring') && await portal.isVisible('#x-cday-Fall'), 'no Day choice on the Spring and Fall lines');
    expect(!(await portal.isVisible('#x-cday-Winter')), 'a Day choice shows for the Livestream, which has no days');
    await portal.selectOption('#x-cday-Spring', 'Tuesday');
    await portal.selectOption('#x-cday-Fall', 'Tuesday');
    await portal.click('#d-save');
    await portal.waitForTimeout(2500);
    const a = await appBy(portal, x => x.id === 'app-t-custom');
    const days = (a.custom || []).map(l => l.s + ':' + (l.day || '-')).join(' ');
    expect(days === 'Winter:- Spring:Tuesday Fall:Tuesday', 'the lines saved as ' + days);
    const row = (await P(portal, () => window.__practice.list())).find(r => r.reference === 'MS27-T0010');
    const lines = JSON.parse((row && row.lines) || '[]');
    expect(lines.filter(l => l.day === 'Tuesday').map(l => l.s).join(',') === 'Spring,Fall', 'the list was told: ' + (row && row.lines));
    await portal.click('#d-close').catch(() => {});
    await portal.waitForTimeout(300);
  });

  await check('each application records which contract wording it agreed to, and prints a signed copy', async () => {
    const a = await appBy(portal, x => x.prospectusRef === 'MS27-T0006');
    if (HAVE_PROS) expect(a.contractVersion === '2027-v1', 'the contract version recorded is "' + a.contractVersion + '"');
    expect(a.acceptanceTitle === 'VP Marketing', 'the signer\'s title was not kept ("' + a.acceptanceTitle + '")');
    if (!HAVE_PROS) return;
    await openRec(a.id);
    await portal.waitForTimeout(400);
    const line = await P(portal, () => (document.querySelector('#drawer .contractline') || {}).textContent || '');
    expect(/Version 2027-v1/.test(line), 'the record does not show the contract version: "' + line + '"');
    const [pop] = await Promise.all([portal.waitForEvent('popup'), portal.click('#x-print-contract')]);
    await pop.waitForTimeout(1200);
    const txt = await pop.evaluate(() => document.body.innerText);
    expect(/Litware Analytics/.test(txt) && /Gray Test, VP Marketing/.test(txt), 'the signed copy is missing the sponsor or signer');
    expect(/Cancellation and Force Majeure/.test(txt) && /Version|2027-v1/.test(txt), 'the signed copy is missing the contract terms');
    const sig = await pop.evaluate(() => (document.querySelector('.sig') || {}).innerText || '');
    expect(/Signature/i.test(sig) && /Gray Test/.test(sig) && /VP Marketing/.test(sig), 'the signed copy has no signature block at the end: "' + sig.slice(0, 120) + '"');
    await pop.close();
    await portal.click('#d-cancel').catch(() => {}); await P(portal, () => { const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); });
    await portal.click('#d-close').catch(() => {});
    await portal.waitForTimeout(300);
  });

  await check('the price comes from the price list, not from the sponsor\'s page', async () => {
    const ok = await appBy(portal, x => x.prospectusRef === 'MS27-T0006');
    expect(!ok.priceFlag, 'a correctly priced application was flagged: ' + ok.priceFlag);
    const t = await appBy(portal, x => x.prospectusRef === 'MS27-T0007');
    expect(t, 'the $5 test application was not taken in');
    expect(Number(t.amountDue) === 40500, 'a page that sent $5 for Platinum Series left the amount due at ' + t.amountDue);
    expect(Number(t.priceSent) === 5 && /40,500/.test(t.priceFlag || ''), 'the $5 was not flagged (' + t.priceFlag + ')');
    const g = await appBy(portal, x => x.prospectusRef === 'MS27-T0008');
    expect(/PLATINUM opportunity/.test(g.priceFlag || ''), 'a Platinum opportunity sold as Gold was not flagged (' + g.priceFlag + ')');
    await openRec(t.id);
    await portal.waitForTimeout(400);
    const warn = await P(portal, () => (document.querySelector('#drawer .dnote.warn') || {}).textContent || '');
    expect(/Check the price before approving/.test(warn) && /\$5\b/.test(warn), 'the record does not warn about the price: "' + warn + '"');
    await portal.click('#d-cancel').catch(() => {}); await P(portal, () => { const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); });
    await portal.click('#d-close').catch(() => {});
    await portal.waitForTimeout(300);
  });

  await check('likely spam is held for review, not made into a record', async () => {
    const all = await apps(portal);
    expect(!all.some(a => /MS27-T0009|MS27-T0011/.test(a.prospectusRef || '')), 'a spam application was made into a record');
    const banner = await P(portal, () => { const b = document.getElementById('held-banner'); return b && b.style.display !== 'none' ? b.textContent : ''; });
    expect(/2 applications look like spam/.test(banner) && /hidden spam box/.test(banner) && /2 seconds/.test(banner), 'the held list is not showing them: "' + banner.slice(0, 200) + '"');
    await portal.click('[data-held-take="ms27-t0011"]');
    await portal.waitForTimeout(1500);
    await portal.click('[data-held-drop="ms27-t0009"]');
    await portal.waitForTimeout(1500);
    const kept = await appBy(portal, x => x.prospectusRef === 'MS27-T0011');
    expect(kept && kept.status === 'Submitted', 'Take It In did not put it on the Pipeline');
    const taken = await P(portal, () => window.__practice.file('inbox-taken').docs);
    expect(taken['ms27-t0009'] && taken['ms27-t0009'].dismissed && taken['ms27-t0011'].released, 'the choices were not saved: ' + JSON.stringify(taken).slice(0, 200));
    expect(await P(portal, () => document.getElementById('held-banner').style.display === 'none'), 'the held list did not clear');
  });

  await check('a payment in MISMO Money marks the record Paid and sends the Payment Made email once', async () => {
    const a = await appBy(portal, x => x.appNo === 'AN90005');
    expect(a.status === 'Paid', 'Adatum Credit is still ' + a.status);
    expect(Number(a.amountPaid) === 10000, 'amount paid is ' + a.amountPaid);
    const sent = await P(portal, () => window.__practice.sent());
    const paid = sent.filter(x => x.emailKind === 'paid' && x.appNo === 'AN90005');
    expect(paid.length === 1, paid.length + ' Payment Made emails went out for it');
    const row = (await P(portal, () => window.__practice.list())).find(r => r.reference === 'MS27-T0005');
    expect(row && row.status === 'Paid', 'the Sponsorship Requests list row says ' + (row && row.status));
    const n = (await P(portal, () => window.__practice.sent())).filter(x => x.emailKind === 'paid').length;
    await portal.reload(); await portal.waitForTimeout(3000);
    const n2 = (await P(portal, () => window.__practice.sent())).filter(x => x.emailKind === 'paid').length;
    expect(n2 === n, 'opening the portal again sent the Payment Made email again');
    /* Dec 9, 2026: a tab left in the background since before the payment came back with its old copy (FICO not yet
       Paid), marked it Paid again and sent a second Payment Made email, hours after the first. Here the record is put
       back to Pending Payment, as that old copy had it: the payment is applied again, but no second email goes. */
    await P(portal, () => window.__practice.write('applications', d => { const r = d.docs['app-t-pay'] || Object.values(d.docs).find(x => x.appNo === 'AN90005'); r.status = 'Pending Payment'; }));
    /* hours later, as on Dec 9 (the old one-hour look-back missed it) */
    await P(portal, () => window.__practice.write('outbox', d => { Object.values(d.docs || {}).forEach(o => { if (o.kind === 'paid') o.queuedAt = new Date(Date.now() - 8 * 3600000).toISOString(); }); }));
    await portal.reload(); await portal.waitForTimeout(4000);
    const back = await appBy(portal, x => x.appNo === 'AN90005');
    const n3 = (await P(portal, () => window.__practice.sent())).filter(x => x.emailKind === 'paid' && x.appNo === 'AN90005').length;
    expect(back.status === 'Paid', 'the payment was not applied again (' + back.status + ')');
    expect(n3 === 1, 'a second Payment Made email went out for the same sponsorship (' + n3 + ')');
  });

  await check('approving keeps a change someone else saved a moment earlier', async () => {
    await openRec('app-t-new');
    await portal.waitForTimeout(500);
    /* while the record is open here, someone else saves a note and a new email on it */
    await P(portal, () => window.__practice.write('applications', d => {
      d.docs['app-t-new'].comments = 'Practice record. Changed by someone else.';
      d.docs['app-t-new'].contactEmail = 'drew.new@example.org';
    }));
    await portal.fill('#x-statusNotes', 'Approved in the automated check');
    await portal.click('#drawer button:has-text("Approved")');
    await portal.waitForTimeout(300);
    if (await portal.isVisible('#d-save')) await portal.click('#d-save');
    await portal.waitForTimeout(2500);
    const a = await appBy(portal, x => x.id === 'app-t-new');
    expect(a.status === 'Approved', 'status is ' + a.status);
    expect(a.statusNotes === 'Approved in the automated check', 'this screen\'s note was not saved');
    expect(/someone else/.test(a.comments || ''), 'the other person\'s comment was overwritten');
    expect(a.contactEmail === 'drew.new@example.org', 'the other person\'s email change was overwritten');
    const row = (await P(portal, () => window.__practice.list())).find(r => r.reference === 'MS27-T0004');
    expect(row && row.status === 'Approved', 'the list row was not updated to Approved (' + (row && row.status) + ')');
    const invoice = (await P(portal, () => window.__practice.sent())).filter(x => x.emailKind === 'invoice' && x.appNo === 'AN90004');
    expect(invoice.length === 1, invoice.length + ' invoice requests went to Bernie');
  });

  await check('the Sponsorship Requests list is checked against the records and put right', async () => {
    if (!HAVE_PROS) return;   // it reads the Availability flow's address from the prospectus
    await P(portal, () => { const c = document.getElementById('d-close'); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } });
    await portal.waitForTimeout(300);
    await portal.click('.tab[data-view="stock"]');
    await until(portal, () => !/Checking the Sponsorship Requests list/.test(document.getElementById('stock-body').textContent), 25000).catch(() => {});
    let note = await P(portal, () => (document.getElementById('view-stock') || document.body).textContent);
    expect(/Sponsorship Requests list matches these records/.test(note), 'the list check did not say the list matches: ' + (note.match(/Sponsorship Requests list[^.]*\./) || ['(nothing)'])[0]);
    /* a missed flow run: Fabrikam's row is lost and a stray sold slot appears */
    await P(portal, () => window.__practice.setList(list => {
      const i = list.findIndex(r => r.reference === 'MS27-T0003'); list.splice(i, 1);
      list.push({ reference: 'MS27-STRAY', program: 'Fall Summit', tier: 'Silver', opportunity: 'Banner Sponsor', day: null, status: 'Approved', lines: null });
    }));
    await portal.reload(); await portal.waitForTimeout(13000);
    await P(portal, () => { const c = document.getElementById('d-close'); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } });
    await portal.click('.tab[data-view="stock"]');
    await until(portal, () => !/Checking the Sponsorship Requests list/.test(document.getElementById('stock-body').textContent), 25000).catch(() => {});
    await portal.waitForTimeout(2000);
    note = await P(portal, () => (document.getElementById('view-stock') || document.body).textContent);
    /* CN-120: a check that runs on its own reports on System Health, not on Inventory */
    expect(!/doesn.t match these records|couldn.t be checked|Availability flow/.test(note), 'Inventory still shows the list check\'s problem: ' + (note.match(/Sponsorship Requests list[\s\S]{0,200}/) || ['(nothing)'])[0]);
    await portal.click('.tab[data-view="health"]'); await portal.waitForTimeout(300);
    await portal.click('#hl-now'); await until(portal, () => !document.getElementById('hl-now').disabled, 20000);
    note = await P(portal, () => document.getElementById('hl-feeds').innerText);
    expect(/Sponsorship Requests List/.test(note) && /Warning:/.test(note) && /Fabrikam Title/.test(note) && /Banner Sponsor/.test(note) && /What fixes it/.test(note), 'the mismatch is not on System Health: ' + (note.match(/Sponsorship Requests List[\s\S]{0,400}/) || ['(nothing)'])[0]);
    const row = (await P(portal, () => window.__practice.list())).find(r => r.reference === 'MS27-T0003');
    expect(row && row.status === 'Approved', 'Fabrikam was not sent to the list again');
    await portal.click('.tab[data-view="flow"]').catch(() => {});
  });

  await check('the activity log keeps everything, in monthly files, and shows on each record', async () => {
    const month = 'log-' + new Date().toISOString().slice(0, 7);
    /* someone else's entry saved a moment ago must survive this screen's next one */
    await P(portal, () => window.__practice.write('log', d => { d.entries.unshift({ at: new Date().toISOString(), appNo: 'AN90001', what: 'note from another screen', who: 'Someone Else' }); }));
    await P(portal, () => { const c = document.getElementById('d-close'); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } });
    await openRec('app-t-spring');
    await portal.waitForTimeout(400);
    await portal.click('#drawer button:has-text("Pending")').catch(() => {});
    await portal.fill('#x-statusNotes', 'History check');
    await portal.click('#d-save');
    await portal.waitForTimeout(2500);
    const main = await P(portal, () => window.__practice.file('log').entries);
    expect(main.some(e => e.what === 'note from another screen'), 'another screen\'s log entry was wiped out');
    const mf = await P(portal, m => window.__practice.file(m), month);
    expect(mf && mf.entries && mf.entries.length >= main.filter(e => String(e.at).slice(0, 7) === month.slice(4)).length - 1,
      'this month\'s history file is missing or short (' + (mf && mf.entries ? mf.entries.length : 'none') + ')');
    const old = await P(portal, () => window.__practice.file('log-' + new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 7)));
    expect(old && old.entries.some(e => e.appNo === 'AN90001'), 'last month\'s entries were not swept into their month\'s file');
    await P(portal, () => { const c = document.getElementById('d-close'); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } });
    await openRec('app-t-paid');
    await portal.waitForTimeout(400);
    await portal.click('#x-fullhist');
    await portal.waitForTimeout(1500);
    const hist = await P(portal, () => document.getElementById('x-hist').textContent);
    expect(/marked Paid from MISMO Money/.test(hist) && /note from another screen/.test(hist) && /monthly history files/.test(hist), 'the full history does not show: "' + hist.slice(0, 200) + '"');
    await P(portal, () => { const c = document.getElementById('d-close'); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } });
  });

  await check('every approved sponsor has a benefits checklist with owners and due dates', async () => {
    await P(portal, () => { const c = document.getElementById('d-close'); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } });
    await portal.click('.tab[data-view="benefits"]');
    await portal.waitForTimeout(500);
    await portal.selectOption('#ben-summit', 'Winter 2027');
    await portal.waitForTimeout(300);
    const body = await P(portal, () => document.getElementById('ben-body').textContent);
    expect(/Northwind Lending/.test(body) && /Contoso Mortgage/.test(body) && /Dedicated LinkedIn recognition post/.test(body), 'the Winter checklist is missing sponsors or items');
    expect(!/Proseware Price Test/.test(body), 'a sponsorship still waiting for approval has a checklist');
    expect(/6 complimentary registrations: comp code sent[\s\S]*?Done \(comp code on the record\)/.test(body), 'registrations did not tick themselves from the comp code');
    /* the logo is never a to-do while the website shows it; only a name with no logo file is */
    expect(/Logo on the website[\s\S]*?Done \(on the website with its logo\)/.test(body), 'a logo already on the website is not ticked from the website list');
    expect(/Logo file for the website/.test(body), 'a sponsor the website shows without a logo is not listed as needing its logo file');
    const todo = await P(portal, () => { const h = document.getElementById('ben-todo-head'); const t = h && h.nextElementSibling; return t ? t.textContent : ''; });
    expect(!/Logo on the website/.test(todo), 'a logo the website handles is still on the To Do list');
    expect(/Contoso Mortgage\s*Logo file for the website/.test(todo), 'the missing logo file is not on the To Do list');
    /* the agenda ticks itself from Summit HQ: Northwind by its person record, Contoso by the sponsor card's mark */
    /* the agenda is never a to-do (the website adds sponsors to it); it shows Summit HQ's mark where there is one */
    expect(!/On the summit agenda/.test(todo), 'the agenda is on the To Do list, but the website adds sponsors to it automatically');
    expect(/Done \(on the agenda in Summit HQ\)/.test(body), 'the agenda did not show Summit HQ\'s mark');
    /* the weekly registration list is sent by a flow, and To Do only holds what is due in the next 45 days */
    expect(!/Weekly registration list/.test(todo), 'the weekly registration list (sent by a flow) is on the To Do list');
    const late = await P(portal, () => { const lim = new Date(); lim.setDate(lim.getDate() + 45); const h = document.getElementById('ben-todo-head'); const t = h && h.nextElementSibling;
      return t ? [...t.querySelectorAll('tbody tr')].map(r => r.querySelector('td').textContent).filter(d => new Date(d) > lim) : []; });
    expect(!late.length, 'To Do has items due more than 45 days out: ' + late.join(', '));
    expect(!/Rosalyn/.test(body), 'Rosalyn is listed in the portal (she works from Summit HQ only)');
    /* someone else ticks the LinkedIn post while this screen ticks the opportunity: both stay (the Mic'd Up
       invitation ticks itself from MISMO Media now, November 21, 2026) */
    await P(portal, () => window.__practice.write('applications', d => { d.docs['app-t-paid']['bf:Winter 2027:linkedin'] = { done: '2026-11-07', by: 'Someone Else' }; }));
    const unfold = () => P(portal, () => document.querySelectorAll('#ben-body details').forEach(d => { d.open = true; }));
    await unfold();
    await portal.click('[data-ben-done="bf:Winter 2027:opp"][data-ben-id="app-t-paid"]');
    await portal.waitForTimeout(2000);
    await unfold();
    await portal.selectOption('[data-ben-owner="bf:Winter 2027:chair"][data-ben-id="app-t-paid"]', 'Amy Moses');
    await portal.waitForTimeout(2000);
    const a = await appBy(portal, x => x.id === 'app-t-paid');
    expect(a['bf:Winter 2027:opp'] && a['bf:Winter 2027:opp'].done, 'Done was not saved');
    expect(a['bf:Winter 2027:linkedin'] && a['bf:Winter 2027:linkedin'].by === 'Someone Else', 'another person\'s tick was overwritten');
    expect(a['bf:Winter 2027:chair'] && a['bf:Winter 2027:chair'].owner === 'Amy Moses', 'the owner change was not saved');
    await portal.click('.tab[data-view="flow"]').catch(() => {});
  });

  /* ---- one Pipeline, Other Sponsorships, the mismosponsor@ mailbox (November 18, 2026) ---- */
  const fileOf = name => P(portal, n => window.__practice.file(n), name);
  /* a save that doesn't land says so, and no email goes about it (Guidehouse, November 20, 2026) */
  await check('an approval that fails to save says Not Saved, sends no email, and shows what is saved', async () => {
    const before = (await fileOf('applications')).docs['app-ms27-t0008'];
    const ob0 = Object.keys((await fileOf('outbox') || {docs: {}}).docs || {}).length;
    await openRec('app-ms27-t0008'); await portal.waitForTimeout(300);
    await P(portal, () => window.__practice.failNext('applications', 1));
    await portal.click('#drawer [data-setstatus="Approved"]'); await portal.waitForTimeout(4000);
    const after = (await fileOf('applications')).docs['app-ms27-t0008'];
    expect(after.status === before.status, 'the failed save changed the record anyway: ' + after.status);
    const ob1 = Object.keys((await fileOf('outbox') || {docs: {}}).docs || {}).length;
    expect(ob1 === ob0, 'an email was queued for an approval that did not save');
    const tst = await P(portal, () => document.getElementById('toast').innerText);
    expect(/NOT saved/i.test(tst), 'no Not Saved message: ' + tst.slice(0, 200));
    const local = await P(portal, () => document.getElementById('d-msg').textContent);
    expect(/Not saved/.test(local), 'the panel does not say Not saved: ' + local);
    await P(portal, () => window.__practice.failNext('applications', 0));
    await portal.waitForTimeout(1500);
    const hl = Object.entries(((await fileOf('health')) || {docs: {}}).docs || {}).filter(([k, v]) => k !== 'main' && v && v.msg);
    expect(hl.some(([k, v]) => /applications/.test(v.msg)), 'the failed save is not kept for System Health: ' + JSON.stringify(hl).slice(0, 200));
    await P(portal, () => { document.getElementById('d-close').click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); });
  });
  /* GitHub's hourly limit (CN-117, November 29, 2026): a save that meets it is kept and sent after */
  await check('a save that hits GitHub\'s hourly limit (429) is kept on screen and saved after the pause', async () => {
    const before = (await fileOf('applications')).docs['app-ms27-t0008'];
    expect(before.status !== 'Approved', 'the practice record is already Approved');
    await openRec('app-ms27-t0008'); await portal.waitForTimeout(300);
    await P(portal, () => { document.getElementById('toast').innerText = ''; window.__practice.rateLimitNext('applications', 1, 'PUT', 3); });
    await portal.click('#drawer [data-setstatus="Approved"]'); await portal.waitForTimeout(2500);
    const mid = (await fileOf('applications')).docs['app-ms27-t0008'];
    expect(mid.status === before.status, 'the save went through during the pause');
    const line = await P(portal, () => { const e = document.getElementById('rl-line'); return e && e.style.display !== 'none' ? e.textContent : ''; });
    expect(/will save shortly/.test(line), 'no quiet line saying the change will save shortly: ' + line);
    expect(!/GitHub|limit|relay|flow/i.test(line), 'the quiet line names a system (CN-120): ' + line);
    let tst = await P(portal, () => document.getElementById('toast').innerText);
    expect(!/NOT saved/i.test(tst), 'the change was reported as not saved: ' + tst.slice(0, 200));
    let after = null;
    for (let i = 0; i < 30; i++) {
      await portal.waitForTimeout(1000);
      after = (await fileOf('applications')).docs['app-ms27-t0008'];
      if (after.status === 'Approved') break;
    }
    expect(after.status === 'Approved', 'the change was not saved after the pause (status ' + after.status + ')');
    await portal.waitForTimeout(500);
    const gone = await P(portal, () => { const e = document.getElementById('rl-line'); return !e || e.style.display === 'none'; });
    expect(gone, 'the quiet line is still showing after the save');
    /* CN-120: the pause itself is a Warning on System Health */
    const rows = await P(portal, () => window.__health.check().then(r => (r || []).map(x => ({key: x.key, level: x.level, note: x.note, fix: x.fix}))));
    const rl = rows.find(r => r.key === 'rate-limit');
    expect(rl && rl.level === 'warn' && rl.fix, 'GitHub\'s hourly limit is not a Warning line on System Health: ' + JSON.stringify(rl));
    tst = await P(portal, () => document.getElementById('toast').innerText);
    expect(!/NOT saved/i.test(tst), 'the change was reported as not saved: ' + tst.slice(0, 200));
    await P(portal, () => { document.getElementById('d-close').click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); });
  });
  await check('the portal does not re-read its files every 20 seconds (CN-117)', async () => {
    const g0 = await P(portal, () => window.__practice.gets());
    /* 45 seconds: the old 20-second re-reads read every file twice or more; now each is read at most once */
    await portal.waitForTimeout(45000);
    const g1 = await P(portal, () => window.__practice.gets());
    const more = Object.keys(g1).filter(n => (g1[n] || 0) - (g0[n] || 0) > 1);
    expect(!more.length, 'files read more than once in 45 seconds: ' + more.join(', '));
    const src = fs.readFileSync(path.join(PORTAL, 'index.html'), 'utf8');
    expect(/BUSY_MS = 2 \* 60000, BUSY_IDLE_MS = 3 \* 60000, QUIET_MS = 15 \* 60000/.test(src), 'the re-read timings (2, 3 and 15 minutes) have changed');
    expect(!/setInterval\(load(Desk|Media)Feed/.test(src), 'another system\'s feed is re-read on its own timer again (it must skip hidden tabs and the pause)');
  });
  const toTodo = async () => {
    await P(portal, () => { ['d-close','bd-close','ld-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
    await portal.click('.tab[data-view="todo"]'); await portal.waitForTimeout(300);
  };
  const toFlow = async () => {
    await P(portal, () => { ['d-close','bd-close','ld-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
    await portal.click('.tab[data-view="flow"]'); await portal.waitForTimeout(300);
  };
  await check('the Pipeline lists every kind of sponsorship, from lead to paid', async () => {
    await toFlow();
    await portal.click('[data-fgroup="all"]'); await portal.waitForTimeout(200);
    let body = '';
    for (const k of ['summit', 'workgroup', 'other']) { await portal.click('[data-ftype="' + k + '"]'); await portal.waitForTimeout(150); body += await P(portal, () => document.getElementById('flow-body').innerText); }
    expect(await P(portal, () => document.querySelector('[data-ftype="summit"]').getAttribute('aria-pressed') !== null), 'the Pipeline has no Summit button');
    for (const co of ['Wingtip Servicing', 'Litware Group', 'Fourth Coffee Test', 'Proseware Group Test', 'Contoso Mortgage'])
      expect(body.indexOf(co) >= 0, co + ' is missing from the Pipeline');
    expect(/Fourth Coffee Test[\s\S]*?AI Webinar Series/.test(body), 'the AI webinar sponsorship is not shown as its type');
    await portal.click('[data-ftype="other"]'); await portal.click('[data-fgroup="hold"]'); await portal.waitForTimeout(200);
    let hold = ''; for (const k of ['summit', 'workgroup', 'other']) { await portal.click('[data-ftype="' + k + '"]'); await portal.waitForTimeout(120); hold += await P(portal, () => document.getElementById('flow-body').innerText); }
    const hold0 = await P(portal, () => document.getElementById('flow-body').innerText);
    expect(/Margie's Travel Test/.test(hold), 'a prospect saved under an old stage name ("Not Now — Follow Up") is not under Hold');
    await portal.click('[data-fgroup="open"]'); await portal.click('[data-ftype="workgroup"]'); await portal.waitForTimeout(200);
    const types = await P(portal, () => [...document.querySelectorAll('#flow-body tr td:nth-child(2)')].map(td => td.textContent.trim()));
    expect(types.length && types.every(t => t === 'Workgroup'), 'the Workgroup filter shows other types: ' + types.join(', '));
    await portal.click('[data-ftype="summit"]');
  });
  await check('every Pipeline number lists what makes it up, and Due Now stays short', async () => {
    await toFlow();
    await portal.click('[data-fdrill="open"]'); await portal.waitForTimeout(250);
    const said = await P(portal, () => +document.querySelector('[data-fdrill="open"]').textContent);
    const rows = await P(portal, () => document.querySelectorAll('#flow-drill tbody tr').length);
    expect(said > 0 && rows === said, 'the open count says ' + said + ' but the list under it has ' + rows);
    await portal.click('[data-fdrill="worth"]'); await portal.waitForTimeout(250);
    const worth = await P(portal, () => ({said: document.querySelector('[data-fdrill="worth"]').textContent, foot: (document.querySelector('#flow-drill tfoot') || {}).innerText || ''}));
    expect(worth.foot.indexOf(worth.said) >= 0, 'the amounts listed do not add up to ' + worth.said + ': ' + worth.foot);
    await portal.click('[data-fdrill="stage:Contacted"]'); await portal.waitForTimeout(250);
    const st = await P(portal, () => [...document.querySelectorAll('#flow-drill tbody tr td:nth-child(4)')].map(td => td.textContent.trim()));
    expect(st.length && st.every(x => x === 'Contacted'), 'the Contacted list shows other stages: ' + st.join(', '));
    await portal.click('#flow-drill [data-fdrill=""]'); await portal.waitForTimeout(200);
    expect(await P(portal, () => document.getElementById('flow-drill').hidden), 'Close did not put the list away');
    const dueRows = await P(portal, () => document.querySelectorAll('#flow-due .fbrow').length);
    expect(dueRows <= 4, 'Due Now shows ' + dueRows + ' rows (it keeps to four, with See All for the rest)');
    /* the record pages are back as their own pages (November 21, 2026) */
    expect(await P(portal, () => document.querySelectorAll('.tab[data-view="pipeline"], .tab[data-view="workgroup"], .tab[data-view="other"]').length === 3),
      'Summit, Workgroup and Other Sponsorships do not all have a tab');
    /* Prospects is part of the Pipeline (Amy, November 24, 2026) */
    expect(!(await P(portal, () => !!document.querySelector('.tab[data-view="plist"]'))), 'Prospects still has its own tab');
    expect(await portal.isVisible('[data-fdrill="todo"]'), 'applications waiting on a next step are not counted on the Pipeline');
    await portal.click('[data-fdrill="todo"]'); await portal.waitForTimeout(250);
    const todo = await P(portal, () => document.getElementById('flow-drill').innerText);
    expect(/Review and Approve|Raise the Invoice|Raise the invoice/.test(todo), 'the waiting list does not say what each is waiting on: ' + todo.slice(0, 200));
    await portal.click('#flow-drill [data-fdrill=""]');
  });
  await check('Bernie\'s Registration Desk entries (Summit HQ) are applied to the records', async () => {
    const docs = (await fileOf('applications')).docs;
    const d = docs['app-t-desk'];
    expect(d.invoiceNumber === '991234' && d.status === 'Pending Payment', 'the order ID was not applied, or did not move it to Pending Payment: ' + d.invoiceNumber + ' / ' + d.status);
    expect(d.compCode === 'COHO27' && Number(d.numComps) === 4, 'the comp code was not applied: ' + d.compCode + ' (' + d.numComps + ')');
    expect(d['bf:Fall 2027:comps'] && d['bf:Fall 2027:comps'].done && d['bf:Fall 2027:comps'].by === 'Bernardo Jordan', 'the comp code email did not tick the comps benefit');
    expect(d.deskAppliedAt, 'the record does not keep when the Desk was applied');
    /* matched on the application number, two follow-ups, counted once each */
    const c = docs['app-t-series'];
    const today = await P(portal, () => { const x = new Date(); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); });
    expect(Number(c.followUpCount) === 2 && c.lastFollowUpDate === today && (c.deskChases || []).length === 2, 'the follow-ups were not counted: ' + c.followUpCount + ', last ' + c.lastFollowUpDate);
    /* a payment MISMO Money never sees, marked paid on the Desk, with the usual Payment Made email */
    expect(c.status === 'Paid' && c.paymentReceivedDate && Number(c.amountPaid) > 0, 'the Desk\'s paid date did not mark it Paid: ' + c.status);
    const ob = Object.values((await fileOf('outbox')).docs);
    expect(ob.some(o => o.kind === 'paid' && o.appNo === 'AN90002'), 'no Payment Made email was queued for the payment from the Desk');
    /* an older Desk entry never overwrites the record */
    expect(docs['app-t-paid'].invoiceNumber === '990101', 'an older Desk entry overwrote the order ID');
    const log = await P(portal, () => window.__practice.file('log').entries);
    expect(log.some(e => e.appNo === 'AN90007' && /From the Registration Desk: order 991234/.test(e.what) && /COHO27/.test(e.what)), 'the record\'s history does not say what came from the Desk');
    /* opening again applies nothing twice */
    await portal.reload({ waitUntil: 'load' }); await portal.waitForTimeout(4000);
    const again = (await fileOf('applications')).docs['app-t-series'];
    expect(Number(again.followUpCount) === 2, 'a follow-up was counted twice after reopening: ' + again.followUpCount);
    const n = (await P(portal, () => window.__practice.file('log').entries)).filter(e => e.appNo === 'AN90007' && /Registration Desk/.test(e.what)).length;
    expect(n === 1, 'the Desk entry was applied ' + n + ' times');
  });
  await check('a prospect\'s stage changes on its company card, not in the list', async () => {
    await toFlow();
    expect(!(await P(portal, () => !!document.querySelector('#flow-body select[data-flowstage], #pl-rows select[data-flowstage]'))), 'a list still has a stage picker in the row');
    await openRec('lead-t-1');
    if (await portal.isVisible('#cp-dockback')) { await portal.click('#cp-dockback'); await portal.waitForTimeout(400); }
    if (!(await portal.isVisible('#co-panel select[data-flowstage="lead-t-1"]'))) { await portal.click('#co-panel [data-cotab="overview"]'); await portal.waitForTimeout(300); }
    await portal.selectOption('#co-panel select[data-flowstage="lead-t-1"]', 'Meeting Scheduled');
    await portal.waitForTimeout(1500);
    const l = (await fileOf('leads')).docs['lead-t-1'];
    expect(l.status === 'Meeting Scheduled', 'the stage was not saved: ' + l.status);
    expect((l.history || []).some(h => /Contacted → Meeting Scheduled/.test(h.text)), 'the stage change is not in its notes');
    await P(portal, () => { const c = document.getElementById('co-close'); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } });
  });
  await check('the AI Webinar Series moved into Other Sponsorships, keeping its split', async () => {
    const o = (await fileOf('others')).docs['wb-t-1'], w = (await fileOf('webinars')).docs['wb-t-1'];
    expect(o && o.otype === 'ai-webinar' && o.no === 'WB90001', 'the webinar record was not copied into others.json');
    expect(w && !w.otype, 'webinars.json was changed; it is kept as it was');
    await openRec('wb-t-1');
    const row = await P(portal, () => document.querySelector('#flow-body tr[data-fid="wb-t-1"]').innerText);
    expect(/AI Webinar Series/.test(row), 'the Pipeline row does not show the type: ' + row);
    const rec = await P(portal, () => document.getElementById('bill-drawer').innerText);
    expect(/\$2,000/.test(rec), 'the record does not show MISMO\'s half');
  });
  await check('a new sponsorship type can be added and used', async () => {
    await toFlow();
    await portal.selectOption('#flow-newkind', 'newtype'); await portal.waitForTimeout(200);
    await portal.fill('#ot-name', 'Bootcamp Test');
    await portal.fill('#ot-detail', 'Bootcamp');
    await portal.click('#ot-save'); await portal.waitForTimeout(1200);
    const st = (await fileOf('settings')) || {docs:{}};
    const types = ((st.docs.main || {}).otherTypes || []).map(t => t.key);
    expect(types.indexOf('bootcamp-test') >= 0, 'the type was not saved: ' + types.join(', '));
    await portal.selectOption('#flow-newkind', 'other:bootcamp-test'); await portal.waitForTimeout(400);
    const sel = await P(portal, () => document.getElementById('bx-otype').value);
    expect(sel === 'bootcamp-test', 'a new sponsorship does not start as the type being looked at: ' + sel);
    await P(portal, () => { document.getElementById('bd-close').click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); });
    await toFlow();
    const btns = await P(portal, () => document.getElementById('flow-newkind').innerText + ' | ' + document.getElementById('flow-types').innerText);
    expect(/Bootcamp Test/.test(btns) && /Other/.test(btns), 'the new type is not offered on the Pipeline: ' + btns);
  });
  await check('Publish on MyMISMO boxes on the Prospectuses tab save to the settings', async () => {
    await P(portal, () => { ['d-close','bd-close','ld-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
    await portal.click('.tab[data-view="prospectus"]'); await portal.waitForTimeout(300);
    const boxes = await P(portal, () => [...document.querySelectorAll('#view-prospectus [data-mymismo]')].map(b => b.getAttribute('data-mymismo') + '=' + b.checked).join(','));
    expect(boxes === 'series-winter=true,spring=false,fall=false,spring-fall=false', 'the boxes should start with only Series + Winter on: ' + boxes);
    await portal.click('#view-prospectus [data-mymismo="spring"]'); await portal.waitForTimeout(1000);
    const st = (await fileOf('settings')) || {docs:{}};
    const mm = (st.docs.main || {}).mymismo || {};
    expect(mm.pages && mm.pages.spring === true && mm.pages['series-winter'] === true && mm.pages.fall === false, 'saved: ' + JSON.stringify(mm.pages));
    expect(mm.changed && mm.changed.spring && mm.changed.spring.by && mm.changed.spring.at, 'who and when were not saved');
    expect(((st.docs.main || {}).otherTypes || []).length, 'saving the box lost the Other Sponsorship types');
    const note = await P(portal, () => document.querySelector('#view-prospectus [data-pub="spring"]').innerText);
    expect(/Shown in the app/.test(note), 'the Spring card does not say it is in the app: ' + note);
    await portal.click('#view-prospectus [data-mymismo="spring"]'); await portal.waitForTimeout(1000);
    const st2 = (await fileOf('settings')) || {docs:{}};
    expect(((st2.docs.main || {}).mymismo || {}).pages.spring === false, 'unchecking did not save');
  });
  await check('Goal vs. Pipeline: MISMO Money\'s forecast for each summit against what is secured, applied for and in prospects', async () => {
    await toFlow(); await portal.click('[data-ftype="summit"]'); await portal.waitForTimeout(300);
    const g = await P(portal, () => { const el = document.getElementById('flow-goal'); return { hidden: el.hidden, cards: [...el.querySelectorAll('.g-sum')].map(c => c.dataset.fgoal + ': ' + c.innerText.replace(/\s+/g, ' ')) }; });
    expect(!g.hidden && g.cards.length >= 3, 'the goal band is not showing: ' + JSON.stringify(g));
    const w = g.cards.find(c => c.indexOf('Winter 2027:') === 0) || '';
    expect(/secured of \$60,000/.test(w) && /Paid \$[\d,]+/.test(w) && /Applications In \$[\d,]+/.test(w) && /Prospects \$[\d,]+/.test(w), 'Winter 2027 does not show the practice forecast and its parts: ' + w);
    /* the numbers are the summit's own: secured = paid + invoiced + approved, against the Money tab's figures for that summit */
    const parts = await P(portal, () => { const c = document.querySelector('#flow-goal .g-sum[data-fgoal="Winter 2027"]'); const v = [...c.querySelectorAll('.g-lines span:nth-child(even)')].map(x => Number(x.textContent.replace(/[^0-9.]/g, ''))); return { v, big: Number(c.querySelector('.g-big').firstChild.textContent.replace(/[^0-9.]/g, '')) }; });
    expect(Math.abs(parts.v[0] + parts.v[1] + parts.v[2] - parts.big) < 1, 'secured is not paid + invoiced + approved: ' + JSON.stringify(parts));
    await portal.click('#flow-goal .g-sum[data-fgoal="Spring 2027"]'); await portal.waitForTimeout(300);
    expect(await P(portal, () => document.getElementById('flow-what').value) === 'Spring 2027', 'selecting a summit does not narrow the list to it');
    await portal.click('#flow-goal .g-sum[data-fgoal="Spring 2027"]'); await portal.waitForTimeout(200);
    await portal.click('[data-ftype="workgroup"]'); await portal.waitForTimeout(200);
    expect(await P(portal, () => document.getElementById('flow-goal').hidden), 'the goal band shows for workgroup sponsorships');
    await portal.click('[data-ftype="summit"]'); await portal.waitForTimeout(200);
    const help = await P(portal, () => document.getElementById('flow-goal').innerText);
    expect(/MISMO Money/.test(help) && /a Series counts a third/.test(help), 'the band does not say where the forecast comes from');
  });
  await check('every right-hand panel has the expand button, the company card included, and it is remembered', async () => {
    const ids = await P(portal, () => ['drawer', 'stage', 'lead-drawer', 'bill-drawer', 'imp', 'pimp', 'co-panel'].filter(id => !document.querySelector('#' + id + ' > .dhead .widebtn')));
    expect(!ids.length, 'no expand button on: ' + ids.join(', '));
    await toFlow();
    await portal.click('#flow-body tr[data-fid] td:first-child'); await portal.waitForTimeout(600);
    expect(await portal.isVisible('#co-panel.on'), 'the company card did not open');
    const w0 = await P(portal, () => document.getElementById('co-panel').getBoundingClientRect().width);
    await portal.click('#co-panel > .dhead .widebtn'); await portal.waitForTimeout(400);
    const w1 = await P(portal, () => document.getElementById('co-panel').getBoundingClientRect().width);
    const kept = await P(portal, () => localStorage.getItem('mismo.portal.panelwide'));
    await portal.click('#co-panel > .dhead .widebtn'); await portal.waitForTimeout(300);
    const w2 = await P(portal, () => document.getElementById('co-panel').getBoundingClientRect().width);
    await P(portal, () => document.getElementById('co-close').click());
    expect(w1 > w0 + 200 && Math.abs(w2 - w0) < 2 && kept === '1', 'expand: ' + w0 + ' → ' + w1 + ' → ' + w2 + ', remembered ' + kept);
  });
  await check('a workgroup prospect starts its sponsorship, filled in', async () => {
    await toFlow(); await portal.click('[data-ftype="workgroup"]'); await portal.waitForTimeout(200);
    /* a Pipeline row opens the company; its See the Prospect button opens the prospect inside the card */
    await portal.click('#flow-body tr[data-fid="lead-t-wg"] td:first-child'); await portal.waitForTimeout(500);
    expect(await portal.isVisible('#co-panel.on'), 'a Pipeline row did not open the company');
    await portal.click('#co-panel [data-fkind="lead"][data-fid="lead-t-wg"][data-direct]'); await portal.waitForTimeout(500);
    await portal.click('#ld-start'); await portal.waitForTimeout(500);
    const vals = await P(portal, () => ({co: document.getElementById('bx-company').value, wg: document.getElementById('bx-workgroup').value, amt: document.getElementById('bx-amountDue').value}));
    expect(vals.co === 'Litware Group' && vals.wg === 'API Community of Practice' && +vals.amt === 5000, 'the new workgroup sponsorship is not filled in: ' + JSON.stringify(vals));
    await portal.click('#bd-save'); await portal.waitForTimeout(1800);
    const wg = Object.values((await fileOf('workgroups')).docs).find(r => r.fromLead === 'lead-t-wg');
    expect(wg, 'the workgroup sponsorship was not saved');
    const l = (await fileOf('leads')).docs['lead-t-wg'];
    expect(l.status === 'Converted to Sponsorship' && l.linkedBillNo === wg.no, 'the prospect was not marked: ' + l.status);
  });
  await check('emails to mismosponsor@ land on the right sponsor or prospect', async () => {
    const tps = Object.values((await fileOf('touchpoints')).docs);
    const nw = tps.find(t => t.coName === 'Northwind Lending');
    expect(nw && /badge artwork is attached/.test(nw.summary) && nw.by === 'Jonna Critchley', 'the forwarded email is not on Northwind: ' + JSON.stringify(nw));
    const leads = Object.values((await fileOf('leads')).docs);
    const made = leads.find(l => l.company === 'Newco Lending Test');
    expect(made && made.source === 'Email to mismosponsor@' && made.contactEmail === 'pat@newco-lending.test', 'no prospect was made from the unmatched email');
    const mail = (await fileOf('mailin')).docs;
    expect(mail['m-t-3'].st === 'need' && (mail['m-t-3'].cands || []).length > 1, 'an email several sponsors share is not waiting to be picked');
    expect(!mail['m-t-1'].html, 'a logged email\'s HTML was kept in the mailbox file');
    /* passed along inside MISMO, so the sponsor's address is only in the quoted message (Dec 11, 2026: MGIC) */
    expect(mail['m-t-4'] && mail['m-t-4'].st === 'logged' && mail['m-t-4'].coName === 'Alpine Ski House Test', 'an email forwarded inside MISMO was not matched on the quoted sender\'s company: ' + JSON.stringify(mail['m-t-4'] && {st: mail['m-t-4'].st, co: mail['m-t-4'].coName}));
    /* a logo attached to the email becomes the company's logo, so the website picks it up (November 24, 2026) */
    const cos = (await fileOf('companies')).docs || {};
    const ck = Object.keys(cos).find(k => cos[k] && cos[k].logo && cos[k].logo.via === 'mismosponsor');
    const lf = ck ? await P(portal, k => window.__practice.file('logo-co-' + k), ck) : null;
    expect(ck && lf && lf.name === 'Northwind 2027 Logo.png' && lf.data && mail['m-t-1'].logoSaved === 'Northwind 2027 Logo.png',
      'the logo emailed to mismosponsor@ did not become Northwind\'s logo: ' + JSON.stringify({ck, name: lf && lf.name, saved: mail['m-t-1'].logoSaved}));
    await toTodo(); await portal.click('[data-awt="mail"]'); await portal.waitForTimeout(200);
    await portal.click('[data-mailpick="m-t-3"][data-name="Contoso Mortgage"]'); await portal.waitForTimeout(1500);
    const m3 = (await fileOf('mailin')).docs['m-t-3'];
    expect(m3.st === 'logged' && m3.coName === 'Contoso Mortgage', 'picking a company did not log it: ' + m3.st);
    /* an email picked by hand keeps its whole text, the same as one matched on its own (November 30, 2026) */
    const mt = await P(portal, () => { const f = Object.keys(window.__practice.store().files).filter(n => /^mailtext-/.test(n)); return f.map(n => window.__practice.file(n)); });
    const kept = mt.map(f => (f && f.docs && f.docs[m3.tp]) || null).filter(Boolean)[0];
    expect(kept && /A question about our sponsorship/.test(kept.text), 'the picked email\'s whole text was not kept: ' + JSON.stringify(kept));
    expect(!(m3.m && m3.m.body), 'the picked email\'s text was left in the mailbox file too');
    /* a picture from someone's email signature is not the company's logo (December 4, 2026: MISMO's logo
       from Amy's signature, "Outlook-Logo<line break>Desc.png", replaced AmeriHome's) */
    expect(!m3.logoSaved, 'a signature picture became ' + m3.coName + '\'s logo: ' + m3.logoSaved);
    const ctLogo = await P(portal, () => window.__practice.file('logo-co-contosomortgage'));
    expect(!ctLogo || !/^Outlook-/.test(ctLogo.name || ''), 'Contoso\'s logo is now the signature picture');
    await openRec('app-t-paid'); await portal.waitForTimeout(500);
    const dr = await P(portal, () => document.getElementById('drawer').innerText);
    expect(/Badge artwork/.test(dr), 'the sponsor\'s record does not show its emails');
    await P(portal, () => { document.getElementById('d-close').click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); });
  });

  /* a record from the 2026 season sheet has no submitted date, and saving it doesn't give it today's
     (December 4, 2026: renaming AN00040's company stamped it submitted Dec 4) */
  await check('saving an older record with no submitted date leaves the date empty', async () => {
    const was = (await fileOf('applications')).docs['app-t-custom'].dateSubmitted;
    await P(portal, () => window.__practice.write('applications', d => { delete d.docs['app-t-custom'].dateSubmitted; }));
    await portal.reload({ waitUntil: 'load' }); await portal.waitForTimeout(4000);   // the portal reads its files every 2 minutes
    await openRec('app-t-custom'); await portal.waitForTimeout(400);
    const sub = await P(portal, () => document.getElementById('d-sub').textContent);
    expect(!/\d{4}/.test(sub.split('submitted')[1] || ''), 'the open record still has a submitted date, so this check can\'t tell: ' + sub);
    await portal.fill('#x-statusNotes', 'Saved in the date check');
    await portal.click('#d-save'); await portal.waitForTimeout(2000);
    const a = (await fileOf('applications')).docs['app-t-custom'];
    expect(a.statusNotes === 'Saved in the date check', 'the record was not saved');
    expect(!a.dateSubmitted, 'saving an older record stamped it submitted ' + a.dateSubmitted);
    await P(portal, () => { const c = document.getElementById('d-close'); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } });
    await P(portal, w => window.__practice.write('applications', d => { d.docs['app-t-custom'].dateSubmitted = w; }), was);
    await portal.reload({ waitUntil: 'load' }); await portal.waitForTimeout(4000);
  });

  /* Declined asks first and needs a reason (Jonna, December 5, 2026: Sagent was declined by a second click
     three seconds after it was approved, with Bernie's invoice request already out) */
  await check('Declined asks are you sure, needs a reason, and a repeat click keeps the record', async () => {
    const snap = JSON.parse(JSON.stringify((await fileOf('applications')).docs['app-t-custom']));
    await P(portal, () => window.__practice.write('applications', d => {
      const a = d.docs['app-t-custom']; a.status = 'Approved'; a.invoiceRequestSentAt = new Date().toISOString(); a.statusNotes = 'Before';
    }));
    await portal.reload({ waitUntil: 'load' }); await portal.waitForTimeout(4000);
    await openRec('app-t-custom'); await portal.waitForTimeout(400);
    await portal.click('#drawer [data-setstatus="Declined"]'); await portal.waitForTimeout(300);
    await portal.click('#drawer [data-setstatus="Declined"]'); await portal.waitForTimeout(800);   // the repeat click
    let a = (await fileOf('applications')).docs['app-t-custom'];
    expect(a.status === 'Approved', 'one or two clicks on Declined declined it: ' + a.status);
    const box = await P(portal, () => { const b = document.getElementById('st-ask'); return b ? { text: b.innerText, off: b.querySelector('[data-ask-go]').disabled } : null; });
    expect(box && /Decline Woodgrove Title\?/.test(box.text), 'Declined did not ask: ' + JSON.stringify(box));
    expect(box && /Bernie already has the invoice request/.test(box.text), 'the box does not say Bernie already has the invoice request');
    expect(box && box.off, 'Decline It works before a reason is given');
    await portal.click('#st-ask [data-ask-keep]'); await portal.waitForTimeout(300);
    expect(!(await portal.isVisible('#st-ask')), 'Keep It did not close the box');
    await portal.click('#drawer [data-setstatus="Declined"]'); await portal.waitForTimeout(300);
    await portal.fill('#st-ask-why', 'They chose not to sponsor this year');
    await portal.click('#st-ask [data-ask-go]'); await portal.waitForTimeout(2200);
    a = (await fileOf('applications')).docs['app-t-custom'];
    expect(a.status === 'Declined', 'Decline It did not decline it: ' + a.status);
    expect(/^Before\nDeclined .* by .*: They chose not to sponsor this year$/.test(a.statusNotes || ''), 'the reason is not in the status notes: ' + JSON.stringify(a.statusNotes));
    await P(portal, () => { const c = document.getElementById('d-close'); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } });
    await P(portal, w => window.__practice.write('applications', d => { d.docs['app-t-custom'] = w; }), snap);
    await portal.reload({ waitUntil: 'load' }); await portal.waitForTimeout(4000);
  });

  /* the other one-click changes that can't easily be undone (December 5, 2026, the full check after Sagent) */
  await check('Written Off asks first, In Kind and Delete take a real second click, not a double click', async () => {
    const snap = JSON.parse(JSON.stringify((await fileOf('applications')).docs['app-t-custom']));
    await P(portal, () => window.__practice.write('applications', d => {
      const a = d.docs['app-t-custom']; a.status = 'Pending Payment'; a.invoiceNumber = '990777'; a.amountDue = 30000; a.inKind = '';
    }));
    await portal.reload({ waitUntil: 'load' }); await portal.waitForTimeout(4000);
    await openRec('app-t-custom'); await portal.waitForTimeout(400);
    await portal.click('#drawer [data-setstatus="Written Off"]'); await portal.waitForTimeout(800);
    let a = (await fileOf('applications')).docs['app-t-custom'];
    expect(a.status === 'Pending Payment', 'one click on Written Off wrote it off');
    const box = await P(portal, () => { const b = document.getElementById('st-ask'); return b ? b.innerText : ''; });
    expect(/Write Off Woodgrove Title\?/.test(box) && /never paid/.test(box), 'Written Off did not ask: ' + box.slice(0, 160));
    await portal.click('#st-ask [data-ask-keep]'); await portal.waitForTimeout(200);
    /* a double click on In Kind (which clears the money) does nothing */
    await portal.dblclick('#drawer [data-setkind="In Kind"]'); await portal.waitForTimeout(1500);
    a = (await fileOf('applications')).docs['app-t-custom'];
    expect(!a.inKind && Number(a.amountDue) === 30000 && a.invoiceNumber === '990777', 'a double click on In Kind cleared the money: ' + JSON.stringify({inKind: a.inKind, due: a.amountDue, inv: a.invoiceNumber}));
    /* a double click on Delete Application does nothing either */
    await portal.waitForTimeout(4200);
    await portal.dblclick('#drawer [data-delapp="app-t-custom"]'); await portal.waitForTimeout(1500);
    expect(!!(await fileOf('applications')).docs['app-t-custom'], 'a double click on Delete Application deleted the record');
    await P(portal, () => { const c = document.getElementById('d-close'); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } });
    await P(portal, w => window.__practice.write('applications', d => { d.docs['app-t-custom'] = w; }), snap);
    await portal.reload({ waitUntil: 'load' }); await portal.waitForTimeout(4000);
  });

  /* you can tell it saved, and closing with changes not saved asks (Jonna, December 5, 2026) */
  await check('Save shows Saved; closing with changes not saved asks Save, Discard or Keep Editing', async () => {
    const dlgOpen = () => P(portal, () => { const d = document.getElementById('uns-dlg'); return !!(d && d.open); });
    const notes = async () => (await fileOf('applications')).docs['app-t-spring'].statusNotes || '';
    const closeRec = async () => { if (await portal.isVisible('#d-close')) await portal.click('#d-close'); else await portal.click('#cp-dockback'); };
    await openRec('app-t-spring'); await portal.waitForTimeout(500);
    await portal.fill('#x-statusNotes', 'Typed, not saved'); await portal.waitForTimeout(200);
    const flag = await P(portal, () => ({ msg: document.getElementById('d-msg').textContent, ring: document.getElementById('d-save').classList.contains('unsaved') }));
    expect(/Unsaved changes/.test(flag.msg) && flag.ring, 'a change does not show as unsaved: ' + JSON.stringify(flag));
    /* closing it (inside its company, that's Back to the company) asks; Keep Editing keeps what was typed */
    await closeRec(); await portal.waitForTimeout(300);
    expect(await dlgOpen(), 'closing with a change not saved did not ask');
    const what = await P(portal, () => document.getElementById('uns-what').textContent);
    expect(/Status Notes/.test(what) && /Fabrikam Title/.test(what), 'the pop-up does not say what changed: ' + what);
    await P(portal, () => document.getElementById('uns-keep').click()); await portal.waitForTimeout(300);
    expect(!(await dlgOpen()) && await P(portal, () => document.getElementById('drawer').classList.contains('on')) && (await portal.inputValue('#x-statusNotes')) === 'Typed, not saved', 'Keep Editing lost the panel or what was typed');
    /* Escape asks too; Discard closes without saving */
    await portal.keyboard.press('Escape'); await portal.waitForTimeout(300);
    expect(await dlgOpen(), 'Escape with a change not saved did not ask');
    await P(portal, () => document.getElementById('uns-discard').click()); await portal.waitForTimeout(800);
    expect(!(await P(portal, () => document.getElementById('drawer').classList.contains('on'))), 'Discard Changes did not close the panel');
    expect(!/Typed, not saved/.test(await notes()), 'Discard Changes saved the change');
    /* Cancel asks; Save Changes saves and closes, and the record doesn't open itself again */
    await openRec('app-t-spring'); await portal.waitForTimeout(500);
    await portal.fill('#x-statusNotes', 'Saved from the pop-up');
    await portal.click('#d-cancel'); await portal.waitForTimeout(300);
    await P(portal, () => document.getElementById('uns-save').click()); await portal.waitForTimeout(3000);
    expect((await notes()) === 'Saved from the pop-up', 'Save Changes did not save: ' + JSON.stringify(await notes()));
    expect(!(await P(portal, () => document.getElementById('drawer').classList.contains('on'))), 'Save Changes left the panel open or opened it again');
    /* Save itself: Saving..., then a green Saved, and the time stays */
    await openRec('app-t-spring'); await portal.waitForTimeout(500);
    await portal.fill('#x-statusNotes', 'Saved with Save');
    await portal.click('#d-save'); await portal.waitForTimeout(900);
    const st = await P(portal, () => ({ btn: document.getElementById('d-save').textContent, green: document.getElementById('d-save').classList.contains('saved'), msg: document.getElementById('d-msg').textContent }));
    expect(/Saved/.test(st.btn) && st.green && /Saved at/.test(st.msg), 'Save does not show that it saved: ' + JSON.stringify(st));
    await portal.waitForTimeout(2800);
    const st2 = await P(portal, () => ({ btn: document.getElementById('d-save').textContent, msg: document.getElementById('d-msg').textContent }));
    expect(st2.btn === 'Save' && /Saved at/.test(st2.msg), 'after a save the button or the saved time is wrong: ' + JSON.stringify(st2));
    /* nothing changed: closing doesn't ask */
    await closeRec(); await portal.waitForTimeout(400);
    expect(!(await dlgOpen()) && !(await P(portal, () => document.getElementById('drawer').classList.contains('on'))), 'closing with nothing changed asked or stayed open');
    /* a prospect asks the same way for a note typed and not saved */
    await openRec('lead-t-1'); await portal.waitForTimeout(500);
    if (await portal.isVisible('#y-newnote')) {
      await portal.fill('#y-newnote', 'A note not saved');
      await portal.keyboard.press('Escape'); await portal.waitForTimeout(300);
      expect(await dlgOpen(), 'a prospect with a note not saved did not ask');
      await P(portal, () => document.getElementById('uns-discard').click()); await portal.waitForTimeout(500);
    }
    await P(portal, () => { ['d-close','bd-close','ld-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
  });

  /* a queued email the flow missed is nudged, so it goes out by itself (December 5, 2026: Sagent's list update) */
  await check('a queued email the flow missed is nudged after 3 minutes; one already sent is left alone', async () => {
    const old = new Date(Date.now() - 10 * 60000).toISOString();
    await P(portal, o => window.__practice.write('outbox', d => {
      d.docs['ob-t-missed'] = { kind: 'nudgecheck', toNames: 'nobody (a check)', appNo: 'AN99999', status: 'queued', queuedAt: o, queuedBy: 'Practice' };
      d.docs['ob-t-done'] = { kind: 'nudgecheck', toNames: 'nobody (a check)', appNo: 'AN99999', status: 'queued', queuedAt: o, queuedBy: 'Practice' };
    }), old);
    await P(portal, () => window.__practice.write('outbox-sent', d => { (d.list = d.list || []).push({ id: 'ob-t-done', sentAt: new Date().toISOString() }); }));
    await portal.reload({ waitUntil: 'load' }); await portal.waitForTimeout(6000);
    const ob = (await fileOf('outbox')).docs;
    expect(ob['ob-t-missed'] && ob['ob-t-missed'].nudgedAt && ob['ob-t-missed'].nudges === 1, 'the missed email was not nudged: ' + JSON.stringify(ob['ob-t-missed']));
    expect(ob['ob-t-done'] && !ob['ob-t-done'].nudgedAt, 'an email already sent was nudged');
    await P(portal, () => window.__practice.write('outbox', d => { delete d.docs['ob-t-missed']; delete d.docs['ob-t-done']; }));
    await P(portal, () => window.__practice.write('outbox-sent', d => { d.list = (d.list || []).filter(x => x.id !== 'ob-t-done'); }));
    await portal.reload({ waitUntil: 'load' }); await portal.waitForTimeout(4000);
  });

  /* ---- companies, like Member 360 (November 18, 2026) ---- */
  /* Sponsors and Prospects, the Member 360 way (November 19, 2026) */
  const toCos = async (life) => {
    await P(portal, () => { ['d-close','bd-close','ld-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
    await portal.click('.tab[data-view="spm"]'); await portal.waitForTimeout(300);
    await portal.click('#spm-life [data-spmlife="' + (life === undefined ? 'Sponsor' : life) + '"]'); await portal.waitForTimeout(200);
    await P(portal, () => { const o = document.getElementById('spm-owes'); if (o && o.classList.contains('on')) o.click(); });
    await portal.selectOption('#spm-what', ''); await portal.selectOption('#spm-stage', ''); await portal.selectOption('#spm-owner', ''); await portal.waitForTimeout(150);
  };
  await check('Home shows the day and the season at a glance', async () => {
    await P(portal, () => { ['d-close','bd-close','ld-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
    await portal.click('.tab[data-view="home"]'); await portal.waitForTimeout(300);
    const t = await P(portal, () => document.getElementById('view-home').innerText);
    expect(/Good (morning|afternoon|evening)/.test(t) && !/On Your Plate/i.test(t) && /Sales Pipeline/i.test(t) && !/Team Activity/i.test(t), 'Home is missing its parts, or still has Team Activity or On Your Plate');
    /* a new application is the first thing on Home (Jonna, November 20, 2026) */
    const came = await P(portal, () => { const x = document.querySelector('#home-hero .hm-in'); return x ? x.innerText : ''; });
    expect(/Just Came In/i.test(came) && /To Review/i.test(came) && /applications? waiting for review/.test(came), 'an application waiting for review is not under Just Came In: ' + came.slice(0, 200));
    /* Fabrikam Title's practice application is dated 9 days ago, so on the 1st to the 9th of a month it came in
       last month and rightly isn't listed (Failure Watcher, November 30, 2026: the check failed on December 1) */
    const fabThisMonth = await P(portal, () => { const n = new Date(), d = new Date(); d.setDate(d.getDate() - 9); return d.getMonth() === n.getMonth(); });
    expect(!/New Prospect/i.test(came) && (fabThisMonth ? /through the prospectus in/.test(came) && /Fabrikam Title/.test(came) : !/Fabrikam Title/.test(came)),
      'Just Came In should list this month\'s prospectus sponsors (and not last month\'s) and no prospects: ' + came.slice(0, 300));
    expect(await P(portal, () => document.querySelector('#home-hero').firstElementChild.classList.contains('hm-in')), 'Just Came In is not at the top of Home');
  });
  /* the Outreach Planner: To Do, the Member 360 way (November 19, 2026) */
  await check('choosing a page in the menu opens it at the top', async () => {
    await portal.click('.tab[data-view="spm"]'); await portal.waitForTimeout(300);
    await P(portal, () => window.scrollTo(0, 2000)); await portal.waitForTimeout(150);
    await portal.click('.tab[data-view="flow"]'); await portal.waitForTimeout(400);
    const y = await P(portal, () => window.scrollY);
    expect(y === 0, 'the Pipeline opened ' + y + 'px down the page');
  });
  await check('the Outreach Planner works like Member 360: board, Up Next, drag, done, undo, plan', async () => {
    await toTodo();
    await portal.click('[data-opwho=""]'); await portal.click('[data-opwhen="0"]'); await portal.waitForTimeout(250);
    const t = await P(portal, () => document.getElementById('view-todo').innerText);
    expect(/Outreach Planner/.test(t) && /Up Next/i.test(t) && /Who to Touch/.test(t) && /All Follow-Ups/.test(t), 'the planner is missing its parts');
    expect(/Communicated This Week/i.test(t) && /Follow-Ups Due/i.test(t) && /Applications to Review/i.test(t), 'the number boxes are missing');
    const board = await P(portal, () => document.getElementById('op-board').innerText);
    expect(/Northwind Lending/.test(board), 'a touch planned for today is not on the board');
    expect(/Past Due/.test(board) && /Contoso Mortgage/.test(board), 'a planned touch from last week is not under Past Due');
    const awApps = await P(portal, () => (document.getElementById('aw-apps') || {}).innerText || '');
    expect(/Applications to Review/.test(t) && /Review and approve/.test(awApps), 'an application waiting for review is not under Also Waiting: ' + awApps.slice(0, 200));
    expect(/Emails to mismosponsor@/i.test(t), 'the mismosponsor@ emails are not on the planner');
    await P(portal, () => { document.getElementById('op-fu').open = true; });
    const fu = await P(portal, () => document.getElementById('op-fu-rows').innerText);
    expect(/Wingtip Servicing/.test(fu) && /Coho Lending Test/.test(fu) && /invoice copy/.test(fu), 'All Follow-Ups is missing a prospect follow-up or a touchpoint next step: ' + fu.slice(0, 200));
    /* drag Northwind's planned touch to another day, then undo */
    const T = await P(portal, () => { const d = new Date(), m = d.getMonth() + 1, x = d.getDate(); return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (x < 10 ? '0' : '') + x; });
    const other = await P(portal, T => { const d = [...document.querySelectorAll('#op-board .op-day[data-opday]')].map(x => x.getAttribute('data-opday')).filter(x => x && x !== T); return d[0] || ''; }, T);
    if (other) {
      /* both rows on screen first: a drop row below the window doesn't take the drop (Monday, November 23, 2026) */
      await P(portal, () => document.getElementById('op-board').scrollIntoView({ block: 'start' })); await portal.waitForTimeout(200);
      await portal.dragAndDrop('#op-board .op-card[data-opid="pl-t-1"]', '#op-board .op-day[data-opday="' + other + '"]'); await portal.waitForTimeout(1200);
      let pl = (await fileOf('plans')).docs['pl-t-1'];
      expect(pl.day === other, 'dragging a card onto a day did not move it: ' + pl.day + ' vs ' + other);
      await portal.click('#op-undo'); await portal.waitForTimeout(1200);
      pl = (await fileOf('plans')).docs['pl-t-1'];
      expect(pl.day === T, 'Undo did not put the card back: ' + pl.day);
    }
    /* tick the past-due plan done */
    await portal.click('#op-board .op-card[data-opid="pl-t-late"] input[data-opdone]'); await portal.waitForTimeout(1200);
    expect(((await fileOf('plans')).docs['pl-t-late'] || {}).done === T, 'ticking a card did not mark it done');
    /* a prospect's follow-up marked done, then undone */
    await portal.click('#op-fu-rows .op-card[data-opk="lead"][data-opid="lead-t-1"] input[data-opdone]'); await portal.waitForTimeout(1200);
    let wl = (await fileOf('leads')).docs['lead-t-1'];
    expect(!wl.nextFollowUpDate && wl.lastFollowUp && wl.lastFollowUp.done === T, 'marking a prospect follow-up done did not save: ' + JSON.stringify(wl.lastFollowUp));
    await portal.click('#op-undo'); await portal.waitForTimeout(1200);
    wl = (await fileOf('leads')).docs['lead-t-1'];
    expect(wl.nextFollowUpDate && !wl.lastFollowUp, 'Undo did not reopen the prospect follow-up');
    /* plan someone from Who to Touch */
    expect(await P(portal, () => !document.getElementById('op-whosect').open), 'Who to Touch is not collapsed to start');
    await portal.click('#op-whosect > summary'); await portal.waitForTimeout(200);
    const sel = await P(portal, () => { const s = document.querySelector('#op-lanes select[data-opplan]'); if (!s) return null; const o = [...s.options].find(o => o.value); return o ? {key: s.getAttribute('data-opplan'), v: o.value} : null; });
    expect(sel, 'Who to Touch has nobody to plan');
    if (sel) {
      await portal.selectOption('#op-lanes select[data-opplan="' + sel.key + '"]', sel.v); await portal.waitForTimeout(1200);
      const made = Object.values((await fileOf('plans')).docs).find(p => p.co === sel.key && p.day === sel.v);
      expect(made && made.lane, 'Plan for... did not add a planned touch');
    }
    /* Past Due chip */
    await portal.click('[data-opwhen="due"]'); await portal.waitForTimeout(250);
    const due = await P(portal, () => document.getElementById('op-board').innerText);
    expect(!/Contoso Mortgage/.test(due), 'a done card is still past due');
    await portal.click('[data-opwhen="0"]'); await portal.waitForTimeout(150);
  });
  /* the logo is a file to download on the company card (Jonna, November 20, 2026) */
  await check('the logo the sponsor sent can be downloaded from the company card and the record', async () => {
    await toCos('');
    await P(portal, () => { document.querySelector('#spm-q').value = 'Relecloud'; document.querySelector('#spm-q').dispatchEvent(new Event('input', {bubbles: true})); });
    await portal.waitForTimeout(250);
    await portal.click('#spm-rows .m-row'); await portal.waitForTimeout(500);
    expect(await portal.isVisible('#co-panel [data-logodl="co"]'), 'the company card has no Download Logo button');
    const [dl1] = await Promise.all([portal.waitForEvent('download', { timeout: 8000 }), portal.click('#co-panel [data-logodl="co"]')]);
    expect(dl1.suggestedFilename() === 'MS27-T0008 - Relecloud Tier Test.png', 'the logo downloaded with the wrong name: ' + dl1.suggestedFilename());
    /* Add a Logo keeps a file on the company, and that one is then the download */
    await portal.setInputFiles('#cp-logofile', { name: 'relecloud-new.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64') });
    await portal.waitForTimeout(1200);
    const [dl2] = await Promise.all([portal.waitForEvent('download', { timeout: 8000 }), portal.click('#co-panel [data-logodl="co"]')]);
    expect(dl2.suggestedFilename() === 'relecloud-new.png', 'an added logo is not the one downloaded: ' + dl2.suggestedFilename());
    /* only logos the website can show (November 30, 2026: AmeriHome's EPS) */
    await portal.setInputFiles('#cp-logofile', { name: 'relecloud.eps', mimeType: 'application/postscript', buffer: Buffer.from('%!PS-Adobe-3.0 EPSF-3.0') });
    await portal.waitForTimeout(800);
    const toastTxt = await P(portal, () => document.getElementById('toast').innerText);
    expect(/Not a Web Logo/.test(toastTxt), 'an EPS logo was not refused: ' + toastTxt.slice(0, 120));
    const [dl2b] = await Promise.all([portal.waitForEvent('download', { timeout: 8000 }), portal.click('#co-panel [data-logodl="co"]')]);
    expect(dl2b.suggestedFilename() === 'relecloud-new.png', 'the refused EPS replaced the logo: ' + dl2b.suggestedFilename());
    const acc = await P(portal, () => document.getElementById('cp-logofile').getAttribute('accept'));
    expect(!/eps|\.ai|pdf/i.test(acc), 'Add a Logo still offers EPS, AI or PDF files: ' + acc);
    await P(portal, () => { const d = document.getElementById('co-close'); if (d) d.click(); });
    await openRec('app-ms27-t0008'); await portal.waitForTimeout(400);
    const [dl3] = await Promise.all([portal.waitForEvent('download', { timeout: 8000 }), portal.click('#drawer [data-logodl="app"]')]);
    expect(/Relecloud/.test(dl3.suggestedFilename()), 'the application record has no logo download: ' + dl3.suggestedFilename());
    await P(portal, () => { document.getElementById('d-close').click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); });
    await P(portal, () => { const q = document.querySelector('#spm-q'); q.value = ''; q.dispatchEvent(new Event('input', {bubbles: true})); });
  });
  await check('a company whose only logo is one the website can\'t show says so, on the card and the record', async () => {
    await P(portal, () => { ['d-close','bd-close','ld-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
    await portal.click('.tab[data-view="spm"]'); await portal.waitForTimeout(300);
    await P(portal, () => { const q = document.querySelector('#spm-q'); q.value = 'Tailspin'; q.dispatchEvent(new Event('input', {bubbles: true})); });
    await portal.waitForTimeout(250);
    await portal.click('#spm-rows .m-row'); await portal.waitForTimeout(500);
    const w = await P(portal, () => { const e = document.querySelector('#co-panel .cp-logowarn'); return e ? e.innerText : ''; });
    expect(/can.t show this logo/.test(w) && /EPS/.test(w), 'no warning on the card for an EPS logo: ' + w);
    await P(portal, () => { const d = document.getElementById('co-close'); if (d) d.click(); });
    await openRec('app-t-new'); await portal.waitForTimeout(400);
    const w2 = await P(portal, () => { const e = document.querySelector('#drawer .cp-logowarn'); return e ? e.innerText : ''; });
    expect(/can.t show this logo/.test(w2), 'no warning on the record for an EPS logo');
    await P(portal, () => { document.getElementById('d-close').click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); });
    await P(portal, () => { const q = document.querySelector('#spm-q'); q.value = ''; q.dispatchEvent(new Event('input', {bubbles: true})); });
  });
  /* November 21, 2026: every record opens in its company's card; new sponsors by any period; prospects by summit */
  await check('a sponsorship opens inside its company card, and Back returns to the card', async () => {
    await P(portal, () => { ['d-close','bd-close','ld-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
    await portal.click('.tab[data-view="pipeline"]'); await portal.waitForTimeout(300);
    await portal.click('#view-pipeline tr[data-open="app-t-paid"]'); await portal.waitForTimeout(600);
    const st = await P(portal, () => ({dock: document.getElementById('co-panel').classList.contains('docking'), inCard: document.getElementById('drawer').parentNode.id, back: document.getElementById('cp-dockback').textContent}));
    expect(st.dock && st.inCard === 'cp-dock' && /Back to Northwind Lending/.test(st.back), 'the application did not open inside its company card: ' + JSON.stringify(st));
    await portal.click('#cp-dockback'); await portal.waitForTimeout(400);
    const back = await P(portal, () => ({dock: document.getElementById('co-panel').classList.contains('docking'), on: document.getElementById('co-panel').classList.contains('on'), card: document.getElementById('cp-body').innerText.slice(0, 200)}));
    expect(!back.dock && back.on && /Northwind Lending/.test(back.card), 'Back did not return to the company card');
    await P(portal, () => document.getElementById('co-close').click());
  });
  /* CN-033 (Nov 25, 2026): the browser's Back button, like Summit HQ's check 31. A fresh copy of the portal, so
     nothing the other checks opened is in its history. */
  await check('Back returns to the last page and closes an open panel first; Forward goes again', async () => {
    expect(BACK_JS && /MismoBack/.test(BACK_JS), 'could not read the live https://resources.mismo.org/assets/back.js');
    const pg = await open('/sponsorship/?practice');
    try {
      const view = () => P(pg, () => (document.querySelector('#tabband .tab[aria-current]') || {}).getAttribute ? document.querySelector('#tabband .tab[aria-current]').getAttribute('data-view') : '');
      const panels = () => P(pg, () => ['co-panel', 'drawer', 'bill-drawer', 'lead-drawer'].filter(id => document.getElementById(id).classList.contains('on')).join(','));
      const back = async () => { await P(pg, () => history.back()); await pg.waitForTimeout(700); };
      const fwd = async () => { await P(pg, () => history.forward()); await pg.waitForTimeout(700); };
      const addr = await P(pg, () => location.href);
      expect(await P(pg, () => !!window.MismoBack && document.querySelectorAll('nav button[data-hq]').length >= 6), 'back.js is not loaded, or the left menu buttons have no data-hq');
      expect(await view() === 'home', 'the portal should open on Home with aria-current on its menu button, found "' + await view() + '"');

      await pg.click('.tab[data-view="spm"]'); await pg.waitForTimeout(400);
      await pg.click('.tab[data-view="money"]'); await pg.waitForTimeout(400);
      await back();
      expect(await view() === 'spm' && await P(pg, () => document.getElementById('view-spm').classList.contains('on')), 'Back from Money should return to Sponsors, it shows "' + await view() + '"');
      await fwd();
      expect(await view() === 'money' && await P(pg, () => document.getElementById('view-money').classList.contains('on')), 'Forward should go to Money again, it shows "' + await view() + '"');

      await pg.click('.tab[data-view="pipeline"]'); await pg.waitForTimeout(400);
      await pg.click('#view-pipeline tr[data-open="app-t-paid"]'); await pg.waitForTimeout(700);
      expect(/drawer/.test(await panels()), 'the record did not open: ' + await panels());
      await back();
      expect(await panels() === '' && await view() === 'pipeline', 'Back should close the record and stay on Summit Sponsorships: open "' + await panels() + '", page "' + await view() + '"');

      await pg.click('#view-pipeline tr[data-open="app-t-paid"]'); await pg.waitForTimeout(700);
      expect(/co-panel/.test(await panels()), 'the record did not open again');
      await pg.click('#co-close'); await pg.waitForTimeout(700);
      expect(await panels() === '', 'its X did not close the company card');
      await back();
      expect(await panels() === '' && await view() === 'money', 'after closing the card with its X, Back should go straight to Money, the page before; it shows "' + await view() + '" with "' + await panels() + '" open');

      expect(await P(pg, () => location.href) === addr, 'the address changed');
      expect(!pg.errors.length, 'page errors: ' + pg.errors.join(' | '));
    } finally { await pg.ctx.close(); }
  });
  /* CN-052 (Nov 26, 2026): in December the shared /assets/holiday.js (session.js loads it here for MISMO and MBA
     sign-ins) puts a santa hat on the O of the masthead logo. Session.js isn't served in the checks, so the check
     adds holiday.js itself, with ?holiday=preview. The hat must find the logo and nothing else may move: the
     portal keeps no December code of its own (its old one padded the masthead down). */
  await check('December hat (preview): sits on the O of the masthead logo and nothing else moves', async () => {
    expect(HOLIDAY_JS && /MismoHoliday/.test(HOLIDAY_JS), 'could not read the live https://resources.mismo.org/assets/holiday.js');
    const boxes = () => P(pg, () => ['.mast .wordmark', '#rs-account', '.mast-name', '#tabband', '.mast'].map(q => {
      const e = document.querySelector(q); if (!e) return q + ' missing';
      const r = e.getBoundingClientRect(); return q + ' ' + [r.x, r.y, r.width, r.height].map(Math.round).join(',');
    }).join(' | '));
    const pg = await open('/sponsorship/?practice&holiday=preview');
    try {
      const before = await boxes();
      await pg.addScriptTag({ url: '/assets/holiday.js' }); await pg.waitForTimeout(1500);
      const hat = await P(pg, () => {
        const h = document.querySelector('.mast .mismo-hat'), L = document.querySelector('.mast .wordmark');
        if (!h || !L) return null;
        const a = h.getBoundingClientRect(), b = L.getBoundingClientRect();
        return { on: window.MismoHoliday && window.MismoHoliday.on, mid: (a.left + a.width * 0.4 - b.left) / b.width, below: a.bottom - b.top, old: document.querySelectorAll('.santa, #mismo-hat').length };
      });
      expect(hat && hat.on, 'holiday.js put no hat on the masthead logo');
      expect(hat.mid > 0.7 && hat.mid < 1.05, 'the hat is not over the O at the right of the logo (' + hat.mid.toFixed(2) + ' of the logo width)');
      expect(hat.below > 0, 'the hat does not reach down to the logo');
      expect(!hat.old, 'the portal still has its own older December hat (.santa / #mismo-hat)');
      const after = await boxes();
      expect(after === before, 'the hat moved the masthead: before ' + before + ' — after ' + after);
      expect(!pg.errors.length, 'page errors: ' + pg.errors.join(' | '));
    } finally { await pg.ctx.close(); }
  });
  /* CN-053 (Nov 26, 2026): every internal tool's masthead is Certification Management's to the pixel, so the logo
     box sits in the same spot everywhere (numbers measured on resources.mismo.org/cms/). The left menu hangs right
     below the bar, with no overlap and no gap, on a wide screen and a phone. */
  await check('masthead matches Certification Management\'s, and the left menu lines up under it', async () => {
    const want = {
      1400: { mast: 68, plate: '22,13,183,42', logo: '35,22,157,24', rule: '219,13,1,42', name: '16px 500 rgb(148, 200, 233)', pad: '9px 13px 5px' },
      390: { mast: 62, plate: '16,15,145,33', logo: '26,22,125,19', rule: '172,11,1,40', name: '13px 500 rgb(148, 200, 233)', pad: '7px 10px 5px' },
    };
    for (const w of [1400, 390]) {
      const pg = await open('/sponsorship/?practice', { viewport: { width: w, height: 800 } });
      try {
        const g = await P(pg, () => {
          const q = s => document.querySelector(s), b = e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(','); };
          const m = q('.mast'), pl = q('.mast .plate'), nm = q('.mast-name'), cs = getComputedStyle(nm), pc = getComputedStyle(pl);
          scrollTo(0, 120);
          return { mast: m.getBoundingClientRect().height, plate: b(pl), logo: b(q('.mast .wordmark')), rule: b(q('.mast-rule')),
            name: [cs.fontSize, cs.fontWeight, cs.color].join(' '), pad: pc.padding + ' ' + pc.borderRadius,
            foot: getComputedStyle(m).boxShadow, side: Math.round(q('.side').getBoundingClientRect().top), old: document.querySelectorAll('.santa, #mismo-hat').length };
        });
        const x = want[w];
        expect(g.mast === x.mast, w + 'px wide: the masthead is ' + g.mast + 'px tall, not ' + x.mast + 'px');
        for (const k of ['plate', 'logo', 'rule', 'name', 'pad']) expect(g[k] === x[k], w + 'px wide: ' + k + ' is ' + g[k] + ', Certification Management has ' + x[k]);
        expect(/rgba\(80, 164, 219, 0\.28\) 0px 1px 0px/.test(g.foot), w + 'px wide: the 1px line along the masthead foot is ' + g.foot);
        expect(g.side === x.mast, w + 'px wide: the left menu starts at ' + g.side + 'px, the masthead ends at ' + x.mast + 'px');
        expect(!g.old, 'the older December hat (.santa / #mismo-hat) is back');
        expect(!pg.errors.length, 'page errors: ' + pg.errors.join(' | '));
      } finally { await pg.ctx.close(); }
    }
  });
  await check('new sponsors can be listed for this month, any month or any dates', async () => {
    await toCos('Sponsor');
    await portal.click('#spm-newp [data-npp="year"]'); await portal.waitForTimeout(250);
    let t = await P(portal, () => document.getElementById('spm-newp').innerText);
    expect(/new sponsorship/i.test(t) && /This Year/.test(t), 'the New Sponsors panel is missing: ' + t.slice(0, 200));
    await portal.click('#spm-newp [data-npp="custom"]'); await portal.waitForTimeout(200);
    await portal.fill('#np-from', '2020-01-01'); await P(portal, () => document.getElementById('np-from').dispatchEvent(new Event('change', {bubbles: true})));
    await portal.fill('#np-to', '2030-12-31'); await P(portal, () => document.getElementById('np-to').dispatchEvent(new Event('change', {bubbles: true})));
    await portal.waitForTimeout(250);
    t = await P(portal, () => document.getElementById('spm-newp').innerText);
    expect(/Northwind Lending/.test(t) && /Contoso Mortgage/.test(t), 'a custom period does not list the sponsors in it: ' + t.slice(0, 300));
    await portal.click('#spm-newp [data-npk="workgroup"]'); await portal.waitForTimeout(200);
    t = await P(portal, () => document.getElementById('spm-newp').innerText);
    expect(!/Northwind Lending/.test(t), 'the Workgroup filter still lists summit sponsors');
    await portal.click('#spm-newp [data-npk=""]'); await portal.click('#spm-newp [data-npp="this"]');
  });
  await check('New Prospects on the Pipeline lists the prospects added in a period', async () => {
    await P(portal, () => { ['d-close','bd-close','ld-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
    await portal.click('.tab[data-view="flow"]'); await portal.waitForTimeout(300);
    expect(await P(portal, () => !!document.querySelector('#view-flow #pl-newp') && !!document.querySelector('#view-flow #flow-band')), 'New Prospects and the prospects band are not on the Pipeline');
    await portal.click('#pl-newp [data-npk=""]'); await portal.waitForTimeout(200);
    await portal.click('#pl-newp [data-npp="custom"]'); await portal.waitForTimeout(200);
    await portal.fill('#pnp-from', '2020-01-01'); await P(portal, () => document.getElementById('pnp-from').dispatchEvent(new Event('change', {bubbles: true})));
    await portal.fill('#pnp-to', '2030-12-31'); await P(portal, () => document.getElementById('pnp-to').dispatchEvent(new Event('change', {bubbles: true})));
    await portal.waitForTimeout(250);
    let t = await P(portal, () => document.getElementById('pl-newp').innerText);
    expect(/New Prospects/.test(t) && /new prospects/i.test(t) && /Wingtip Servicing/.test(t) && /Litware Group/.test(t), 'New Prospects does not list the prospects added: ' + t.slice(0, 300));
    expect(!/Northwind Lending/.test(t), 'New Prospects lists a sponsor whose application made its prospect record: ' + t.slice(0, 300));
    await portal.click('#pl-newp [data-npk="workgroup"]'); await portal.waitForTimeout(200);
    t = await P(portal, () => document.getElementById('pl-newp').innerText);
    expect(/Litware Group/.test(t) && !/Wingtip Servicing/.test(t), 'the Workgroup filter is wrong on New Prospects: ' + t.slice(0, 300));
    const sp = await P(portal, () => document.getElementById('spm-newp').innerText);
    expect(/New Sponsors/.test(sp) && !/Wingtip/.test(sp), 'New Prospects changed the New Sponsors panel');
    await portal.click('#pl-newp [data-npk=""]'); await portal.click('#pl-newp [data-npp="this"]');
  });
  await check('prospects can be narrowed to a summit, and a summit prospect says which summit', async () => {
    await P(portal, () => { ['d-close','bd-close','ld-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
    await portal.click('.tab[data-view="flow"]'); await portal.waitForTimeout(300);
    await portal.click('[data-ftype="summit"]'); await portal.click('[data-fgroup="prospects"]'); await portal.waitForTimeout(250);
    if (await P(portal, () => document.getElementById('flow-mine').classList.contains('on'))) await portal.click('#flow-mine');
    await portal.selectOption('#flow-owner', ''); await portal.waitForTimeout(200);
    expect(!(await P(portal, () => !!document.querySelector('#flow-body select'))), 'the list still has a picker in a row');
    /* set on the prospect in its company card */
    await portal.click('#flow-body tr[data-fid="lead-t-1"]'); await portal.waitForTimeout(500);
    const cpick = '#co-panel select[data-leadsummit="lead-t-1"]';
    expect(await portal.isVisible(cpick), 'the company card has no Which Summit for the prospect');
    const opt = await P(portal, s => [...document.querySelector(s).options].map(o => o.value).find(v => /Spring/.test(v)), cpick);
    await portal.selectOption(cpick, opt); await portal.waitForTimeout(1200);
    expect(((await fileOf('leads')).docs['lead-t-1'] || {}).summit === opt, 'the summit was not saved on the prospect');
    await P(portal, () => { ['ld-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
    await portal.click('.tab[data-view="flow"]'); await portal.waitForTimeout(300);
    const listed = await P(portal, () => (document.querySelector('#flow-body tr[data-fid="lead-t-1"]') || {}).innerText || '');
    expect(listed.indexOf(opt.replace(/ Summit$/, '')) >= 0, 'the list does not show the summit set on the card: ' + listed);
    await portal.selectOption('#flow-what', opt); await portal.waitForTimeout(250);
    let rows = await P(portal, () => document.getElementById('flow-body').innerText);
    expect(/Wingtip Servicing/.test(rows) && !/Newco Lending Test/.test(rows) && !/Litware Group/.test(rows), 'the summit filter is wrong: ' + rows.slice(0, 300));
    const band = await P(portal, () => document.getElementById('flow-band').innerText);
    expect(/Prospect Value/i.test(band) && /Prospects by Summit/i.test(band) && /Follow-Ups/i.test(band), 'the prospects band is missing parts: ' + band.slice(0, 200));
    await portal.selectOption('#flow-what', '');
    /* a follow-up bucket narrows the list to those prospects */
    await portal.click('#flow-band [data-ffu="none"]'); await portal.waitForTimeout(250);
    rows = await P(portal, () => [...document.querySelectorAll('#flow-body tr[data-fid]')].map(r => r.getAttribute('data-fid')));
    expect(rows.length && rows.indexOf('lead-t-1') < 0, 'No Follow-Up Set lists a prospect that has one: ' + rows.join(', '));
    await portal.click('#flow-groups [data-ffu=""]'); await portal.waitForTimeout(200);
    /* the old Prospects address opens the Pipeline on its prospects */
    await P(portal, () => { const t = document.querySelector('.tab[data-view="spm"]'); if (t) t.click(); });
    await P(portal, () => { const a = document.createElement('a'); a.className = 'hm-em'; a.setAttribute('data-go', 'plist'); document.body.appendChild(a); a.click(); a.remove(); });
    await portal.waitForTimeout(300);
    expect(await P(portal, () => document.getElementById('view-flow').classList.contains('on')), 'going to Prospects did not open the Pipeline');
    await portal.click('[data-fgroup="open"]');
  });
  await check('Sponsors and Prospects works like Member 360: tabs, filters, outstanding by summit', async () => {
    await toCos('Sponsor');
    let rows = await P(portal, () => document.getElementById('spm-rows').innerText);
    expect(/Northwind Lending/.test(rows) && !/Wingtip Servicing/.test(rows), 'the Current tab is not just sponsors');
    await toCos('');
    rows = await P(portal, () => document.getElementById('spm-rows').innerText);
    expect(!/Wingtip Servicing/.test(rows) && /Northwind Lending/.test(rows), 'the Sponsors page lists prospects (they belong on Prospects)');
    expect(!(await P(portal, () => !!document.querySelector('#spm-life [data-spmlife="Prospect"]'))), 'the Sponsors page still has a Prospect tab');
    /* a summit filter: Winter 2027 sponsors, a 2027 Series one included */
    await toCos('Sponsor'); await portal.selectOption('#spm-what', 'Winter 2027'); await portal.waitForTimeout(200);
    rows = await P(portal, () => document.getElementById('spm-rows').innerText);
    expect(/Northwind Lending/.test(rows) && /Contoso Mortgage/.test(rows), 'the Winter 2027 filter is wrong: ' + rows.slice(0, 200));
    /* outstanding, by summit: Fall 2027 has Coho Lending invoiced from the Registration Desk */
    const band = await P(portal, () => document.getElementById('spm-band').innerText);
    expect(/Outstanding/i.test(band), 'the band does not show what is outstanding');
    await portal.click('[data-spmowe="Fall 2027"]'); await portal.waitForTimeout(250);
    rows = await P(portal, () => document.getElementById('spm-rows').innerText);
    expect(/Coho Lending Test/.test(rows) && /\$7,500/.test(rows) && !/Northwind Lending/.test(rows), 'Fall 2027 outstanding is wrong: ' + rows.slice(0, 300));
    /* the AI Webinar Series' outstanding */
    await portal.click('[data-spmowe="type:ai-webinar"]'); await portal.waitForTimeout(250);
    rows = await P(portal, () => document.getElementById('spm-rows').innerText);
    expect(/Fourth Coffee Test/.test(rows), 'the AI Webinar Series outstanding does not list Fourth Coffee');
    await toCos('Sponsor');
  });
  await check('MISMO Media ticks the LinkedIn post and the Mic\'d Up invitation it has done', async () => {
    const t = await P(portal, () => { document.querySelector('.tab[data-view="benefits"]').click(); return new Promise(r => setTimeout(() => r(document.getElementById('view-benefits').innerText), 600)); });
    const rec = await P(portal, () => document.body.innerText.length);
    await openRec('app-t-paid'); await portal.waitForTimeout(400);
    const dr = await P(portal, () => document.getElementById('drawer').innerText);
    expect(/posted on LinkedIn[^)]*MISMO Media/.test(dr), 'the LinkedIn post MISMO Media recorded is not ticked on Northwind: ' + (dr.match(/LinkedIn[^\n]*\n[^\n]*\n[^\n]*/) || [''])[0]);
    expect(/invited to Mic.d Up[^)]*MISMO Media/.test(dr), 'the Mic\'d Up invitation MISMO Media recorded is not ticked');
    await P(portal, () => { ['d-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
  });
  await check('searching a company opens its company card, once per company, even by its contact', async () => {
    const find = async (q) => {
      await P(portal, (q) => { const b = document.getElementById('nav-search'); b.value = q; b.dispatchEvent(new Event('input', {bubbles:true})); }, q);
      await portal.waitForTimeout(400);
      return P(portal, () => [...document.querySelectorAll('#nav-hits .rh')].map(b => b.querySelector('b').textContent + ' | ' + ((b.querySelector('i') || {}).textContent || '')));
    };
    const nw = await find('northwind');
    expect(nw.filter(h => /^Northwind Lending/.test(h)).length === 1, 'Northwind is not listed exactly once: ' + JSON.stringify(nw));
    const byContact = await find('avery test');
    expect(byContact.some(h => /^Northwind Lending .*contact Avery Test/.test(h)), 'searching the contact does not find the company: ' + JSON.stringify(byContact));
    await P(portal, () => document.querySelector('#nav-hits .rh').click()); await portal.waitForTimeout(500);
    const st = await P(portal, () => ({panel:document.getElementById('co-panel').classList.contains('on'),
      name:(document.querySelector('#cp-body .cp-band') || {}).innerText || '',
      docked:!!document.querySelector('#co-panel .drawer.docked'),
      drawer:['drawer','lead-drawer','bill-drawer'].some(id => document.getElementById(id).classList.contains('on'))}));
    expect(st.panel && /Northwind Lending/.test(st.name), 'the company card did not open: ' + JSON.stringify(st).slice(0, 200));
    expect(!st.docked && !st.drawer, 'a sponsorship record opened instead of just the company card');
    await P(portal, () => { const b = document.getElementById('nav-search'); b.value = ''; b.dispatchEvent(new Event('input', {bubbles:true})); document.getElementById('co-close').click(); });
  });
  /* 'a summit prospect can be tied to a summit' (the retired Summit-first page) is covered by the Prospects check above (November 21, 2026) */
  await check('a company record shows its emails and sponsorships, and takes a note and an owner', async () => {
    await toCos('Sponsor');
    await portal.click('#spm-rows [data-spco="northwindlending"]'); await portal.waitForTimeout(500);
    const band = await P(portal, () => document.querySelector('#cp-body .cp-band').innerText);
    expect(/Northwind Lending/.test(band) && /\$15,000/.test(band), 'the company band is wrong: ' + band.slice(0, 200));
    await portal.click('[data-cotab="activity"]');
    const act = await P(portal, () => document.querySelector('#cp-body .cp-panel').innerText);
    expect(/Badge artwork/.test(act), 'the email to mismosponsor@ is not in the company\'s activity');
    /* Log a Touchpoint: a call about the summit, with a follow-up date (Northwind has no open prospect, so it stays on the touchpoint) */
    await portal.click('[data-conote]');
    /* the form puts the cursor in What Happened a moment after it opens; typing before that can land Next Step there */
    await until(portal, () => document.activeElement && document.activeElement.id === 'cp-note');
    await portal.selectOption('#cp-tptype', 'Call'); await portal.selectOption('#cp-tpabout', 'summit');
    await portal.fill('#cp-note', 'Called about Spring, automated check');
    await portal.fill('#cp-tpnext', 'Send the Spring options'); await portal.fill('#cp-tpdue', await P(portal, () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }));
    await portal.click('[data-conotesave]'); await portal.waitForTimeout(1500);
    const notes = Object.entries((await fileOf('touchpoints')).docs).map(([id, t]) => Object.assign({id}, t)).filter(t => t.co === 'northwindlending' && t.type === 'Call');
    const tp = notes.find(t => /automated check/.test(t.summary));
    expect(tp && tp.about === 'summit' && tp.next && tp.next.text === 'Send the Spring options', 'the touchpoint was not saved with what it is about and its follow-up: ' + JSON.stringify(notes));
    await portal.click('[data-cotab="overview"]');
    const ov = await P(portal, () => document.querySelector('#cp-body .cp-panel').innerText);
    expect(/Follow-Ups/i.test(ov) && /Send the Spring options/.test(ov), 'the follow-up is not on the company');
    await P(portal, () => document.getElementById('co-close').click());
    await toFlow(); await portal.click('[data-fdrill="due"]'); await portal.waitForTimeout(250);
    const due = await P(portal, () => document.getElementById('flow-drill').innerText);
    expect(/Northwind Lending/.test(due), 'the follow-up is not in Follow-Ups Due on the Pipeline');
    await portal.click('#flow-drill [data-fdrill=""]');
    await toCos('Sponsor'); await portal.click('#spm-rows [data-spco="northwindlending"]'); await portal.waitForTimeout(400);
    await portal.click('[data-cotab="overview"]');
    await portal.click('#cp-body [data-tpdone="' + tp.id + '"]'); await portal.waitForTimeout(1200);
    const after = (await fileOf('touchpoints')).docs[tp.id];
    expect(after && after.next && after.next.done, 'Done did not clear the follow-up');
    await portal.selectOption('[data-coowner="northwindlending"]', 'Kelly Bradshaw'); await portal.waitForTimeout(1500);
    const co = ((await fileOf('companies')) || {docs:{}}).docs.northwindlending || {};
    expect(co.owner === 'Kelly Bradshaw', 'the company owner was not saved');
    await P(portal, () => document.getElementById('co-close').click());
  });

  await check('Home\'s Forwarded Emails tile lists only the emails that still need a company, and opens them', async () => {
    await P(portal, () => { ['d-close','bd-close','ld-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
    await portal.click('.tab[data-view="home"]'); await portal.waitForTimeout(400);
    const tile = await P(portal, () => (document.querySelector('#home-grid .hm-fwd') || {}).innerText || '');
    const need = await P(portal, () => Object.values(window.__practice.file('mailin').docs).filter(d => d.st === 'need').length);
    expect(/Forwarded Emails/i.test(tile) && new RegExp('\\b' + need + '\\s+needs? a company').test(tile), 'the tile does not count the emails needing a company (' + need + '): ' + tile.replace(/\n/g, ' | '));
    expect(!/logged this week/i.test(tile), 'the tile still counts emails logged this week');
    if (need) expect(/Pick a company/i.test(tile) && /Question/.test(tile), 'the email needing a company is not on the tile: ' + tile);
    await portal.click('#home-grid .hm-fwd'); await portal.waitForTimeout(600);
    const on = await P(portal, () => ({view: document.querySelector('#view-todo.on') ? 'todo' : '', tab: (document.querySelector('#aw-tabs .aw-tab.on') || {}).getAttribute ? document.querySelector('#aw-tabs .aw-tab.on').getAttribute('data-awt') : ''}));
    expect(on.view === 'todo' && on.tab === 'mail', 'the tile did not open the emails to pick: ' + JSON.stringify(on));
  });
  await check('Activity lists what the team did, with Member 360\'s boxes, band and filters', async () => {
    await portal.click('.tab[data-view="activity"]'); await portal.waitForTimeout(1200);
    const v = await P(portal, () => ({tiles: document.getElementById('act-tiles').innerText, band: document.getElementById('act-band').innerText, list: document.getElementById('act-list').innerText}));
    expect(/Changes Saved/.test(v.tiles) && /Touchpoints/.test(v.tiles) && /Forwarded Emails/.test(v.tiles) && /People Active/.test(v.tiles), 'the Activity boxes are missing: ' + v.tiles.slice(0, 200));
    expect(/Last 14 Days/i.test(v.band) && /Who Did What/i.test(v.band) && /Kind of Work/i.test(v.band), 'the Activity band is missing parts');
    expect(/You\s+logged a call/.test(v.list) && /Northwind Lending/.test(v.list), 'the touchpoint logged in these checks is not on Activity: ' + v.list.slice(0, 300));
    expect(!/^(Sponsorship Portal|Online prospectus|system)\b/m.test(v.list.replace(/^\d+:\d+ [AP]M\s*/gm, '')), 'Activity lists things the portal did on its own');
    await portal.click('#act-tiles [data-actk="tp"]'); await portal.waitForTimeout(300);
    const tp = await P(portal, () => ({what: document.getElementById('act-what').value, list: document.getElementById('act-list').innerText}));
    expect(tp.what === 'tp' && /logged a call/.test(tp.list) && !/queued to email/.test(tp.list), 'the Touchpoints box did not filter the list');
    await portal.selectOption('#act-what', '');
  });
  await check('System Health checks the feeds, the email flow, saves and the rule checks, and keeps the result', async () => {
    expect(await P(portal, () => !document.getElementById('tab-health').hidden), 'System Health is not in the menu for Jonna');
    /* CN-120: another admin doesn't see System Health or its count */
    const other = await P(portal, () => { const w = window.ResourcesSession.current(), was = w.email; w.email = 'amoses@mismo.org'; window.__health.paint();
      const hid = document.getElementById('tab-health').hidden; w.email = was; window.__health.paint(); return hid; });
    expect(other, 'System Health shows in the menu for an admin who is not Jonna');
    expect(await P(portal, () => !document.getElementById('money-stamp').classList.contains('stale')), 'the MISMO Money date in the left panel is still marked late (CN-120)');
    await portal.click('.tab[data-view="health"]'); await portal.waitForTimeout(300);
    await portal.click('#hl-now'); await until(portal, () => !document.getElementById('hl-now').disabled, 20000);
    const v = await P(portal, () => ({feeds: document.getElementById('hl-feeds').innerText, email: document.getElementById('hl-email').innerText, saves: document.getElementById('hl-saves').innerText, checks: document.getElementById('hl-checks').innerText, rules: document.getElementById('hl-rules').innerText}));
    expect(/MISMO Money Payments/.test(v.feeds) && /Prospectus Applications/.test(v.feeds) && /mismosponsor@ Mailbox/.test(v.feeds) && /Registration Desk/.test(v.feeds) && /MISMO Media Benefits/.test(v.feeds) && /Member 360 Sponsorship List/.test(v.feeds), 'a feed is missing from System Health: ' + v.feeds.slice(0, 300));
    expect(/Team Emails Flow/.test(v.email) && /Failed Emails/.test(v.email), 'the email checks are missing');
    expect(/Failed Saves/.test(v.saves) && /[1-9][0-9]* failed saves?/.test(v.saves), 'the failed save from these checks is not on System Health: ' + v.saves.slice(0, 200));
    expect(/Rule Checks/.test(v.rules) && /All \d+ pass/.test(v.rules), 'a rule check is failing: ' + v.rules.slice(0, 600));
    expect(/Background Work/.test(v.checks) && /This Page/.test(v.checks), 'the robot or the version is missing from Checks');
    const main = (((await fileOf('health')) || {docs: {}}).docs || {}).main;
    expect(main && main.checkedAt && main.checkedBy, 'the shared check was not kept in data/health.json');
    /* CN-180: the same check is written for the Failure Watcher in its format, only what isn't fine */
    const rep = await fileOf('health-report');
    expect(rep && rep.system === 'Sponsorship Portal' && Date.parse(rep.checkedAt) > Date.now() - 36e5 && Array.isArray(rep.problems), 'data/health-report.json was not written by the check: ' + JSON.stringify(rep).slice(0, 300));
    const shown = await P(portal, () => window.__health.check().then(r => (r || []).filter(x => x.level === 'bad' || x.level === 'warn').map(x => x.key + ':' + (x.level === 'bad' ? 'red' : 'amber')).sort()));
    const rep2 = await fileOf('health-report');
    const inRep = rep2.problems.map(p => p.key + ':' + p.level).sort();
    expect(JSON.stringify(inRep) === JSON.stringify(shown), 'the health report does not list the same problems System Health shows: ' + JSON.stringify(inRep) + ' vs ' + JSON.stringify(shown));
    expect(rep2.problems.every(p => p.key && p.name && /^(red|amber)$/.test(p.level) && p.note && !/\d+ (hours|min)/.test(p.note) && p.details && !isNaN(Date.parse(p.since))), 'a health report problem is missing a field or its note counts hours: ' + JSON.stringify(rep2.problems).slice(0, 400));
    expect(rep2.problems.length > 0, 'the practice data shows no problems, so the report could not be checked (the failed save above should be one)');
    const fs1 = rep2.problems.find(p => p.key === 'saves-failed'), fs0 = rep.problems.find(p => p.key === 'saves-failed');
    expect(!fs0 || !fs1 || fs0.since === fs1.since, 'the same problem got a new since date from one check to the next');
    expect(await P(portal, () => /Failure Watcher/.test(document.getElementById('hl-checks').innerText)), 'System Health does not say its problems go to the Failure Watcher');
  });
  await check('the save relay\'s page errors from the last 24 hours are a Warning on System Health and in the health report (CN-619)', async () => {
    const get = () => P(portal, () => { window.__health.restore(); return window.__health.check().then(r => (r || []).find(x => x.key === 'relay-page-errors')); });
    const none = await get();
    expect(none && none.level === 'ok', 'with no errors file the line is not fine: ' + JSON.stringify(none));
    await P(portal, () => { const s = JSON.parse(JSON.stringify({ errors: [{ page: 'spring', msg: 'Made-up error \u2013 test', last: new Date().toISOString(), count: 2 }, { page: 'fall', msg: 'Old', last: '2020-01-01T00:00:00Z', count: 1 }] })); window.__practice.write('health/errors', d => Object.assign(d, s)); });
    const row = await get();
    expect(row && row.level === 'warn' && /^1 kind of page error \(spring: Made-up error \u2013 test\)$/.test(row.note), 'a recent relay page error is not a Warning: ' + JSON.stringify(row));
    const rep = await fileOf('health-report');
    expect(rep.problems.some(p => p.key === 'relay-page-errors' && p.level === 'amber'), 'it is not in data/health-report.json: ' + JSON.stringify(rep.problems).slice(0, 300));
    await P(portal, () => window.__practice.write('health/errors', d => { d.errors = []; }));
    await get();
  });
  await check('a data file over 70% of the relay\'s 1 MB limit is a Problem on System Health and in the health report, by name and size (CN-278)', async () => {
    const st0 = await P(portal, () => { window.__health.restore(); return window.__health.check().then(r => (r || []).find(x => x.key === 'storage')); });
    expect(st0 && st0.level === 'ok' && /% of 1 MB/.test(st0.note), 'the Storage line is missing or not fine with the practice data: ' + JSON.stringify(st0));
    await P(portal, () => window.__practice.write('touchpoints', d => { d.padding = 'x'.repeat(720000); }));
    const st = await P(portal, () => { window.__health.restore(); return window.__health.check().then(r => (r || []).find(x => x.key === 'storage')); });
    expect(st && st.level === 'bad' && /data\/touchpoints\.json is 7\d\d,\d{3} bytes/.test(st.note), 'a 720,000-byte file is not a Problem naming it and its size: ' + JSON.stringify(st));
    const rep = await fileOf('health-report');
    expect(rep.problems.some(p => p.key === 'storage' && p.level === 'red' && /touchpoints/.test(p.note)), 'the storage Problem is not in data/health-report.json: ' + JSON.stringify(rep.problems).slice(0, 300));
    await P(portal, () => window.__practice.write('touchpoints', d => { delete d.padding; }));
    await P(portal, () => { window.__health.restore(); return window.__health.check(); });
  });
  await check('payment reminders start only from the record, with the invoice attached, and can be stopped', async () => {
    let ob = ((await fileOf('outbox')) || {docs: {}}).docs || {};
    expect(!Object.keys(ob).some(id => /^(bpd|wgpd)-/.test(id)), 'a payment reminder went out before anyone pressed Start');
    await openRec('wg-t-late');
    let sect = await P(portal, () => document.getElementById('bill-drawer').innerText);
    expect(/Payment Follow-Ups/i.test(sect) && /Add the invoice PDF first/.test(sect), 'the record does not ask for the invoice PDF first: ' + (sect.match(/Payment Follow-Ups[\s\S]{0,300}/i) || [''])[0]);
    expect(await P(portal, () => { const b = document.querySelector('#bill-drawer [data-wgchase="on"]'); return !!b && b.disabled; }), 'Start is not held back until there is an invoice PDF');
    const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
    await portal.setInputFiles('#bill-drawer input[data-invpdf]', {name: 'Invoice 7000123.pdf', mimeType: 'application/pdf', buffer: pdf});
    await portal.waitForTimeout(1500);
    const inv = await fileOf('invoice-wg-t-late');
    expect(inv && inv.name === 'Invoice 7000123.pdf' && inv.data, 'the invoice PDF was not kept');
    await portal.click('#bill-drawer [data-wgchase="on"]'); await portal.waitForTimeout(3500);
    ob = ((await fileOf('outbox')) || {docs: {}}).docs || {};
    const mine = Object.entries(ob).filter(([id]) => /^bpd-/.test(id));
    expect(mine.length === 1 && mine[0][0] === 'bpd-wg-t-late-1', 'expected one reminder after Start: ' + JSON.stringify(mine.map(x => x[0])));
    const o = mine.length ? mine[0][1] : {};
    expect(o.to === 'jamie@alpine-ski.test' && /jcritchley@mismo\.org/.test(o.cc) && /amoses/.test(o.cc) && /kbradshaw/.test(o.cc), 'the reminder is not to the contact with Jonna, Amy and Kelly copied: ' + o.to + ' / ' + o.cc);
    expect(/Friendly Reminder/.test(o.subject) && /7000123/.test(o.subject), 'the subject is wrong: ' + o.subject);
    expect(o.fromBox === 'mismosponsor@mismo.org', 'the reminder is not sent from mismosponsor@: ' + o.fromBox);
    expect(/friendly reminder/.test(o.bodyText) && /attached the invoice/.test(o.bodyText) && /\$6,000/.test(o.bodyText) && /<br>/.test(o.bodyHtml), 'the message is not the friendly reminder with the invoice');
    // sponsor emails wear MISMO's email look (Jonna, Dec 7, 2026: Cotality's reminder went out as plain text)
    expect(/mismo-logo-email\.png/.test(o.bodyHtml) && /#0d314c/.test(o.bodyHtml) && /Payment Reminder/.test(o.bodyHtml) && /friendly reminder/.test(o.bodyHtml) && /7000123/.test(o.bodyHtml) && /\$6,000/.test(o.bodyHtml) && /mailto:mismosponsor@mismo\.org/.test(o.bodyHtml), 'the reminder is not in the MISMO email look with its text and invoice details');
    // CN-721: the entry holds only a reference; the bytes ride once in the list copy the flow reads
    const oL = (((await fileOf('outbox')).list || []).find(x => x.id === 'bpd-wg-t-late-1')) || {};
    expect(!o.attachments && o.attachmentRefs && o.attachmentRefs[0] && o.attachmentRefs[0].store === 'invoice-wg-t-late', 'the outbox entry still holds the invoice bytes, or has no reference: ' + JSON.stringify(Object.keys(o)));
    expect(oL.attachments && oL.attachments[0] && oL.attachments[0].Name === 'Invoice 7000123.pdf' && oL.attachments[0].ContentBytes && oL.attachments[0].ContentBytes['$content-type'] === 'application/pdf' && /^JVBERi0/.test(oL.attachments[0].ContentBytes['$content'] || ''), 'the invoice is not attached in the list copy the flow reads');
    // CN-721: sent entries over 30 days old move into a monthly file
    await P(portal, () => window.__practice.write('outbox', d => { d.docs['ob-t-old'] = {kind: 'status', status: 'sent', queuedAt: '2026-10-05T12:00:00.000Z', appNo: 'x'}; }));
    await P(portal, () => window.__practice.write('outbox-sent', d => { (d.list = d.list || []).push({id: 'ob-t-old', sentAt: '2026-10-05T12:01:00.000Z'}); }));
    await P(portal, () => window.__outboxTrim()); await portal.waitForTimeout(3000);
    expect(!(((await fileOf('outbox')) || {docs: {}}).docs || {})['ob-t-old'], 'an old sent email stayed in the live outbox');
    expect((((await fileOf('outbox-2026-10')) || {docs: {}}).docs || {})['ob-t-old'], 'an old sent email did not reach its monthly file');
    const r = ((await fileOf('workgroups')).docs || {})['wg-t-late'] || {};
    expect(r.chaseOn === true && r.chaseBy && r.followUpCount === 1 && (r.followUps || []).length === 1, 'Start and the reminder are not recorded on the sponsorship');
    sect = await P(portal, () => document.getElementById('bill-drawer').innerText);
    expect(/Follow-ups are on/.test(sect) && /Reminder 1 emailed to jamie@alpine-ski\.test/.test(sect) && /Next one:/.test(sect), 'the record does not show the reminders: ' + (sect.match(/Payment Follow-Ups[\s\S]{0,400}/i) || [''])[0]);
    expect(await P(portal, () => [...document.querySelectorAll('#bill-drawer label')].some(l => /Billing Contact Email/i.test(l.textContent))), 'there is no Billing Contact Email on the record');
    // the invoice email someone sends from the record wears the same look, with their words as written
    const typed = await P(portal, () => { const t = document.querySelector('#bill-drawer [data-bkey="draftBody"]'); return t ? t.value : ''; });
    await P(portal, () => document.getElementById('bd-send').click()); await portal.waitForTimeout(2500);
    ob = ((await fileOf('outbox')) || {docs: {}}).docs || {};
    const inv1 = (Object.entries(ob).filter(([id]) => /^ob-wg90002-/.test(id)).map(x => x[1]).pop()) || {};
    expect(typed && inv1.bodyText === typed.replace(/[<>]/g, '').slice(0, 6000), 'the invoice email text is not what was on the record');
    expect(/mismo-logo-email\.png/.test(inv1.bodyHtml || '') && /Your MISMO Sponsorship Invoice/.test(inv1.bodyHtml || '') && /7000123|\$6,000/.test(inv1.bodyHtml || ''), 'the invoice email is not in the MISMO email look: ' + String(inv1.bodyHtml || '').slice(0, 200));
    await portal.click('#bill-drawer [data-wgchase="off"]'); await portal.waitForTimeout(1200);
    expect(((((await fileOf('workgroups')).docs || {})['wg-t-late']) || {}).chaseOn === false, 'Stop Follow-Ups was not saved');
    await P(portal, () => { ['bd-close','co-close'].forEach(id => { const c = document.getElementById(id); if (c && c.offsetParent) { c.click(); const u = document.getElementById('uns-dlg'); if (u && u.open) document.getElementById('uns-discard').click(); } }); });
    const after = Object.keys(((await fileOf('outbox')) || {docs: {}}).docs || {}).filter(id => /^bpd-/.test(id));
    expect(after.length === 1, 'a second reminder went out before 10 business days: ' + after.join(', '));
  });
  await check('nothing reaches a real address', async () => {
    const out = [...new Set(portal.outside)];
    expect(!out.length, 'the page tried to reach ' + out.join(', ') + ' (' + [...new Set(portal.outsideWhy || [])].join('; ') + ')');
    const blocked = (await P(portal, () => window.__practice.sent())).filter(x => x.kind === 'blocked');
    expect(!blocked.length, blocked.map(x => x.text).join('; '));
    expect(!portal.errors.length, 'page errors: ' + portal.errors.join(' | '));
  });
  await portal.ctx.close();

  if (!HAVE_PROS) {
    console.log('\n(Prospectus checks skipped: no Sponsorship-Prospectus folder at ' + PROS + ')');
  } else {
    console.log('\nProspectuses');
    const PAGES = [
      { url: '/Sponsorship-Prospectus/', name: '2027 Series and Winter', col: 'Winter Summit', programs: ['Winter Summit', 'Summit Series'] },
      { url: '/Sponsorship-Prospectus/spring-2027/', name: 'Spring 2027', col: 'Spring Summit', programs: ['Spring Summit'] },
      { url: '/Sponsorship-Prospectus/fall-2027/', name: 'Fall 2027', col: 'Fall Summit', programs: ['Fall Summit'] },
      { url: '/Sponsorship-Prospectus/spring-fall-2027/', name: 'Spring & Fall 2027', col: 'Spring & Fall Summits', programs: ['Summit Series'], package: 'springfall', price: 9000 }
    ];
    /* the availability table's cell for one opportunity under one column ("Winter Summit", "Summit Series", ...) */
    const cell = (page, opp, col) => P(page, ([opp, col]) => {
      const t = document.querySelector('.snap-table'); if (!t) return '';
      const heads = [...t.querySelectorAll('thead th')].map(th => th.textContent.trim());
      const i = heads.findIndex(h => h.indexOf(col) >= 0);
      const r = [...t.querySelectorAll('tbody tr')].find(tr => tr.children[0].textContent.trim() === opp);
      return (r && i >= 0 && r.children[i]) ? r.children[i].textContent.replace(/\s+/g, ' ').trim() : '(no ' + col + ' column for ' + opp + ')';
    }, [opp, col]);
    for (const pg of PAGES) {
      const page = await open(pg.url + '?practice', { wait: 1500 });
      await check(pg.name + ': opens with no errors and reads availability', async () => {
        expect(!page.errors.length, 'page errors: ' + page.errors.join(' | '));
        const stamp = await P(page, () => (document.getElementById('avail-stamp') || {}).textContent || '');
        expect(/just now|Checked/i.test(stamp), 'availability was not read from the list (it says "' + stamp + '")');
      });
      await check(pg.name + ': sold slots show at the right summit only', async () => {
        /* practice data: a Series Workshop (all three summits), Spring-only Event App, Fall-only Session Introduction */
        const work = await cell(page, 'Workshop Sponsor', pg.col);
        const app = await cell(page, 'Event App Sponsor', pg.col);
        const intro = await cell(page, 'Session Introduction', pg.col);
        expect(/1 sold/i.test(work), 'the Series Workshop sale is not counted at ' + pg.col + ': "' + work + '"');
        if (pg.package) {
          /* a package needs the slot free at both: Spring's sale and Fall's sale both count */
          expect(/^sold$/i.test(app), 'Spring\'s Event App sale does not make the package sold: "' + app + '"');
          expect(/1 sold/i.test(intro), 'Fall\'s Session Introduction sale is not counted on the package: "' + intro + '"');
          return;
        }
        if (pg.col === 'Spring Summit') expect(/^sold$/i.test(app), 'Spring\'s Event App sale is not shown as sold: "' + app + '"');
        else expect(/available/i.test(app) && !/sold/i.test(app), 'Spring\'s Event App sale shows at ' + pg.col + ': "' + app + '"');
        if (pg.col === 'Fall Summit') expect(/1 sold/i.test(intro), 'Fall\'s Session Introduction sale is not counted: "' + intro + '"');
        else expect(!/sold/i.test(intro), 'Fall\'s Session Introduction sale shows at ' + pg.col + ': "' + intro + '"');
        if (pg.col === 'Winter Summit') {
          /* a Series slot has to be free at all three summits, so a sale at any one of them takes it */
          const s1 = await cell(page, 'Session Introduction', 'Summit Series'), s2 = await cell(page, 'Event App Sponsor', 'Summit Series');
          expect(/1 sold/i.test(s1), 'the Series column ignores Fall\'s Session Introduction sale: "' + s1 + '"');
          expect(/^sold$/i.test(s2), 'the Series column ignores Spring\'s Event App sale: "' + s2 + '"');
        }
      });
      await check(pg.name + ': an application goes through with the right summit and price', async () => {
        await P(page, () => document.getElementById('reserve').scrollIntoView());
        if (await page.isVisible('[data-program="winter"], .opt-card[data-value="winter"]').catch(() => false)) {
          await page.click('.opt-card[data-value="winter"]').catch(() => {});
        }
        await page.click('#tier-options .opt-card[data-value="bronze"]');
        await page.click('#opp-options .opt-card:has-text("Afternoon Snack")');
        await page.click('.day-chip:not([disabled]) >> nth=0');
        await page.fill('#f-company', 'Check ' + pg.name);
        await page.fill('#f-contact', 'Pat Check'); await page.fill('#f-email', 'pat@example.org'); await page.fill('#f-phone', '555-0100');
        const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
        await page.setInputFiles('#f-logo', { name: 'logo.png', mimeType: 'image/png', buffer: png });
        await page.waitForTimeout(300);
        await page.fill('#f-signer-name', 'Pat Check'); await page.fill('#f-signer-title', 'VP'); await page.fill('#f-signer-date', '2026-11-07');
        await page.check('#f-agree');
        await page.waitForTimeout(3000);   // a person takes more than five seconds; quicker is held as likely spam
        await page.click('#submit-btn');
        await page.waitForTimeout(1200);
        const sub = (await P(page, () => window.__practice.sent())).find(x => x.kind === 'intake');
        expect(sub, 'nothing reached the Intake flow');
        const p = sub.payload;
        expect(pg.programs.indexOf(p.program) >= 0, 'program sent was "' + p.program + '", expected ' + pg.programs.join(' or '));
        const price = Number(String(p.price).replace(/[^0-9.]/g, ''));
        const want = pg.price || (p.program === 'Summit Series' ? 13500 : 5000);
        if (pg.package) expect(p.package === pg.package && p.summits === 'Spring,Fall', 'the package was sent as "' + p.package + '" for "' + p.summits + '"');
        expect(price === want, 'price sent was ' + p.price + ', the catalog says ' + want);
        expect(p.agreed && p.signerName === 'Pat Check', 'the signature was not sent');
        expect(p.contractVersion === '2027-v1', 'the contract version sent was "' + p.contractVersion + '"');
        expect(p.hp === '' && p.secondsOnPage >= 5, 'the spam signs were not sent as a person would send them (box "' + p.hp + '", ' + p.secondsOnPage + ' seconds)');
        /* once submitted, the page's PDF carries what was signed (Guidehouse's PDF had no signature, November 23, 2026) */
        await page.emulateMedia({ media: 'print' });
        const signed = await P(page, () => { const b = document.getElementById('signed-print');
          return { shown: !!b && getComputedStyle(b).display !== 'none', txt: b ? b.innerText : '', btn: !!document.getElementById('signed-pdf-btn') }; });
        await page.emulateMedia({ media: 'screen' });
        expect(signed.shown && /Pat Check/.test(signed.txt) && /VP/.test(signed.txt) && /2027-v1/.test(signed.txt), 'the PDF after submitting has no signature: "' + signed.txt.slice(0, 120) + '"');
        expect(signed.btn, 'the confirmation has no Save a Signed Copy (PDF) button');
        expect(!page.errors.length, 'page errors: ' + page.errors.join(' | '));
      });
      await check(pg.name + ': the application arrives in the portal on the right summit', async () => {
        const portal2 = await open('/sponsorship/?practice', { ctx: page.ctx });
        const a = await appBy(portal2, x => x.company === 'Check ' + pg.name);
        expect(a, 'the portal did not pick it up from the inbox');
        const want = pg.name === 'Spring 2027' ? 'Spring 2027' : pg.name === 'Fall 2027' ? 'Fall 2027' : /Series|Winter/;
        expect(want instanceof RegExp ? want.test(a.event) : a.event === want, 'it was filed under "' + a.event + '"');
        if (pg.package) {
          const lines = (a.custom || []).map(l => l.s + ' ' + l.tier + ' ' + l.opp + ' ' + (l.day || '')).join(' | ');
          expect(a.package === pg.package && (a.custom || []).length === 2 && a.custom.every(l => l.tier === 'BRONZE' && /Afternoon Snack/.test(l.opp) && l.day),
            'the package did not become Spring and Fall lines with the day: ' + lines);
          expect(Number(a.amountDue) === pg.price && !a.priceFlag, 'amount due ' + a.amountDue + (a.priceFlag ? ', flagged: ' + a.priceFlag : ''));
        }
        expect(!portal2.errors.length, 'portal errors: ' + portal2.errors.join(' | '));
      });
      await check(pg.name + ': nothing reaches a real address', async () => {
        const out = [...new Set(page.outside)];
        expect(!out.length, 'the page tried to reach ' + out.join(', ') + ' (' + [...new Set(page.outsideWhy || [])].join('; ') + ')');
      });
      await page.ctx.close();

      const pdf = await open(pg.url + '?practice', { wait: 1200 });
      await check(pg.name + ': Download PDF leaves out the form and says where to apply', async () => {
        expect(await pdf.isVisible('#pdf-btn'), 'there is no Download PDF button');
        await pdf.evaluate(() => window.dispatchEvent(new Event('beforeprint')));
        await pdf.emulateMedia({ media: 'print' });
        const st = await P(pdf, () => ({
          reserve: getComputedStyle(document.getElementById('reserve')).display,
          agree: getComputedStyle(document.querySelector('.agree-block')).display,
          note: document.getElementById('print-note').innerText,
          noteShown: getComputedStyle(document.getElementById('print-note')).display }));
        expect(st.reserve === 'none' && st.agree === 'none', 'the application form or signing would be in the PDF');
        expect(st.noteShown !== 'none' && /apply online at/.test(st.note) && /20\d\d/.test(st.note), 'the PDF does not say the date and where to apply: ' + st.note);
        const bytes = (await pdf.pdf({ preferCSSPageSize: true, printBackground: true })).length;
        expect(bytes > 50000, 'the PDF came out empty');
      });
      await pdf.ctx.close();

      const phone = await open(pg.url + '?practice', { viewport: { width: 390, height: 844 }, wait: 1200 });
      await check(pg.name + ': fits a phone screen with no sideways scrolling', async () => {
        const w = await P(phone, () => document.documentElement.scrollWidth);
        expect(w <= 392, 'the page is ' + w + 'px wide on a 390px phone');
      });
      await phone.ctx.close();
    }

    console.log('\nMyMISMO app prospectus (Sponsorship-Prospectus/app/, November 27, 2026)');
    const APP = '/Sponsorship-Prospectus/app/?practice';
    const appPage = async (opts = {}) => {
      const pg = await open(APP + (opts.q || ''), Object.assign({ viewport: { width: 390, height: 844 }, wait: 1500 }, opts));
      await pg.addStyleTag({ content: '#practice-bar{display:none !important}' });
      return pg;
    };
    const app = await appPage();
    await check('app: opens with no errors, live availability, and Series and Winter until the portal publishes more', async () => {
      expect(!app.errors.length, 'page errors: ' + app.errors.join(' | '));
      const cards = await P(app, () => [...document.querySelectorAll('#prog-list .prog')].map(b => b.dataset.prog).join());
      expect(cards === 'series,winter', 'offers ' + cards);
      const st = await P(app, () => document.getElementById('avail-stamp').textContent);
      expect(/just now/.test(st), 'availability was not read: ' + st);
    });
    await check('app: counts availability exactly as each prospectus does', async () => {
      const A = JSON.parse(await P(app, () => JSON.stringify(window.__app.programs)));
      const pages = [['/Sponsorship-Prospectus/', ['winter', 'series']], ['/Sponsorship-Prospectus/spring-2027/', ['spring']],
        ['/Sponsorship-Prospectus/fall-2027/', ['fall']], ['/Sponsorship-Prospectus/spring-fall-2027/', ['springfall']]];
      const off = [];
      for (const [url, keys] of pages) {
        const pg = await open(url + '?practice', { wait: 1500 });
        const B = JSON.parse(await P(pg, () => JSON.stringify(window.__prospectus().tiers)));
        await pg.ctx.close();
        for (const k of keys) for (const tid of ['diamond', 'platinum', 'gold', 'silver', 'bronze']) {
          const x = A[k].tiers[tid], y = B[k][tid];
          if (x.price !== y.price) off.push(k + ' ' + tid + ' price ' + x.price + ' vs ' + y.price);
          if (!!x.soldOut !== !!y.soldOut) off.push(k + ' ' + tid + ' sold out');
          (y.opportunities || []).forEach((o, i) => {
            const q = (x.opportunities || [])[i] || {};
            if (q.name !== o.name || q.note !== o.note || !!q.sold !== !!o.sold || String(q.soldDays || '') !== String(o.soldDays || ''))
              off.push(k + ' ' + o.name + ': app "' + q.note + ' ' + (q.soldDays || '') + '", page "' + o.note + ' ' + (o.soldDays || '') + '"');
          });
        }
      }
      expect(!off.length, off.join('; '));
    });
    await check('app: shows exactly the contract wording the prospectus shows', async () => {
      const norm = h => h.replace(/\s+/g, ' ').trim();
      const a = fs.readFileSync(path.join(PROS, 'app', 'index.html'), 'utf8'), b = fs.readFileSync(path.join(PROS, 'index.html'), 'utf8');
      const ma = /<div class="sheet-bd contract-box" id="k-body" data-contract-version="([^"]+)">([\s\S]*?)<\/div>/.exec(a);
      const mb = /<div class="contract-box" data-contract-version="([^"]+)">([\s\S]*?)<\/div>/.exec(b);
      expect(ma && mb && ma[1] === mb[1] && norm(ma[2]) === norm(mb[2]), 'the app\'s contract differs from the prospectus\'s (' + (ma && ma[1]) + ' / ' + (mb && mb[1]) + ')');
    });
    await check('app: an application goes through, step by step, with the prospectus\'s fields, summit and price', async () => {
      await app.click('[data-prog="series"]'); await app.waitForTimeout(400);
      await app.click('#go'); await app.waitForTimeout(200);
      expect(await P(app, () => window.__app.step()) === 'level', 'Continue moved on with no level chosen');
      await app.click('[data-tier="platinum"]'); await app.click('#go'); await app.waitForTimeout(300);
      await app.click('[data-opp="reception"] .opp-row'); await app.waitForTimeout(200);
      await app.click('#go'); await app.waitForTimeout(200);
      expect(await P(app, () => window.__app.step()) === 'opp', 'Continue moved on with no day chosen');
      await app.click('.day:not([disabled]) >> nth=0'); await app.click('#go'); await app.waitForTimeout(300);
      await app.fill('#f-company', 'Check MyMISMO App'); await app.fill('#f-contact', 'Pat Check'); await app.fill('#f-email', 'pat@example.org'); await app.fill('#f-phone', '555-0100');
      await app.click('#go'); await app.waitForTimeout(200);
      expect(await P(app, () => window.__app.step()) === 'details', 'Continue moved on with no logo');
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
      await app.setInputFiles('#f-logo', { name: 'logo.png', mimeType: 'image/png', buffer: png }); await app.waitForTimeout(300);
      await app.click('#go'); await app.waitForTimeout(300);
      await app.fill('#f-signer-title', 'VP');
      await app.click('#go'); await app.waitForTimeout(200);
      expect(await P(app, () => window.__app.step()) === 'sign' && !(await P(app, () => window.__practice.sent())).some(x => x.kind === 'intake'), 'it was sent without agreeing to the contract');
      await app.click('#read-contract'); await app.waitForTimeout(400);
      expect(await app.isVisible('#k-done'), 'the full contract does not open');
      await app.click('#k-done'); await app.waitForTimeout(400);
      await app.check('#f-agree');
      await app.waitForTimeout(2500);
      await app.click('#go'); await app.waitForTimeout(1500);
      const sub = (await P(app, () => window.__practice.sent())).find(x => x.kind === 'intake');
      expect(sub, 'nothing reached the Intake flow');
      const p = sub.payload;
      const want = ['reference', 'submittedAt', 'source', 'program', 'summits', 'package', 'programLabel', 'tier', 'tierName', 'price', 'opportunity', 'day', 'multiDayInterest',
        'company', 'contactName', 'contactEmail', 'contactPhone', 'logoFileName', 'logoContentType', 'signerName', 'signerTitle', 'signedDate', 'agreed', 'contractVersion', 'hp', 'secondsOnPage'];
      const missing = want.filter(k => !(k in p));
      expect(!missing.length, 'the application is missing ' + missing.join(', '));
      expect(p.program === 'Summit Series' && p.summits === 'Winter,Spring,Fall' && p.tier === 'Platinum' && p.price === '$40,500', 'sent ' + p.program + ' / ' + p.summits + ' / ' + p.tier + ' / ' + p.price);
      expect(/^Reception Sponsor — (Monday|Tuesday)$/.test(p.opportunity) && p.day, 'opportunity sent: ' + p.opportunity);
      expect(p.signerName === 'Pat Check' && p.agreed && p.contractVersion === '2027-v1' && p.signedDate, 'the signature was not sent');
      expect(p.hp === '' && p.secondsOnPage >= 5, 'spam signs: box "' + p.hp + '", ' + p.secondsOnPage + ' seconds');
      expect(await P(app, () => window.__app.step()) === 'done' && /^SP-\d{8}-\w{4}$/.test(await P(app, () => document.getElementById('done-ref').textContent)), 'no confirmation with the reference');
      await app.emulateMedia({ media: 'print' });
      const pr = await P(app, () => { const b = document.getElementById('print'); return { shown: getComputedStyle(b).display !== 'none', txt: b.innerText }; });
      await app.emulateMedia({ media: 'screen' });
      expect(pr.shown && /Pat Check/.test(pr.txt) && /VP/.test(pr.txt) && /2027-v1/.test(pr.txt) && /Scope\./.test(pr.txt), 'the signed copy is missing the contract or signature');
      expect(!app.errors.length, 'page errors: ' + app.errors.join(' | '));
    });
    await check('app: the application arrives in the portal on the Series', async () => {
      const portal3 = await open('/sponsorship/?practice', { ctx: app.ctx });
      const a = await appBy(portal3, x => x.company === 'Check MyMISMO App');
      expect(a, 'the portal did not pick it up from the inbox');
      expect(/Series/.test(a.event), 'it was filed under "' + a.event + '"');
      expect(!portal3.errors.length, 'portal errors: ' + portal3.errors.join(' | '));
    });
    await check('app: nothing reaches a real address', async () => {
      const out = [...new Set(app.outside)];
      expect(!out.length, 'the page tried to reach ' + out.join(', '));
    });
    await app.ctx.close();
    await check('app: offers what the portal publishes (/sponsors/prospectus-app.json), and says so when nothing is', async () => {
      for (const [pages, want] of [[{ 'series-winter': false, spring: true, 'spring-fall': true }, 'spring,springfall'], [{ 'series-winter': false }, '']]) {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
        await ctx.route(u => !u.href.startsWith(ORIGIN), r => r.abort());
        await ctx.route('**/sponsors/prospectus-app.json*', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ pages }) }));
        const pg = await open(APP, { ctx, wait: 1500 });
        const got = await P(pg, () => [...document.querySelectorAll('#prog-list .prog')].map(b => b.dataset.prog).join());
        const none = await P(pg, () => document.getElementById('prog-list').innerText);
        await ctx.close();
        expect(got === want, 'with ' + JSON.stringify(pages) + ' it offers "' + got + '"');
        if (!want) expect(/open soon/.test(none), 'nothing published, and the page does not say so');
      }
    });
    await check('app: fits a 320px phone at every step with no sideways scrolling', async () => {
      const ctx = await browser.newContext({ viewport: { width: 320, height: 640 } });
      await ctx.route(u => !u.href.startsWith(ORIGIN), r => r.abort());
      const pg = await open(APP, { ctx, wait: 1500 });
      await pg.addStyleTag({ content: '#practice-bar{display:none !important}' });
      const wide = [];
      const w = async n => { const x = await P(pg, () => document.documentElement.scrollWidth); if (x > 322) wide.push(n + ' ' + x + 'px'); };
      await w('start');
      await pg.click('[data-prog="winter"]'); await pg.waitForTimeout(300); await w('level');
      await pg.click('[data-tier="bronze"]'); await pg.click('#go'); await pg.waitForTimeout(300);
      await pg.click('[data-opp="breakfast"] .opp-row'); await pg.waitForTimeout(200); await w('opportunity');
      await pg.click('.day:not([disabled]) >> nth=0'); await pg.click('#go'); await pg.waitForTimeout(300); await w('details');
      await ctx.close();
      expect(!wide.length, 'too wide: ' + wide.join(', '));
    });
    await check('the prospectuses and the app take only logos the website can show (PNG, JPG, WebP, SVG)', async () => {
      const eps = { name: 'logo.eps', mimeType: 'application/postscript', buffer: Buffer.from('%!PS-Adobe-3.0 EPSF-3.0') };
      const pg = await open('/Sponsorship-Prospectus/?practice', { wait: 1200 });
      const acc = await P(pg, () => document.getElementById('f-logo').getAttribute('accept'));
      await pg.setInputFiles('#f-logo', eps); await pg.waitForTimeout(300);
      const msg = await P(pg, () => document.getElementById('logo-msg').textContent);
      await pg.ctx.close();
      expect(!/eps|\.ai|pdf/i.test(acc) && /\.png/.test(acc) && /\.svg/.test(acc) && /\.jpg/.test(acc), 'the prospectus still offers: ' + acc);
      expect(/can.t be used/.test(msg), 'the prospectus took an EPS logo: ' + msg);
      const ap = await appPage();
      await ap.click('[data-prog="winter"]'); await ap.waitForTimeout(300);
      await ap.click('[data-tier="bronze"]'); await ap.click('#go'); await ap.waitForTimeout(300);
      await ap.click('[data-opp="livestream"] .opp-row').catch(() => {}); await ap.click('[data-opp="breakfast"] .opp-row'); await ap.click('.day:not([disabled]) >> nth=0'); await ap.click('#go'); await ap.waitForTimeout(300);
      const acc2 = await P(ap, () => document.getElementById('f-logo').getAttribute('accept'));
      await ap.setInputFiles('#f-logo', eps); await ap.waitForTimeout(300);
      const msg2 = await P(ap, () => document.getElementById('lp-msg').textContent);
      await ap.ctx.close();
      expect(!/eps|\.ai|pdf/i.test(acc2), 'the app still offers: ' + acc2);
      expect(/can.t be used/.test(msg2), 'the app took an EPS logo: ' + msg2);
    });
    /* the full audit, November 28, 2026 */
    const appFill = async (pg, sign = true) => {
      await pg.click('[data-prog="winter"]'); await pg.waitForTimeout(300);
      await pg.click('[data-tier="bronze"]'); await pg.click('#go'); await pg.waitForTimeout(300);
      await pg.click('[data-opp="breakfast"] .opp-row'); await pg.click('.day[data-day="Monday"]'); await pg.click('#go'); await pg.waitForTimeout(300);
      await pg.fill('#f-company', 'Audit Co'); await pg.fill('#f-contact', 'Pat Audit'); await pg.fill('#f-email', 'pat@example.org'); await pg.fill('#f-phone', '555-0100');
      await pg.setInputFiles('#f-logo', { name: 'l.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64') });
      await pg.waitForTimeout(300);
      if (sign) { await pg.click('#go'); await pg.waitForTimeout(300); await pg.fill('#f-signer-title', 'VP'); await pg.check('#f-agree'); }
    };
    const intakes = pg => P(pg, () => window.__practice.sent().filter(x => x.kind === 'intake').map(x => x.payload));
    await check('app: Back and Forward never skip an unfinished step, and a sent application can\'t be sent twice', async () => {
      if (!BACK_JS) throw new Error('could not read the live https://resources.mismo.org/assets/back.js');
      let pg = await appPage();
      await appFill(pg);
      for (let i = 0; i < 3; i++) { await pg.goBack(); await pg.waitForTimeout(400); }
      expect(await P(pg, () => window.__app.step()) === 'level', 'three Backs from Review and Sign did not reach the level');
      await pg.click('[data-tier="platinum"]'); await pg.waitForTimeout(200);
      for (let i = 0; i < 3; i++) { await pg.goForward(); await pg.waitForTimeout(400); }
      const at = await P(pg, () => window.__app.step());
      expect(at === 'opp', 'after changing the level, Forward went on to "' + at + '" with no opportunity chosen');
      await pg.waitForTimeout(3000); await pg.click('#go'); await pg.waitForTimeout(800);
      expect(!(await intakes(pg)).length, 'an application went with no opportunity chosen');
      await pg.ctx.close();
      pg = await appPage();
      await appFill(pg); await pg.waitForTimeout(4000); await pg.click('#go'); await pg.waitForTimeout(1500);
      expect(await P(pg, () => window.__app.step()) === 'done', 'the application did not go');
      await pg.goBack(); await pg.waitForTimeout(600);
      const after = await P(pg, () => ({ step: window.__app.step(), program: window.__app.state().program, co: document.getElementById('f-company').value }));
      expect(after.step === 'start' && !after.program && !after.co, 'Back after sending should start a fresh application: ' + JSON.stringify(after));
      expect((await intakes(pg)).length === 1, 'the application was sent ' + (await intakes(pg)).length + ' times');
      expect(!pg.errors.length, 'page errors: ' + pg.errors.join(' | '));
      await pg.ctx.close();
    });
    await check('app: a pick that sells out while someone is applying sends them back to choose again, and says why', async () => {
      const pg = await appPage();
      await appFill(pg);
      await P(pg, () => window.__practice.setList(l => l.push({ reference: 'MS27-AUDIT', program: 'Winter Summit', tier: 'Bronze', opportunity: 'Breakfast Sponsor — Monday', day: 'Monday', status: 'Approved', lines: null })));
      await P(pg, () => window.__app.recheck()); await pg.waitForTimeout(800);
      const st = await P(pg, () => ({ step: window.__app.step(), day: window.__app.state().day, note: document.getElementById('op-gone').hidden ? '' : document.getElementById('op-gone').textContent,
        mon: document.querySelector('.day[data-day="Monday"]').disabled }));
      expect(st.step === 'opp' && !st.day && st.mon && /Monday for Breakfast Sponsor has just been taken/.test(st.note), 'got ' + JSON.stringify(st));
      await pg.click('.day:not([disabled]) >> nth=0'); await pg.click('#go'); await pg.waitForTimeout(300);
      expect(await pg.inputValue('#f-company') === 'Audit Co', 'what they had entered was lost');
      expect(!pg.errors.length, 'page errors: ' + pg.errors.join(' | '));
      await pg.ctx.close();
    });
    await check('app: the practice card never covers the Continue button', async () => {
      const pg = await open(APP, { viewport: { width: 390, height: 844 }, wait: 1500 });
      await pg.click('[data-prog="winter"]'); await pg.waitForTimeout(500);
      const hit = await P(pg, () => { const r = document.getElementById('go').getBoundingClientRect(); const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return el && el.id; });
      await pg.ctx.close();
      expect(hit === 'go', 'something else is on top of Continue');
    });
  }

  /* Accessibility scan (spon-a11y, December 12, 2026): axe-core reads every view of the portal for labels, contrast,
     names, roles and keyboard problems (WCAG 2 A and AA) and fails on any it finds. A new problem is fixed in the page,
     not allowed here. */
  await check('accessibility: no view of the portal has a label, contrast, name or keyboard problem (spon-a11y)', async () => {
    const axeSrc = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
    const pg = await open('/sponsorship/?practice', { wait: 2500 });
    await pg.evaluate(axeSrc);
    const views = await P(pg, () => Array.from(document.querySelectorAll('.tab[data-view]')).map(b => b.getAttribute('data-view')));
    expect(views.length >= 10, 'found only ' + views.length + ' views to scan');
    const found = [];
    for (const v of views) {
      await P(pg, v => { const b = document.querySelector('.tab[data-view="' + v + '"]'); b.hidden = false; b.click(); }, v);
      await pg.waitForTimeout(600);
      const res = await P(pg, () => axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] }));
      res.violations.forEach(x => found.push(v + ': ' + x.id + ' x' + x.nodes.length + ' (' + x.nodes.slice(0, 2).map(n => n.target.join(' ')).join(', ') + ')'));
    }
    await pg.ctx.close();
    expect(!found.length, 'accessibility problems: ' + found.join(' | '));
  });

  await browser.close();
  server.close();
  const bad = results.filter(r => !r.ok);
  console.log('\n' + (bad.length ? bad.length + ' of ' + results.length + ' checks FAILED' : 'All ' + results.length + ' checks passed'));
  if (process.env.GITHUB_STEP_SUMMARY) {
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Sponsorship checks\n\n' + results.map(r =>
      (r.ok ? '- ✅ ' : '- ❌ ') + r.name + (r.ok ? '' : ' — ' + r.why)).join('\n') + '\n');
  }
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
