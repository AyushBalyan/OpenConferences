/*
 * Records how long each screen of the live site takes, from the browser.
 * It only reads the browser's own timing records: it sends nothing anywhere
 * and changes nothing on the site.
 *
 * 1. Sign in, open a conference and reload the page (Cmd+Shift+R).
 * 2. Paste this whole file into the browser console.
 * 3. Click through the tabs, waiting for each to finish; then once more.
 * 4. Run:  copy(fresiPerf.report())   and paste the result where it is wanted.
 *
 * What is kept: addresses with ids and search text removed, sizes and times,
 * and the server's own Server-Timing figures. No names, titles or content.
 */
/* global window, document, location, history */
(() => {
  const API = 'api.fresi.org';
  performance.setResourceTimingBufferSize(3000);

  const strip = (u) => {
    const x = new URL(u, location.href);
    const path = x.pathname
      .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
      .replace(/\/[A-Za-z0-9_-]{24,}(?=\/|$)/g, '/:token');
    const keys = [...new Set(x.searchParams.keys())].filter((k) => k !== '_rsc');
    return path + (keys.length ? '?' + keys.join('&') : '');
  };
  const kind = (e) =>
    e.name.includes(API)
      ? 'api'
      : e.name.includes('_rsc=')
        ? 'route'
        : /\/_next\/static\/.*\.js/.test(e.name)
          ? 'js'
          : 'other';
  // The server's own account of a call: "conn 3 db 80/5tx app 101" in milliseconds.
  const server = (e) => {
    const t = Object.fromEntries((e.serverTiming || []).map((s) => [s.name, s]));
    if (!t.app) return '';
    const tx = (t.db && /^(\d+)/.exec(t.db.description || '')) || [];
    return ` [conn ${Math.round(t.conn ? t.conn.duration : 0)} db ${Math.round(t.db ? t.db.duration : 0)}/${tx[1] || '?'}tx app ${Math.round(t.app.duration)}]`;
  };

  const visits = [];
  let open = null;

  const collect = (v, until) => {
    const all = performance
      .getEntriesByType('resource')
      .filter((e) => e.startTime >= v.t0 - 5 && e.startTime < until)
      .sort((a, b) => a.startTime - b.startTime);
    // The visit ends at the first quiet gap of 1.2 s, so later background polling is left out.
    let end = v.t0;
    const kept = [];
    for (const e of all) {
      if (kept.length && e.startTime - end > 1200) break;
      kept.push(e);
      end = Math.max(end, e.responseEnd);
    }
    const rows = kept.map((e) => ({
      k: kind(e),
      u: strip(e.name),
      s: Math.round(e.startTime - v.t0),
      d: Math.round(e.duration),
      kb: e.transferSize ? Math.round(e.transferSize / 102.4) / 10 : null,
      srv: server(e),
    }));
    const of = (k) => rows.filter((r) => r.k === k);
    const endOf = (list) => list.reduce((m, r) => Math.max(m, r.s + r.d), 0);
    const api = of('api');
    v.settledMs = Math.round(end - v.t0);
    v.routeMs = of('route').map((r) => r.d);
    v.jsFiles = of('js').length;
    v.jsEndMs = endOf(of('js'));
    v.apiCalls = api.length;
    v.apiFirstStartMs = api.length ? api[0].s : null;
    v.apiEndMs = endOf(api);
    v.slowestApi =
      api
        .slice()
        .sort((a, b) => b.d - a.d)
        .slice(0, 1)
        .map((r) => `${r.d} ${r.u}`)[0] || '';
    v.api = api.map((r) => `${r.s}+${r.d} ${r.u}${r.kb ? ' ' + r.kb + 'kb' : ''}${r.srv}`);
    // Anything that is not an API call, a page or code: images, fonts, beacons.
    v.other = of('other').map((r) => `${r.s}+${r.d} ${r.u}`);
  };

  const close = () => {
    if (!open) return;
    collect(open, performance.now());
    visits.push(open);
    open = null;
  };
  const begin = (to) => {
    close();
    open = { n: visits.length + 1, to, t0: performance.now() };
  };

  // The page load that already happened, from the browser's own record.
  const nav = performance.getEntriesByType('navigation')[0];
  const first = { n: 1, to: 'PAGE LOAD ' + strip(location.href), t0: 0 };
  collect(first, performance.now());
  first.htmlMs = nav ? Math.round(nav.responseEnd) : null;
  first.domReadyMs = nav ? Math.round(nav.domContentLoadedEventEnd) : null;
  visits.push(first);

  // A click on a link to another screen starts a visit.
  document.addEventListener(
    'click',
    (event) => {
      const a = event.target && event.target.closest && event.target.closest('a[href]');
      if (!a || a.origin !== location.origin || a.pathname === location.pathname) return;
      begin(strip(a.href));
    },
    true,
  );
  // So does a screen change made without a link.
  for (const name of ['pushState', 'replaceState']) {
    const original = history[name];
    history[name] = function (...args) {
      const before = location.pathname;
      const result = original.apply(this, args);
      if (location.pathname !== before && !(open && performance.now() - open.t0 < 1500)) {
        begin(strip(location.href));
      }
      return result;
    };
  }

  window.fresiPerf = {
    report() {
      close();
      console.table(
        visits.map((v) => ({
          n: v.n,
          to: v.to,
          settledMs: v.settledMs,
          routeMs: (v.routeMs || []).join(','),
          jsFiles: v.jsFiles,
          apiCalls: v.apiCalls,
          apiEndMs: v.apiEndMs,
          slowestApi: v.slowestApi,
        })),
      );
      return JSON.stringify({ at: new Date().toISOString(), visits });
    },
  };
  console.log('Recording. Click through the tabs, then run: copy(fresiPerf.report())');
})();
