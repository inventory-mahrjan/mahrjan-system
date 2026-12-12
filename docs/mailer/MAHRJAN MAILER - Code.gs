/* =====================================================================
 * MAHRJAN MAILER — scheduled report emails for the NEW system (Supabase).
 * Separate Apps Script project; the old "Mahrjan Daily Check" keeps running until switch-over.
 *
 * One-time setup (5 minutes):
 *   1. script.google.com → New project → name it "Mahrjan Mailer". Paste this file into Code.gs. Save.
 *   2. Project Settings → Script properties → add:
 *        MAIL_USER  = mailer            (a portal login with role VIEWER and branch "Both")
 *        MAIL_PASS  = <that login's password — type it yourself>
 *   3. Choose "setup" → Run → allow permissions (it creates the timers).
 *   4. Choose "testAll" → Run → every report for yesterday goes to the people ticked in the portal
 *      (Admin → Email reports).
 *
 * SCHEDULE (Dubai): same as the old Daily Check
 *   06:30 – 09:00  VAN_KM     van km: last unloading vs today's loading — once every van has loaded, 09:00 at the latest
 *   20:30 – 01:00    SALES_QTY, DAMAGE, GRV, VISIT for today's work day — sent once every boarded van has a
 *                    return and sales are imported; at 01:00 sent anyway
 *   03:05            HEALTH     daily check (yesterday)
 *   Sunday 03:20     VARIANCE, FOC, EXPIRY (last Sunday–Saturday)
 *   1st/11th/21st    QTY_MTD    monthly sales qty
 *   07:45            ALERTS     a report that should have gone did not
 *   09:00 / 21:00    STOCK_COUNT a WEEKLY stock count batch that was posted → its count report (once per batch)
 *   02:30            BACKUP     every table saved as one .zip in Google Drive folder "Mahrjan Backup" (kept 30 days)
 *   every 5 min      SEND REPORT what the admin asked for in the portal (Admin → Email reports → Send report)
 * Each report is sent once per day/period (email_log). A failed send is retried on the next timer.
 * ===================================================================== */
var SB_URL = 'https://xhndwjkqfqmmpfcglqzu.supabase.co';
var SB_KEY = 'sb_publishable_emOqI1PWaSA7B5s56v-ERg_RrxZ9weu';   // public key; the data is protected by the login
var TZ = 'Asia/Dubai';
var TITLES = { VAN_LOAD: 'VAN LOAD & BOARDED QTY', SALES_QTY: 'DAILY SALES QTY', DAMAGE: 'SALESMAN WISE SALES & DAMAGE', GRV: 'GRV VS DAMAGE / WASTE / EXPIRY',
  VISIT: 'CUSTOMER VISIT STATUS', DAILY_SE: 'DAILY SHORT & EXCESS', VAN_KM: 'VAN KM', HEALTH: 'MAHRJAN DAILY CHECK', VARIANCE: 'WEEKLY SHORT & EXCESS', FOC: 'WEEKLY FOC', EXPIRY: 'WEEKLY EXPIRY', QTY_MTD: 'MONTHLY SALES QTY (MTD)', STOCK_COUNT: 'WEEKLY STOCK COUNT' };

// ---------- Supabase ----------
function token_() {
  var c = CacheService.getScriptCache(), t = c.get('sbt'); if (t) return t;
  var P = PropertiesService.getScriptProperties(), u = P.getProperty('MAIL_USER'), pw = P.getProperty('MAIL_PASS');
  if (!u || !pw) throw new Error('Set MAIL_USER and MAIL_PASS in Project Settings → Script properties.');
  var r = UrlFetchApp.fetch(SB_URL + '/auth/v1/token?grant_type=password', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: SB_KEY }, payload: JSON.stringify({ email: u.indexOf('@') > 0 ? u : u + '@mahrjan.app', password: pw }) });
  if (r.getResponseCode() !== 200) throw new Error('Login failed: ' + r.getContentText().slice(0, 200));
  t = JSON.parse(r.getContentText()).access_token; c.put('sbt', t, 3000); return t;
}
function rpc_(fn, args) {
  var r = UrlFetchApp.fetch(SB_URL + '/rest/v1/rpc/' + fn, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: SB_KEY, Authorization: 'Bearer ' + token_() }, payload: JSON.stringify(args || {}) });
  if (r.getResponseCode() >= 300) throw new Error(fn + ': ' + r.getContentText().slice(0, 300));
  var t = r.getContentText(); return t ? JSON.parse(t) : null;
}
// read a table (all rows, 1000 at a time); q = PostgREST filter, e.g. 'status=eq.POSTED'
function rest_(table, q, cols) { var out = [], i = 0;
  while (true) { var r = UrlFetchApp.fetch(SB_URL + '/rest/v1/' + table + '?select=' + encodeURIComponent(cols || '*') + (q ? '&' + q : '') + '&order=' + (table === 'sc_system' || table === 'role_access' ? 'batch_id' : 'id') + '&limit=1000&offset=' + i,
      { muteHttpExceptions: true, headers: { apikey: SB_KEY, Authorization: 'Bearer ' + token_() } });
    if (r.getResponseCode() >= 300) { var r2 = UrlFetchApp.fetch(SB_URL + '/rest/v1/' + table + '?select=' + encodeURIComponent(cols || '*') + (q ? '&' + q : '') + '&limit=1000&offset=' + i, { muteHttpExceptions: true, headers: { apikey: SB_KEY, Authorization: 'Bearer ' + token_() } });
      if (r2.getResponseCode() >= 300) throw new Error(table + ': ' + r2.getContentText().slice(0, 200)); r = r2; }
    var d = JSON.parse(r.getContentText()); out = out.concat(d); if (d.length < 1000) return out; i += 1000; } }
var NOTE_ = null;   // set while sending a request from Admin → Email reports → Send report
function log_(rep, period, to, status, note) { try { rpc_('mail_log', { p_report: rep, p_period: period, p_recipient: to || null, p_status: status, p_note: note || NOTE_ || null }); } catch (e) { Logger.log('log failed: ' + e.message); } }

// ---------- dates ----------
function day_(msBack) { return Utilities.formatDate(new Date(Date.now() - (msBack || 0)), TZ, 'yyyy-MM-dd'); }
function nice_(d) { var M = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], q = d.split('-'); return q[2] + '-' + M[Number(q[1]) - 1] + '-' + q[0]; }
function lastWeek_() { var now = new Date(), dow = Number(Utilities.formatDate(now, TZ, 'u')), back = dow % 7 + 1, D = 864e5;
  return { from: Utilities.formatDate(new Date(now.getTime() - (back + 6) * D), TZ, 'yyyy-MM-dd'), to: Utilities.formatDate(new Date(now.getTime() - back * D), TZ, 'yyyy-MM-dd') }; }
function mtdRange_() { var now = new Date(), d = Number(Utilities.formatDate(now, TZ, 'd')), y = Number(Utilities.formatDate(now, TZ, 'yyyy')), m = Number(Utilities.formatDate(now, TZ, 'M'));
  var p = function (n) { return (n < 10 ? '0' : '') + n; };
  if (d === 1) { var py = m === 1 ? y - 1 : y, pm = m === 1 ? 12 : m - 1, last = new Date(Date.UTC(py, pm, 0)).getUTCDate(); return { from: py + '-' + p(pm) + '-01', to: py + '-' + p(pm) + '-' + p(last) }; }
  if (d === 11 || d === 21) return { from: y + '-' + p(m) + '-01', to: y + '-' + p(m) + '-' + p(d - 1) };
  return null; }

// ---------- HTML / PDF (portal style: light-green heading row, thin lines, numbers centred) ----------
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
function fmt_(v) { if (typeof v === 'number') { var r = Math.round(v * 100) / 100; return (Math.abs(r % 1) > 0 ? r.toFixed(2) : String(r)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); } return esc_(v); }
function html_(D, units, title, period) {
  // every other report in the same design as the daily ones
  var body = units.map(function (u, ui) {
    return '<div' + (ui ? ' class="pg"' : '') + '>' + head_(title, unitName_(u.unit) + ' UNIT', 'Period: ' + period + ' | Qty in PCS | Values in AED')
      + u.sections.map(function (s) {
        if (!s.rows || !s.rows.length) return '<p style="font-size:13px;color:#6b7370">' + esc_(s.heading) + ': nothing for this period.</p>';
        var nf = s.num_from == null ? 1 : s.num_from;
        return '<div style="font-weight:700;font-size:14px;color:' + C_.green + ';margin:10px 0 5px">' + esc_(s.heading) + '</div><table class="t">'
          + '<tr>' + s.columns.map(function (c, i) { return '<th' + (i < nf ? ' class="l"' : '') + '>' + esc_(c) + '</th>'; }).join('') + '</tr>'
          + s.rows.map(function (r) { return '<tr>' + r.map(function (v, i) { var bad = typeof v === 'string' && /^(Short|Excess|No GRV)$/.test(v) || (s.columns[0] === 'Check' && i === 1 && v !== 'OK');
              return '<td class="' + (i < nf ? 'l' : '') + (bad ? ' r b' : '') + '">' + fmt_(v) + '</td>'; }).join('') + '</tr>'; }).join('')
          + (s.total ? '<tr class="grand">' + s.total.map(function (v, i) { return '<td' + (i < nf ? ' class="l"' : '') + '>' + fmt_(v) + '</td>'; }).join('') + '</tr>' : '')
          + '</table>';
      }).join('') + (u.note ? '<p style="font-size:12px;color:' + C_.red + ';margin-top:6px">' + esc_(u.note) + '</p>' : '') + '</div>';
  }).join('');
  return doc_(body, true);
}
function summary_(rep, D) {
  var S = D.summary || {}, m = function (v) { return 'AED ' + (Math.round((v || 0) * 100) / 100).toFixed(2); };
  switch (rep) {
    case 'VAN_LOAD':  return 'boarded ' + S.a + ' of ' + S.b;
    case 'SALES_QTY': return S.a + ' salesmen · ' + fmt_(S.c) + ' pcs/pk';
    case 'QTY_MTD':   return fmt_(S.d) + ' ctn';
    case 'DAMAGE':    return 'damage ' + (S.c > 0 ? (S.d / S.c * 100).toFixed(2) : '0.00') + '% of sales';
    case 'GRV':       return S.b ? S.b + ' salesmen not matched' : 'all matched';
    case 'VISIT':     return 'served ' + S.b + ' of ' + S.a + ' · 30+ days ' + (S.b30 || 0);
    case 'HEALTH':    return S.a ? S.a + ' need attention' : 'All OK';
    case 'VARIANCE':  return 'short ' + fmt_(S.a) + ' · excess ' + fmt_(S.b) + ' · ' + m(S.value);
    default:          return 'qty ' + fmt_(S.a) + ' · ' + m(S.value);
  }
}

// ---------- DESIGN (same as the old Daily Check PDFs: logo, Economica font, light-green headings, unit bands) ----------
var MJ_LOGO = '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';
function econCss_() {
  var f = function (w, st, b64) { return "@font-face{font-family:'Economica';font-weight:" + w + ";font-style:" + st + ";src:url(data:font/truetype;base64," + b64 + ") format('truetype');}"; };
  return f(400, 'normal', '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') + f(700, 'normal', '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') + f(400, 'italic', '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') + f(700, 'italic', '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');
}
var C_ = { green: '#1d5a35', head: '#e8f1eb', line: '#d5ddd8', dark: '#1b1f1e', sub: '#eef3ef', pink: '#f9d3d8', red: '#b0432e', amber: '#9a6b00' };
function css_(landscape) {
  return '<style>' + econCss_() + '@page{size:A4 ' + (landscape ? 'landscape' : 'portrait') + ';margin:9mm 9mm}*{font-family:Economica,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}'
    + 'body{margin:0;color:' + C_.dark + ';font-size:12.5px}table.t{width:100%;border-collapse:collapse;border-top:2px solid ' + C_.dark + ';border-bottom:2px solid ' + C_.dark + '}'
    + 'table.t th{background:' + C_.head + ';font-weight:700;padding:6px 5px;border-bottom:1.5px solid ' + C_.dark + ';text-align:center;vertical-align:middle;font-size:12.5px}'
    + 'table.t td{padding:5px 5px;border-bottom:1px solid ' + C_.line + ';text-align:center;font-size:12.5px}table.t .l{text-align:left}'
    + 'tr.band td{color:' + C_.green + ';font-weight:700;text-align:left;border-bottom:1.5px solid ' + C_.dark + '}tr.sub td{background:' + C_.sub + ';font-weight:700}tr.grand td{background:' + C_.head + ';font-weight:700}'
    + 'td.r{color:' + C_.red + '}td.b{font-weight:700}.pg{page-break-before:always}</style>'; }
function head_(title, sub2, period) {
  return '<table style="width:100%;border-collapse:collapse;margin:0 0 10px"><tr><td style="width:90px;vertical-align:middle"><img src="data:image/jpeg;base64,' + MJ_LOGO + '" style="height:54px"></td>'
    + '<td style="text-align:center;vertical-align:middle"><div style="font-size:20px;font-weight:700;color:' + C_.green + '">MAHRJAN GENERAL TRADING LLC</div>'
    + '<div style="font-size:16px;font-weight:700;margin-top:1px">' + esc_(title) + '</div>' + (sub2 ? '<div style="font-size:12px;color:#6b7370;margin-top:1px">' + esc_(sub2) + '</div>' : '')
    + (period ? '<div style="font-size:12px;color:#6b7370">' + esc_(period) + '</div>' : '') + '</td><td style="width:90px"></td></tr></table>'; }
function doc_(body, landscape) { return '<html><head>' + css_(landscape) + '</head><body>' + body + '</body></html>'; }
function m2_(v) { var s = (Math.round((v || 0) * 100) / 100).toFixed(2), n = s.charAt(0) === '-'; if (n) s = s.slice(1); var p = s.split('.'); return (n ? '-' : '') + p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + p[1]; }
function q_(v) { v = Math.round((v || 0) * 100) / 100; return String(v); }
function sg_(v) { v = Math.round((v || 0) * 100) / 100; return v > 0 ? '+' + v : String(v); }
function pc_(a, b) { return b > 0 ? (a / b * 100).toFixed(2) + '%' : '0.00%'; }
function unitName_(u) { return String(u || '').toUpperCase() === 'AJMAN' ? 'AJMAN' : 'AL QUOZ'; }

// ---------- 1. SALESMAN WISE SALES & DAMAGE ----------
function damageHtml_(D, units, per) {
  var F = ['ex','inc','dq','dv','wq','wv'], z = function () { return { ex: 0, inc: 0, dq: 0, dv: 0, wq: 0, wv: 0 }; }, add = function (a, m) { F.forEach(function (f) { a[f] += Number(m[f]) || 0; }); return a; };
  var row = function (m, lab, cls) { return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td class="l">' + esc_(lab) + '</td>' + [m2_(m.ex), m2_(m.inc), q_(m.dq), m2_(m.dv), q_(m.wq), m2_(m.wv), m2_(m.ex - m.dv), pc_(m.dv, m.ex), pc_(m.wv, m.ex)].map(function (v) { return '<td>' + v + '</td>'; }).join('') + '</tr>'; };
  var G = z(), body = units.map(function (u) { var T = z(), n = unitName_(u.unit);
    return '<tr class="band"><td colspan="10">' + n + ' UNIT</td></tr>' + u.rows.map(function (m) { add(T, m); return row(m, m.name === 'STORE SALE' ? 'STORE SALE (' + (n === 'AJMAN' ? 'Ajman' : 'Al Quoz') + ')' : m.name); }).join('') + (add(G, T), row(T, n + ' SUB TOTAL', 'sub')); }).join('');
  var p1 = head_('Salesman Wise Sales & Damage Report', '', 'Period: ' + per + ' | Values in AED') + '<table class="t"><tr>'
    + ['Salesman','Sales Value<br>(Excl VAT)','Sales Value<br>(Incl VAT)','Damage<br>Qty','Damage<br>Value','Waste<br>Qty','Waste<br>Value','Net Sales<br>After Damage','Damage %<br>of Sales','Waste %<br>of Sales'].map(function (h, i) { return '<th' + (i ? '' : ' class="l"') + '>' + h + '</th>'; }).join('') + '</tr>'
    + body + (units.length > 1 ? row(G, 'GRAND TOTAL', 'grand') : '') + '</table>';
  var names = {}; units.forEach(function (u) { u.items.forEach(function (it) { names[it.code] = it.name; }); });
  var codes = Object.keys(names).sort(function (a, b) { return names[a].localeCompare(names[b]); }), find = function (u, c) { for (var i = 0; i < u.items.length; i++) if (u.items[i].code === c) return u.items[i]; return null; };
  var gq = 0, gv = 0, body2 = codes.map(function (c) { var g = 0, v = 0;
      var cells = units.map(function (u) { var it = find(u, c), t = it ? Number(it.q) : 0; g += t; v += it ? Number(it.v) : 0;
        return u.cols.map(function (s) { return '<td>' + q_(it && it.by[s] || 0) + '</td>'; }).join('') + '<td class="b" style="background:' + C_.sub + '">' + q_(t) + '</td>'; }).join('');
      gq += g; gv += v; return '<tr><td class="l">' + esc_(c) + '</td><td class="l">' + esc_(names[c]) + '</td>' + cells + '<td class="b">' + q_(g) + '</td><td>' + m2_(v) + '</td></tr>'; }).join('');
  var foot = '<tr class="grand"><td class="l" colspan="2">TOTAL</td>' + units.map(function (u) { return u.cols.map(function (s) { return '<td>' + q_(u.items.reduce(function (a, i) { return a + (Number(i.by[s]) || 0); }, 0)) + '</td>'; }).join('')
      + '<td>' + q_(u.items.reduce(function (a, i) { return a + Number(i.q); }, 0)) + '</td>'; }).join('') + '<td>' + q_(gq) + '</td><td>' + m2_(gv) + '</td></tr>';
  var p2 = '<div class="pg">' + head_('Salesman Wise Sales & Damage Report', '', 'Period: ' + per + ' | Values in AED') + '<div style="font-weight:700;font-size:14px;margin:0 0 6px">Damage by Item - Unit Wise</div>'
    + (codes.length ? '<table class="t" style="font-size:11.5px"><tr><th rowspan="2">Item Code</th><th rowspan="2">Item Desc</th>' + units.map(function (u) { return '<th colspan="' + (u.cols.length + 1) + '">' + unitName_(u.unit) + ' UNIT</th>'; }).join('')
        + '<th rowspan="2">Grand<br>Total</th><th rowspan="2">Damage<br>Value</th></tr><tr>' + units.map(function (u) { return u.cols.map(function (s) { return '<th>' + esc_(s) + '</th>'; }).join('') + '<th>' + unitName_(u.unit) + '<br>Total</th>'; }).join('') + '</tr>'
        + body2 + foot + '</table>' : '<p>No damage recorded.</p>') + '</div>';
  return { html: doc_(p1 + p2, true), G: G };
}

// ---------- 2. GRV VS DAMAGE, WASTE & EXPIRY ----------
function grvHtml_(D, units, per) {
  var z = function () { return { grv: 0, dmg: 0, wst: 0, exp: 0, gv: 0 }; }, add = function (a, m) { ['grv','dmg','wst','exp','gv'].forEach(function (f) { a[f] += Number(m[f]) || 0; }); return a; };
  var st = function (m) { var df = m.dmg + m.wst + m.exp - m.grv; return Math.abs(df) < 1e-9 ? '<span style="color:' + C_.green + '">&#10003; Matched</span>' : '<span style="color:' + C_.red + '">&#10007; ' + (m.grv === 0 ? 'No GRV' : df < 0 ? 'Short' : 'Excess') + '</span>'; };
  var row = function (m, lab, route, cls) { var t = m.dmg + m.wst + m.exp, df = t - m.grv;
    return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td class="l">' + esc_(lab) + '</td><td class="l">' + esc_(route || '') + '</td>' + [q_(m.grv), q_(m.dmg), q_(m.wst), q_(m.exp), q_(t)].map(function (v) { return '<td>' + v + '</td>'; }).join('')
      + '<td' + (Math.abs(df) < 1e-9 ? '' : ' class="r"') + '>' + sg_(df) + '</td><td>' + m2_(m.gv) + '</td><td class="l">' + (cls ? '' : st(m)) + '</td></tr>'; };
  var G = z(), diff = 0, body = units.map(function (u) { var T = z(), n = unitName_(u.unit);
    return '<tr class="band"><td colspan="10">' + n + ' UNIT</td></tr>' + (u.men.length ? u.men.map(function (m) { add(T, m); if (Math.abs(m.dmg + m.wst + m.exp - m.grv) > 1e-9) diff++; return row(m, m.name, m.route); }).join('') : '<tr><td colspan="10" class="l">No GRV, damage, waste or expiry.</td></tr>')
      + (add(G, T), row(T, n + ' SUB TOTAL', '', 'sub')); }).join('');
  var p1 = '<table style="width:100%;border-collapse:collapse;margin:0 0 10px"><tr><td style="width:90px"><img src="data:image/jpeg;base64,' + MJ_LOGO + '" style="height:54px"></td>'
    + '<td style="vertical-align:middle"><div style="font-size:20px;font-weight:700;color:' + C_.green + '">MAHRJAN GENERAL TRADING LLC</div><div style="font-size:20px;font-weight:700;color:' + C_.green + '">GRV VS DAMAGE, WASTE &amp; EXPIRY</div></td>'
    + '<td style="text-align:right;vertical-align:middle;font-weight:700;font-size:13px">' + esc_(per) + ' &middot; SALESMAN SUMMARY<br><span style="text-decoration:underline">Qty in PCS</span> &nbsp; Values in AED</td></tr></table>'
    + '<table class="t"><tr>' + ['SALESMAN','ROUTE','GRV','DAMAGE','WASTE','EXPIRY','TOTAL D+W+E','DIFFERENCE','GRV VALUE (AED)','STATUS'].map(function (h, i) { return '<th' + (i < 2 || i === 9 ? ' class="l"' : '') + '>' + h + '</th>'; }).join('') + '</tr>'
    + body + (units.length > 1 ? row(G, 'GRAND TOTAL', '', 'grand') : '') + '</table>'
    + '<p style="font-size:11px;color:#6b7370;margin:6px 0 14px">Difference = (Damage + Waste + Expiry) &minus; GRV. Minus (Short): GRV billed but less came back in the van. Plus (Excess): came back as damage / waste / expiry with no GRV billed. Item-wise lines follow below.</p>';
  var irow = function (m, a, b, cls) { var t = m.dmg + m.wst + m.exp, df = t - m.grv;
    return '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td class="l">' + esc_(a) + '</td><td class="l">' + esc_(b) + '</td>' + [q_(m.grv), q_(m.dmg), q_(m.wst), q_(m.exp), q_(t)].map(function (v) { return '<td>' + v + '</td>'; }).join('') + '<td' + (Math.abs(df) < 1e-9 ? '' : ' class="r"') + '>' + sg_(df) + '</td></tr>'; };
  var blocks = units.map(function (u) { var by = {}, order = [];
    u.items.forEach(function (it) { if (!by[it.sm]) { by[it.sm] = []; order.push(it.sm); } by[it.sm].push(it); });
    return order.map(function (k) { var T = z(); by[k].forEach(function (it) { add(T, it); });
      return '<tr class="band"><td colspan="8">' + unitName_(u.unit) + ' &middot; ' + esc_(k) + '</td></tr>' + by[k].map(function (it) { return irow(it, it.code, it.name); }).join('') + irow(T, k + ' TOTAL', '', 'sub'); }).join(''); }).join('');
  var p2 = '<div style="font-size:15px;font-weight:700;color:' + C_.green + ';margin:6px 0">ITEM-WISE GRV, DAMAGE, WASTE &amp; EXPIRY (SALESMAN WISE)</div><table class="t"><tr>'
    + ['BARCODE','ITEM','GRV','DAMAGE','WASTE','EXPIRY','TOTAL D+W+E','DIFFERENCE'].map(function (h, i) { return '<th' + (i < 2 ? ' class="l"' : '') + '>' + h + '</th>'; }).join('') + '</tr>' + blocks + '</table>';
  return { html: doc_(p1 + p2, true), G: G, diff: diff };
}

// ---------- 3. DAILY SALES QTY (item × salesman, loading time) ----------
function qtyGridHtml_(D, units, per) {
  var items = D.items || [], cell = function (v, b) { return v ? '<td' + (b ? ' class="b"' : '') + '>' + q_(v) + '</td>' : '<td></td>'; }, pink = 'style="background:' + C_.pink + '"';
  var nmen = units.reduce(function (a, u) { return a + u.men.length + 1; }, 0) + 4;
  var h1 = '<tr><th colspan="' + nmen + '">NORMAL ITEMS</th></tr><tr><th colspan="2" style="background:#fff"></th>' + units.map(function (u) { return '<th colspan="' + (u.men.length + 1) + '">' + unitName_(u.unit) + '</th>'; }).join('') + '<th colspan="2" style="background:#fff"></th></tr>'
    + '<tr><th>SL</th><th>ITEM</th>' + units.map(function (u) { return u.men.map(function (m) { return '<th>' + esc_(m.name) + '</th>'; }).join('') + '<th>TOTAL<br>' + unitName_(u.unit).replace(' ', '') + '</th>'; }).join('') + '<th>TOTAL<br>PCS</th><th>TOTAL<br>CTN</th></tr>'
    + '<tr><td></td><td class="l"><i>LOADING TIME</i></td>' + units.map(function (u) { return u.men.map(function (m) { return '<td><i>' + esc_(m.load || '') + '</i></td>'; }).join('') + '<td></td>'; }).join('') + '<td></td><td></td></tr>';
  var GT = 0, line = function (it, i) { var tot = 0;
    var cs = units.map(function (u) { var ut = 0; var c = u.men.map(function (m) { var v = Number(u.qty[it.id + '|' + m.name]) || 0; ut += v; return v ? '<td>' + q_(v) + '</td>' : '<td ' + pink + '></td>'; }).join(''); tot += ut; return c + cell(ut, true); }).join('');
    return '<tr><td>' + (i + 1) + '</td><td class="l">' + esc_(it.name) + '</td>' + cs + cell(tot, true) + '<td>' + (tot && it.ppc ? (tot / it.ppc).toFixed(2) : '') + '</td></tr>'; };
  var normal = items.filter(function (i) { return !i.offer; }), offer = items.filter(function (i) { return i.offer; });
  var body = h1 + normal.map(line).join('') + (offer.length ? '<tr><th colspan="' + nmen + '">OFFER ITEMS</th></tr>' + offer.map(line).join('') : '');
  var title = '<div style="text-align:center;margin-bottom:6px"><div style="font-size:20px;font-weight:700;color:' + C_.green + '">MAHRJAN GENERAL TRADING LLC &mdash; ' + units.map(function (u) { return unitName_(u.unit); }).join(' &amp; ') + '</div>'
    + '<div style="font-size:15px;font-weight:700">DAILY SALES QTY</div><div style="font-size:12px;font-weight:700;font-style:italic">Date: ' + esc_(per) + '</div></div>';
  // one A4 landscape page like the old Daily Check mail: compact rows, full grid lines; shrink a little more when there are many items or salesmen
  var rows = items.length + 6, cols = nmen, fs = rows > 34 || cols > 20 ? 10 : rows > 28 || cols > 17 ? 11 : 11.5, pd = rows > 34 ? 1.5 : rows > 28 ? 2 : 2.5;
  var css = '<style>table.qg{table-layout:auto}table.qg th,table.qg td{font-size:' + fs + 'px;padding:' + pd + 'px 3px;border:1px solid ' + C_.line + ';line-height:1.15;white-space:nowrap}'
    + 'table.qg th{border-bottom:1px solid ' + C_.dark + '}table.qg tr,table.qg{page-break-inside:avoid}</style>';
  title = title.replace('margin-bottom:6px', 'margin-bottom:4px').replace('font-size:20px', 'font-size:18px').replace('font-size:15px', 'font-size:13px');
  return { html: doc_(css + '<div style="page-break-inside:avoid">' + title + '<table class="t qg">' + body + '</table></div>', true) };
}

// ---------- 4. CUSTOMER VISIT STATUS (summary + one page per salesman) ----------
function visitHtml_(D, units, per, dateIso) {
  var men = []; units.forEach(function (u) { u.men.forEach(function (m) { men.push(m); }); });
  var S = men.map(function (m) { var c = m.customers, n = function (f) { return c.filter(f).length; };
    var tv = c.reduce(function (a, x) { return a + (Number(x.visits) || 0); }, 0);
    return { name: m.name, total: c.length, served: n(function (x) { return x.days === 0; }), week: n(function (x) { return x.days != null && x.days <= 6; }), d14: n(function (x) { return x.days >= 7 && x.days <= 14; }),
      d30: n(function (x) { return x.days >= 15 && x.days <= 30; }), d31: n(function (x) { return x.days == null || x.days > 30; }), tv: tv, wd: Number(m.wd) || 0 }; })
    .sort(function (a, b) { return b.served - a.served || a.name.localeCompare(b.name); });
  var T = S.reduce(function (a, s) { ['total','served','week','d14','d30','d31','tv'].forEach(function (f) { a[f] += s[f]; }); a.wd = Math.max(a.wd, s.wd); return a; }, { total: 0, served: 0, week: 0, d14: 0, d30: 0, d31: 0, tv: 0, wd: 0 });
  var tot30 = S.reduce(function (a, s) { return a + s.wd; }, 0);
  var red = 'style="background:#fbe3e0;color:' + C_.red + '"';
  var p1 = head_('SALESMAN WISE CUSTOMER VISIT STATUS - SUMMARY', '', 'Report Date: ' + per) + '<table class="t"><tr>'
    + ['Salesman','Total<br>Customers','Served<br>Today','Visited this<br>week','8-14 days','15-30 days','Not visited<br>30+ days','Total Visits<br>(Last 30 Days)','Working Days<br>(Last 30 Days)','Avg Visits /<br>Day'].map(function (h, i) { return '<th' + (i ? '' : ' class="l"') + '>' + h + '</th>'; }).join('') + '</tr>'
    + S.map(function (s) { return '<tr><td class="l b">' + esc_(s.name) + '</td><td>' + s.total + '</td><td>' + s.served + '</td><td>' + s.week + '</td><td>' + s.d14 + '</td><td>' + s.d30 + '</td><td ' + (s.d31 ? red : '') + '>' + s.d31 + '</td><td>' + s.tv + '</td><td>' + s.wd + '</td><td>' + (s.wd ? (s.tv / s.wd).toFixed(1) : '0.0') + '</td></tr>'; }).join('')
    + '<tr class="grand"><td class="l">TOTAL / AVG</td><td>' + T.total + '</td><td>' + T.served + '</td><td>' + T.week + '</td><td>' + T.d14 + '</td><td>' + T.d30 + '</td><td>' + T.d31 + '</td><td>' + T.tv + '</td><td>' + T.wd + '</td><td>' + (tot30 ? (T.tv / tot30).toFixed(1) : '0.0') + '</td></tr></table>';
  var MO = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'], nd = function (iso) { if (!iso) return '—'; var q = String(iso).split('-'); return q[2] + '-' + MO[Number(q[1]) - 1] + '-' + q[0]; };
  var status = function (x) { if (x.days == null || x.days > 30) return '<td style="background:#fbe3e0;color:' + C_.red + '">Not visited 30+ days</td>'; if (x.days >= 15) return '<td style="color:' + C_.red + '">15-30 days</td>';
    if (x.days >= 7) return '<td style="color:' + C_.amber + '">8-14 days</td>'; return '<td style="color:' + C_.green + '">Visited this week</td>'; };
  var pages = men.slice().sort(function (a, b) { var sa = S.filter(function (s) { return s.name === a.name; })[0], sb = S.filter(function (s) { return s.name === b.name; })[0]; return sb.served - sa.served || a.name.localeCompare(b.name); })
    .map(function (m, mi) {
      // one salesman per page; long lists get slightly smaller rows (readable), more than 36 customers continue on a second page
      var L = m.customers, n = L.length, fs = n > 36 ? 11.5 : 12.5, pd = n > 36 ? 3 : 4.5, k = 'v' + mi, out = '', per1 = 36;
      var hd = '<tr>' + ['Sl<br>No','Head No','Customer Name','Last Visit<br>Date','Visit Since<br>(Days)','Visit Status','No. of Visits<br>(Last 30 Days)','Tender<br>Type'].map(function (h, i) { return '<th' + (i === 2 ? ' class="l"' : '') + '>' + h + '</th>'; }).join('') + '</tr>';
      for (var a = 0; a < n || a === 0; a += per1) {
        out += '<div class="pg" style="page-break-inside:avoid">' + head_('SALESMAN VISIT STATUS - ' + m.name + (a ? ' (continued)' : ''), '', 'Report Date: ' + per) + '<table class="t ' + k + '">' + hd
          + L.slice(a, a + per1).map(function (x, i) { return '<tr><td>' + (a + i + 1) + '</td><td>' + esc_(x.head || '') + '</td><td class="l">' + esc_(x.name) + '</td><td>' + nd(x.last) + '</td><td>' + (x.days == null ? '—' : x.days) + '</td>' + status(x) + '<td>' + (x.visits || 0) + '</td><td>' + esc_(x.tender || '') + '</td></tr>'; }).join('')
          + '</table></div>';
        if (!n) break;
      }
      return '<style>.' + k + ' td,.' + k + ' th{font-size:' + fs + 'px;padding-top:' + pd + 'px;padding-bottom:' + pd + 'px}</style>' + out;
    }).join('');
  return { html: doc_(p1 + pages, false), T: T };
}


// ---------- send one report ----------

// ---------- 5. DAILY SHORT & EXCESS (salesman heading, then only the item lines with a short or excess) ----------
function seHtml_(D, units, per) {
  var T = { men: 0, s: 0, e: 0, v: 0 }, n = function (v) { v = Math.round((v || 0) * 1000) / 1000; return v ? String(v) : ''; }, out = '';
  units.forEach(function (u) {
    out += '<div style="background:' + C_.green + ';color:#fff;font-weight:700;letter-spacing:.06em;padding:5px 9px;margin:12px 0 6px">' + esc_(unitName_(u.unit)) + ' UNIT</div>';
    (u.men || []).forEach(function (m) { T.men++; T.s += +m.short || 0; T.e += +m.excess || 0; T.v += +m.value || 0;
      out += '<table style="width:100%;border-collapse:collapse;margin:10px 0 3px"><tr><td style="text-align:left;font-size:15px;font-weight:700">' + esc_(m.name) + (m.van ? ' <span style="font-size:12px;font-weight:400;color:#6b7370">· Van ' + esc_(m.van) + '</span>' : '') + '</td>'
        + '<td style="text-align:right;font-weight:700">Short ' + q_(m.short) + ' · Excess ' + q_(m.excess) + ' · Value ' + m2_(m.value) + '</td></tr></table>'
        + '<table class="t" style="table-layout:fixed"><colgroup><col style="width:22%">' + new Array(12).join('<col style="width:7.09%">') + '</colgroup><tr><th class="l">Item</th><th>Load</th><th>Sale</th><th>GRV</th><th>Good</th><th>Damage</th><th>Expiry</th><th>Waste</th><th>FOC</th><th>Total return</th><th>Excess</th><th>Short</th></tr>'
        + (m.lines || []).map(function (L) { return '<tr><td class="l">' + esc_(L[0]) + '</td>' + L.slice(1, 10).map(function (v) { return '<td>' + n(v) + '</td>'; }).join('')
          + '<td class="b" style="color:' + C_.green + '">' + n(L[10]) + '</td><td class="b r">' + n(L[11]) + '</td></tr>'; }).join('') + '</table>'; });
  });
  if (!T.men) out = '<p style="font-size:15px;margin:24px 0">No short or excess.</p>';
  return { html: doc_(head_('DAILY SHORT & EXCESS', '', 'Date: ' + per + ' | Qty in packets | Values in AED') + out, false), T: T };
}

// ---------- 6. VAN KM (11:00): km run between the last unloading and today's loading, per vehicle ----------
function vankmHtml_(D, units, per) {
  var T = { vans: 0, over: 0 }, W = ['15%', '9%', '13%', '11%', '9%', '11%', '12%', '20%'], k = function (v) { return v == null || v === '' ? '' : Number(v).toLocaleString('en-US'); };
  var out = units.map(function (u) {
    var over = 0, rows = (u.rows || []).map(function (r) { T.vans++; var g = r[6], red = g != null && g > 15; if (red) { over++; T.over++; }
      return '<tr><td class="l b">' + esc_(r[0]) + '</td><td>' + (esc_(r[1]) || '—') + '</td><td>' + esc_(r[2]) + '</td><td>' + k(r[3]) + '</td><td>' + esc_(r[4]) + '</td><td>' + k(r[5]) + '</td>'
        + '<td' + (red ? ' class="b r" style="background:#fde8e4"' : '') + '>' + (g == null ? '' : k(g)) + '</td><td class="l" style="color:#b26a00;font-weight:700">' + esc_(r[7]) + '</td></tr>'; }).join('');
    return '<div style="background:' + C_.green + ';color:#fff;font-weight:700;letter-spacing:.06em;padding:5px 9px;margin:12px 0 6px">' + esc_(unitName_(u.unit)) + ' UNIT</div>'
      + '<table class="t" style="table-layout:fixed"><colgroup>' + W.map(function (w) { return '<col style="width:' + w + '">'; }).join('') + '</colgroup>'
      + '<tr><th class="l">Salesman</th><th>Vehicle</th><th>Last unloading</th><th>Unload KM</th><th>Load time</th><th>Load KM</th><th>KM after unloading</th><th class="l">Note</th></tr>' + rows
      + '<tr class="grand"><td class="l">TOTAL · ' + (u.rows || []).length + ' vans</td><td></td><td></td><td></td><td></td><td></td><td>' + over + ' over 15 km</td><td></td></tr></table>';
  }).join('');
  return { html: doc_(head_('VAN KM', '', 'Date: ' + per) + out, false), T: T };
}
function sendReport(rep, from, to, force, only) {   // only = { name, email }: send to that one person (Send report in the portal)
  to = to || from; var period = from === to ? from : from + '..' + to;
  if (!force && rpc_('mail_sent', { p_report: rep, p_period: period })) { Logger.log(rep + ' ' + period + ': already sent'); return 'done'; }
  var rc = only ? [only] : rpc_('mail_recipients', { p_report: rep }) || [];
  if (!rc.length) { Logger.log(rep + ': nobody ticked in Admin → Email reports'); log_(rep, period, null, 'SKIPPED', 'no recipients'); return 'none'; }
  if (rep === 'QTY_MTD') return sendCtn_(from, to, period, rc, force);   // monthly qty = salesman sales summary in cartons (same as the portal)
  var LAY = { DAMAGE: damageHtml_, GRV: grvHtml_, SALES_QTY: qtyGridHtml_, VISIT: visitHtml_, DAILY_SE: seHtml_, VAN_KM: vankmHtml_ };
  if (LAY[rep]) return sendLayout_(rep, from, period, rc, force, LAY[rep]);
  var D = rpc_('mail_data', { p_report: rep, p_from: from, p_to: to });
  if (rep === 'VAN_LOAD' && !(D.summary && D.summary.a)) { log_(rep, period, null, 'SKIPPED', 'nobody boarded'); return 'none'; }
  var title = TITLES[rep], per = from === to ? nice_(from) : nice_(from) + ' to ' + nice_(to), n = 0, groups = {};
  rc.forEach(function (x) { var k = x.branch_id ? String(x.branch_id) : 'ALL'; (groups[k] = groups[k] || []).push(x); });
  Object.keys(groups).forEach(function (k) {
    var units = k === 'ALL' ? D.units : D.units.filter(function (u) { return String(u.branch_id) === k; }); if (!units.length) return;
    var html = html_(D, units, title, per), pdf = Utilities.newBlob(html, 'text/html', 'r.html').getAs('application/pdf').setName(title.replace(/[\/]/g, '-') + '_' + per + '.pdf');
    var subj = 'Mahrjan ' + title.toLowerCase() + ' ' + per + ' · ' + summary_(rep, D) + (force === 'CORRECTED' ? ' (CORRECTED)' : '');
    groups[k].forEach(function (x) {
      var body = '<div style="font-family:Arial,sans-serif;font-size:13px;color:#12261a">Dear ' + esc_(x.name) + ',<br><br>Please find attached the ' + esc_(title.toLowerCase()) + ' report for <b>' + esc_(per) + '</b> ('
        + units.map(function (u) { return esc_(u.unit); }).join(' and ') + ').<br>' + esc_(summary_(rep, D)) + '.<br><br>Mahrjan Sales Portal</div>';
      try { MailApp.sendEmail({ to: x.email, name: 'Mahrjan Sales Portal', subject: subj, htmlBody: body, attachments: [pdf] }); n++; log_(rep, period, x.email, 'SENT'); }
      catch (e) { log_(rep, period, x.email, 'FAILED', e.message); Logger.log(rep + ' → ' + x.email + ': ' + e.message); }
    });
  });
  if (!n) throw new Error(rep + ': no email could be sent');
  Logger.log(rep + ' ' + period + ' sent to ' + n); return 'sent';
}
// the four daily reports in the old Daily Check layout (one PDF per company group: Both / Al Quoz / Ajman)
function sendLayout_(rep, d, period, rc, force, build) {
  var D = rep === 'DAILY_SE' ? rpc_('mail_variation', { p_date: d }) : rep === 'VAN_KM' ? rpc_('mail_vankm', { p_date: d }) : rpc_('mail_daily', { p_report: rep, p_date: d }), per = nice_(d), n = 0, groups = {};
  if (rep === 'VAN_KM' && !(D.units || []).length) { log_(rep, period, null, 'SKIPPED', 'nobody loaded'); return 'none'; }
  var file = { DAMAGE: 'SALESMAN WISE SALES & DAMAGE', GRV: 'GRV VS DAMAGE', SALES_QTY: 'DAILY SALES QTY', VISIT: 'CUSTOMER VISIT STATUS', DAILY_SE: 'DAILY SHORT & EXCESS', VAN_KM: 'VAN KM' }[rep];
  rc.forEach(function (x) { var k = x.branch_id ? String(x.branch_id) : 'ALL'; (groups[k] = groups[k] || []).push(x); });
  Object.keys(groups).forEach(function (k) {
    var units = k === 'ALL' ? D.units : D.units.filter(function (u) { return String(u.branch_id) === k; }); if (!units.length && rep !== 'DAILY_SE') return;
    var R = build(D, units, rep === 'GRV' ? d.split('-').reverse().join('/') : per, d), sum;
    if (rep === 'DAMAGE') sum = 'damage ' + pc_(R.G.dv, R.G.ex) + ' of sales';
    else if (rep === 'GRV') sum = R.diff ? R.diff + ' salesm' + (R.diff === 1 ? 'an' : 'en') + ' not matched' : 'all matched';
    else if (rep === 'VISIT') sum = 'served ' + R.T.served + ' of ' + R.T.total + ' · 30+ days ' + R.T.d31;
    else if (rep === 'VAN_KM') sum = R.T.vans + ' vans · ' + (R.T.over ? R.T.over + ' over 15 km' : 'none over 15 km');
    else if (rep === 'DAILY_SE') sum = R.T.men ? R.T.men + ' salesm' + (R.T.men === 1 ? 'an' : 'en') + ' · short ' + q_(R.T.s) + ' · excess ' + q_(R.T.e) + ' · AED ' + m2_(R.T.v) : 'no short or excess';
    else sum = units.map(function (u) { return unitName_(u.unit); }).join(' & ');
    var pdf = Utilities.newBlob(R.html, 'text/html', 'r.html').getAs('application/pdf').setName(file.replace(/ /g, '_') + '_' + per + '.pdf');
    groups[k].forEach(function (x) {
      var body = '<div style="font-family:Arial,sans-serif;font-size:13px;color:#12261a">Dear ' + esc_(x.name) + ',<br><br>Please find attached the ' + esc_(TITLES[rep].toLowerCase()) + ' report for <b>' + esc_(per) + '</b>.<br>' + esc_(sum) + '.<br><br>Mahrjan Sales Portal</div>';
      try { MailApp.sendEmail({ to: x.email, name: 'Mahrjan Sales Portal', subject: 'Mahrjan ' + TITLES[rep].toLowerCase() + ' ' + per + ' · ' + sum + (force === 'CORRECTED' ? ' (CORRECTED)' : ''), htmlBody: body, attachments: [pdf] }); n++; log_(rep, period, x.email, 'SENT'); }
      catch (e) { log_(rep, period, x.email, 'FAILED', e.message); Logger.log(rep + ' → ' + x.email + ': ' + e.message); }
    });
  });
  if (!n) throw new Error(rep + ': no email could be sent');
  Logger.log(rep + ' ' + period + ' sent to ' + n); return 'sent';
}
// ---------- MONTHLY SALES QTY (MTD): salesman sales summary in cartons, Normal and Promotional, with targets (data: ctn_summary) ----------
var UNIT_BY_BRANCH_ = { '1': 'AL QUOZ', '2': 'AJMAN' };
function ctnHtml_(D, units, per) {
  var days = Math.max(Number(D.days) || 0, 1), left = Math.max(Number(D.left) || 0, 0), mdays = days + left, pace = days / mdays * 100;
  var monL = Utilities.formatDate(new Date(D.month + 'T12:00:00Z'), 'UTC', 'MMMM');
  var GR = '#10783B', DK = '#0E3B26', AM = '#C98A04', RD = '#C0392B', LG = '#E6F2EA';
  var tone = function (p) { return p == null ? '#8a948e' : p >= pace ? GR : p >= pace * 0.85 ? AM : RD; };
  var f2 = function (v) { return v == null || v === '' ? '' : m2_(Number(v)); }, dash = function (v) { return Number(v) ? m2_(Number(v)) : '–'; };
  var f0 = function (v) { return String(Math.round(Number(v))).replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  var calc = function (a, t) { t = t == null ? null : Number(t); var bal = t == null ? null : Math.max(t - a, 0);
    return { t: t, ach: a, pct: t ? a / t * 100 : null, bal: bal, cur: a / days, req: bal == null ? null : left ? bal / left : bal }; };
  var R = (D.rows || []).map(function (r) { return { name: r.name, unit: r.unit, normal: Number(r.normal), raw: Number(r.raw), df: Number(r.df), fm: Number(r.fm), tn: r.t_normal, tp: r.t_promo, nt: Number(r.normal) + Number(r.raw), pt: Number(r.df) + Number(r.fm) }; });
  var page = function (kind) { var key = kind === 'n' ? 'nt' : 'pt', tk = kind === 'n' ? 'tn' : 'tp', c1 = kind === 'n' ? ['normal', 'raw'] : ['df', 'fm'], out = [], g = { a: 0, b: 0, tot: 0, t: 0, ht: false };
    var line = function (nm, a, b, tot, t, cls, rk) { var c = calc(tot, t); c.nm = nm; c.a = a; c.b = b; c.tot = tot; c.cls = cls; c.rk = rk; return c; };
    units.forEach(function (u) { var rs = R.filter(function (r) { return r.unit === u; }).sort(function (x, y) { return y[key] - x[key]; }); if (!rs.length) return;
      out.push({ head: u + ' UNIT' }); var st = { a: 0, b: 0, tot: 0, t: 0, ht: false };
      rs.forEach(function (r, i) { out.push(line(r.name, r[c1[0]], r[c1[1]], r[key], r[tk], '', i + 1)); st.a += r[c1[0]]; st.b += r[c1[1]]; st.tot += r[key]; if (r[tk] != null) { st.t += Number(r[tk]); st.ht = true; } });
      out.push(line('Sub total – ' + (u === 'AJMAN' ? 'Ajman' : 'Al Quoz'), st.a, st.b, st.tot, st.ht ? st.t : null, 'sub'));
      g.a += st.a; g.b += st.b; g.tot += st.tot; if (st.ht) { g.t += st.t; g.ht = true; } });
    out.push(line('GRAND TOTAL', g.a, g.b, g.tot, g.ht ? g.t : null, 'tot')); return out; };
  var bar = function (p, dark) { if (p == null) return ''; var w = Math.min(p, 100);
    return '<table style="border-collapse:collapse;margin-left:auto"><tr><td style="padding:0;border:0"><div style="width:80px;height:8px;background:' + (dark ? '#4f7a63' : '#e3ebe5') + ';border-radius:4px"><div style="width:' + w.toFixed(1) + '%;height:8px;background:' + (dark ? '#fff' : tone(p)) + ';border-radius:4px"></div></div></td>'
      + '<td style="padding:0 0 0 6px;border:0;font-weight:700;color:' + (dark ? '#fff' : tone(p)) + ';white-space:nowrap">' + p.toFixed(1) + '%</td></tr></table>'; };
  var tile = function (kind) { var gl = page(kind).filter(function (r) { return r.cls === 'tot'; })[0] || {};
    return '<td style="width:33%;padding:0 6px 0 0;border:0;vertical-align:top"><div style="background:' + DK + ';color:#fff;border-radius:10px;padding:10px 12px">'
      + '<div style="font-size:11px;letter-spacing:.06em;opacity:.85">' + (kind === 'n' ? 'NORMAL EGGS' : 'PROMOTIONAL EGGS') + '</div>'
      + '<div style="font-size:22px;font-weight:700">' + f2(gl.tot) + ' <span style="font-size:12px">ctn</span></div>'
      + '<div style="font-size:12px">' + (gl.t == null ? 'No target set' : 'of ' + f0(gl.t) + ' target · <b>' + gl.pct.toFixed(1) + '%</b>') + '</div>'
      + '<div style="height:7px;background:#4f7a63;border-radius:4px;margin:6px 0"><div style="width:' + Math.min(gl.pct || 0, 100).toFixed(1) + '%;height:7px;background:#fff;border-radius:4px"></div></div>'
      + '<div style="font-size:12px">Now ' + f2(gl.cur) + ' / day' + (gl.req == null ? '' : ' · need <b>' + f2(gl.req) + '</b> / day') + '</div></div></td>'; };
  var tiles = '<table style="width:100%;border-collapse:collapse;margin:0 0 10px"><tr>' + tile('n') + tile('p')
    + '<td style="width:33%;padding:0;border:0;vertical-align:top"><div style="background:' + GR + ';color:#fff;border-radius:10px;padding:10px 12px"><div style="font-size:11px;letter-spacing:.06em;opacity:.85">MONTH PROGRESS</div>'
    + '<div style="font-size:22px;font-weight:700">Day ' + days + ' <span style="font-size:12px">of ' + mdays + '</span></div>'
    + '<div style="height:7px;background:#4f9a6d;border-radius:4px;margin:6px 0"><div style="width:' + pace.toFixed(1) + '%;height:7px;background:#fff;border-radius:4px"></div></div>'
    + '<div style="font-size:12px">' + left + ' day' + (left === 1 ? '' : 's') + ' left · pace ' + pace.toFixed(1) + '%</div></div></td></tr></table>';
  var th = 'background:' + DK + ';color:#fff;padding:6px 6px;font-size:12px;border:0;text-align:right', td = 'padding:5px 6px;border-bottom:1px solid #e6ece8;text-align:right;font-size:12.5px';
  var tbl = function (kind, first) { var rows = page(kind), h = kind === 'n' ? ['Net Sales', 'Raw Egg', 'Total Normal'] : ['Day Fresh', 'Fatia / Mattana', 'Total Promotional'];
    return '<div' + (first ? '' : ' class="pg"') + '>' + head_('SALESMAN SALES SUMMARY – ' + (kind === 'n' ? 'NORMAL' : 'PROMOTIONAL') + ' EGGS (IN CARTONS)', units.length > 1 ? 'AL QUOZ & AJMAN' : units[0] + ' UNIT',
        'Period: ' + per + ' · Current rate = achieved ÷ ' + days + ' days · Required rate = balance ÷ ' + left + ' remaining days') + (first ? tiles : '')
      + '<table style="width:100%;border-collapse:collapse"><tr><th rowspan="2" style="' + th + ';text-align:left">Salesman</th><th colspan="3" style="' + th + ';text-align:center;background:#145c38">Sales (ctn)</th>'
      + '<th colspan="4" style="' + th + ';text-align:center">' + (kind === 'n' ? monL : 'Day Fresh') + ' target</th><th colspan="2" style="' + th + ';text-align:center;background:#1d4d36">Daily rate (ctn)</th></tr><tr>'
      + h.map(function (x) { return '<th style="' + th + ';background:#145c38">' + x + '</th>'; }).join('')
      + ['Target', 'Achieved', 'Achieved %', 'Balance'].map(function (x) { return '<th style="' + th + '">' + x + '</th>'; }).join('')
      + ['Current', 'Required'].map(function (x) { return '<th style="' + th + ';background:#1d4d36">' + x + '</th>'; }).join('') + '</tr>'
      + rows.map(function (r) {
        if (r.head) return '<tr><td colspan="10" style="' + td + ';text-align:left;background:' + LG + ';color:' + GR + ';font-weight:700;letter-spacing:.06em;border-left:4px solid ' + GR + '">' + esc_(r.head) + '</td></tr>';
        var tot = r.cls === 'tot', sub = r.cls === 'sub', st = td + (tot ? ';background:' + DK + ';color:#fff;font-weight:700' : sub ? ';background:#f4f8f5;font-weight:700' : '');
        var rq = r.req == null ? '' : '<b style="color:' + (tot ? '#fff' : r.req > r.cur ? RD : GR) + '">' + f2(r.req) + '</b>';
        return '<tr><td style="' + st + ';text-align:left">' + (r.rk ? '<span style="display:inline-block;width:18px;height:18px;line-height:18px;text-align:center;border-radius:9px;background:' + LG + ';color:' + GR + ';font-size:10px;font-weight:700;margin-right:6px">' + r.rk + '</span>' : '') + esc_(r.nm) + '</td>'
          + '<td style="' + st + '">' + dash(r.a) + '</td><td style="' + st + '">' + dash(r.b) + '</td><td style="' + st + ';font-weight:700' + (tot ? '' : ';color:' + DK) + '">' + f2(r.tot) + '</td>'
          + '<td style="' + st + '">' + (r.t == null ? '–' : f0(r.t)) + '</td><td style="' + st + '">' + f2(r.ach) + '</td><td style="' + st + '">' + bar(r.pct, tot) + '</td>'
          + '<td style="' + st + '">' + (r.bal == null ? '' : f2(r.bal)) + '</td><td style="' + st + '">' + f2(r.cur) + '</td><td style="' + st + '">' + rq + '</td></tr>'; }).join('')
      + '</table></div>'; };
  var gn = page('n').filter(function (r) { return r.cls === 'tot'; })[0], gp = page('p').filter(function (r) { return r.cls === 'tot'; })[0];
  var sum = 'Normal ' + f2(gn.tot) + ' ctn' + (gn.pct == null ? '' : ' (' + gn.pct.toFixed(1) + '%)') + ' · Promotional ' + f2(gp.tot) + ' ctn' + (gp.pct == null ? '' : ' (' + gp.pct.toFixed(1) + '%)');
  return { html: doc_(tbl('n', true) + tbl('p', false), true), sum: sum };
}
function sendCtn_(from, to, period, rc, force) {
  var D = rpc_('ctn_summary', { p_from: from, p_to: to }), per = from === to ? nice_(from) : nice_(from) + ' to ' + nice_(to), n = 0, groups = {};
  rc.forEach(function (x) { var k = x.branch_id ? String(x.branch_id) : 'ALL'; (groups[k] = groups[k] || []).push(x); });
  Object.keys(groups).forEach(function (k) {
    var units = k === 'ALL' ? ['AL QUOZ', 'AJMAN'] : [UNIT_BY_BRANCH_[k] || 'AL QUOZ'];
    if (!(D.rows || []).some(function (r) { return units.indexOf(r.unit) >= 0; })) return;
    var R = ctnHtml_(D, units, per), pdf = Utilities.newBlob(R.html, 'text/html', 'r.html').getAs('application/pdf').setName('MONTHLY_SALES_QTY_MTD_' + per.replace(/ /g, '_') + '.pdf');
    groups[k].forEach(function (x) {
      var body = '<div style="font-family:Arial,sans-serif;font-size:13px;color:#12261a">Dear ' + esc_(x.name) + ',<br><br>Please find attached the monthly sales qty (MTD) report for <b>' + esc_(per) + '</b>.<br>' + esc_(R.sum) + '.<br><br>Mahrjan Sales Portal</div>';
      try { MailApp.sendEmail({ to: x.email, name: 'Mahrjan Sales Portal', subject: 'Mahrjan monthly sales qty (MTD) ' + per + ' · ' + R.sum + (force === 'CORRECTED' ? ' (CORRECTED)' : ''), htmlBody: body, attachments: [pdf] }); n++; log_('QTY_MTD', period, x.email, 'SENT'); }
      catch (e) { log_('QTY_MTD', period, x.email, 'FAILED', e.message); Logger.log('QTY_MTD → ' + x.email + ': ' + e.message); }
    });
  });
  if (!n) throw new Error('QTY_MTD: no email could be sent');
  Logger.log('QTY_MTD ' + period + ' sent to ' + n); return 'sent';
}
// preview: builds the MTD PDF for 1st of this month to yesterday and saves it to Drive (no email)
function testMtdCtn() { var y = day_(864e5), D = rpc_('ctn_summary', { p_from: y.slice(0, 8) + '01', p_to: y }), R = ctnHtml_(D, ['AL QUOZ', 'AJMAN'], nice_(y.slice(0, 8) + '01') + ' to ' + nice_(y));
  var f = DriveApp.createFile(Utilities.newBlob(R.html, 'text/html', 'r.html').getAs('application/pdf').setName('TEST_MONTHLY_SALES_QTY_MTD.pdf')); Logger.log(R.sum + ' · ' + f.getUrl()); }

function safe_(rep, from, to) { try { return sendReport(rep, from, to); } catch (e) { Logger.log(rep + ' failed: ' + e.message); log_(rep, to ? from + '..' + to : from, null, 'FAILED', e.message); return 'failed'; } }

// ---------- timers ----------
function jobVanLoad() {   // 06:30 – 09:00 every 30 min: van km, sent once every van has loaded, or at 09:00 at the latest (replaced van load & boarded qty)
  var d = day_(0), h = Number(Utilities.formatDate(new Date(), TZ, 'H')), m = Number(Utilities.formatDate(new Date(), TZ, 'm'));
  if (rpc_('mail_sent', { p_report: 'VAN_KM', p_period: d })) return;
  var S = (rpc_('mail_vankm', { p_date: d }) || {}).summary || {};
  if ((S.vans || 0) < (S.expected || 0) && h * 60 + m < 9 * 60 - 5) { Logger.log(d + ': ' + (S.vans || 0) + ' of ' + S.expected + ' vans loaded — waiting'); return; }
  safe_('VAN_KM', d);
}
function jobSameDay() {   // 20:30 – 01:00: today's work day (work day ends 02:00)
  var d = day_(6 * 3600000), h = Number(Utilities.formatDate(new Date(), TZ, 'H')), last = h >= 1 && h < 4;
  var R = rpc_('mail_ready', { p_date: d }) || [], boarded = R.reduce(function (a, x) { return a + (x.boarded || 0); }, 0);
  var miss = []; R.forEach(function (x) { (x.no_return || []).forEach(function (s) { miss.push(s + ' (' + x.branch + ')'); }); if (x.boarded && !x.sales) miss.push('sales not imported (' + x.branch + ')'); });
  if (!boarded) { Logger.log(d + ': nobody boarded'); return; }
  if (miss.length && !last) { Logger.log(d + ': waiting for ' + miss.join(', ')); return; }
  ['SALES_QTY', 'DAMAGE', 'GRV', 'VISIT', 'DAILY_SE'].forEach(function (r) { safe_(r, d); });
}
function jobNight() {     // 03:05: health; Sunday: weekly; 1st/11th/21st: MTD
  safe_('HEALTH', day_(864e5));
  if (Utilities.formatDate(new Date(), TZ, 'u') === '7') { var w = lastWeek_(); ['VARIANCE', 'FOC', 'EXPIRY'].forEach(function (r) { safe_(r, w.from, w.to); }); }
  var m = mtdRange_(); if (m) safe_('QTY_MTD', m.from, m.to);
}
function jobMorningCheck() {   // 07:45: anything that should have gone and did not → ALERTS
  var y = day_(864e5 + 6 * 3600000), out = [], chk = function (r, p) { if (!rpc_('mail_sent', { p_report: r, p_period: p })) out.push(TITLES[r] + ' ' + p); };
  chk('HEALTH', day_(864e5)); ['SALES_QTY', 'DAMAGE', 'GRV', 'VISIT', 'DAILY_SE'].forEach(function (r) { chk(r, y); });
  if (!out.length) return;
  (rpc_('mail_recipients', { p_report: 'ALERTS' }) || []).forEach(function (x) {
    MailApp.sendEmail({ to: x.email, name: 'Mahrjan Sales Portal', subject: 'Mahrjan: report not sent',
      htmlBody: '<div style="font-family:Arial,sans-serif;font-size:13px">Not sent (or no recipients ticked):<br>• ' + out.map(esc_).join('<br>• ') + '<br><br>To send now: Mahrjan Mailer → run sendNow.</div>' }); });
}
// ---------- weekly stock count: emailed once when a WEEKLY batch is posted ----------
function jobStockCount() { stockCount_(); }
function stockCount_(only, onDate) {   // only + onDate: Send report in the portal (weekly counts of that date, to that one person)
  var since = new Date(Date.now() - 8 * 864e5).toISOString();
  var B = rest_('sc_batches', 'status=eq.POSTED&count_type=eq.WEEKLY&' + (onDate ? 'count_date=eq.' + onDate : 'posted_at=gte.' + since)), done = 0;
  if (!B.length) return;
  var br = {}; rest_('branches', '', 'id,name').forEach(function (b) { br[b.id] = b.name; });
  var it = {}; rest_('items', '', 'id,name,short_name,itrade_code,unit_cost,display_order').forEach(function (x) { it[x.id] = x; });
  B.forEach(function (b) { try {
    if (!only && rpc_('mail_sent', { p_report: 'STOCK_COUNT', p_period: b.batch_no })) return;
    var L = rest_('sc_lines', 'batch_id=eq.' + b.id), Sy = {}; try { rest_('sc_system', 'batch_id=eq.' + b.id).forEach(function (x) { Sy[x.item_id] = Number(x.qty); }); } catch (e) {}
    var CAT = { RAW: 'Raw egg', FG: 'Finished goods', TRAY: 'Plain tray', LTRAY: 'Labelled tray', LABEL: 'Label roll' }, by = {};
    L.forEach(function (l) { var k = l.item_id + '|' + l.category, o = by[k] = by[k] || { id: l.item_id, cat: l.category, fresh: 0, other: 0, dmg: 0, tot: 0 }, q = Number(l.total_qty) || 0;
      if (l.stock_type === 'DAMAGE') o.dmg += q; else if (l.stock_type === 'GRV' || l.stock_type === 'CLEANED') o.other += q; else o.fresh += q; o.tot += q; });
    var hasSys = Object.keys(Sy).length > 0, rows = [], val = 0, sh = 0, ex = 0;
    Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, c) { return (a.cat < c.cat ? -1 : a.cat > c.cat ? 1 : 0) || ((it[a.id] || {}).display_order || 0) - ((it[c.id] || {}).display_order || 0); }).forEach(function (o) {
      var x = it[o.id] || {}, sys = Sy[o.id], dif = hasSys && sys != null ? Math.round((o.tot - sys) * 100) / 100 : '', v = dif === '' ? '' : Math.round(dif * (Number(x.unit_cost) || 0) * 100) / 100;
      if (v !== '') val += v; if (dif !== '' && dif < 0) sh += -dif; if (dif !== '' && dif > 0) ex += dif;
      rows.push([CAT[o.cat] || o.cat, x.short_name || x.name || ('#' + o.id), o.fresh, o.other, o.dmg, o.tot].concat(hasSys ? [sys == null ? '' : sys, dif, v] : [])); });
    var D = { summary: {}, units: [{ branch_id: b.branch_id, unit: br[b.branch_id] || '', note: hasSys ? '' : 'iTrade stock not uploaded for this batch yet — differences not shown.',
      sections: [{ heading: 'Batch ' + b.batch_no + ' · counted ' + b.count_date + ' · ' + L.length + ' entries', num_from: 2,
        columns: ['Category', 'Item', 'Fresh', 'Repacked / Cleaned', 'Damage', 'Counted'].concat(hasSys ? ['iTrade', 'Difference', 'Difference AED'] : []), rows: rows,
        total: hasSys ? ['Total', '', '', '', '', '', '', '', Math.round(val * 100) / 100] : null }] }] };
    var rc = only ? [only] : (rpc_('mail_recipients', { p_report: 'STOCK_COUNT' }) || []).filter(function (x) { return !x.branch_id || String(x.branch_id) === String(b.branch_id); });
    if (!rc.length) { Logger.log('STOCK_COUNT ' + b.batch_no + ': nobody ticked'); return; }
    var title = TITLES.STOCK_COUNT, per = nice_(b.count_date), html = html_(D, D.units, title, per), pdf = Utilities.newBlob(html, 'text/html', 'r.html').getAs('application/pdf').setName('STOCK COUNT_' + b.batch_no + '.pdf');
    var sum = rows.length + ' items' + (hasSys ? ' · short ' + fmt_(sh) + ' · excess ' + fmt_(ex) + ' · AED ' + (Math.round(val * 100) / 100).toFixed(2) : '');
    rc.forEach(function (x) { try { MailApp.sendEmail({ to: x.email, name: 'Mahrjan Sales Portal', subject: 'Mahrjan weekly stock count ' + per + ' · ' + (br[b.branch_id] || '') + ' · ' + sum,
        htmlBody: '<div style="font-family:Arial,sans-serif;font-size:13px">Dear ' + esc_(x.name) + ',<br><br>Please find attached the weekly stock count <b>' + esc_(b.batch_no) + '</b> (' + esc_(br[b.branch_id] || '') + ', ' + esc_(per) + ').<br>' + esc_(sum) + '.<br><br>Mahrjan Sales Portal</div>', attachments: [pdf] });
        log_('STOCK_COUNT', b.batch_no, x.email, 'SENT'); done++; } catch (e) { log_('STOCK_COUNT', b.batch_no, x.email, 'FAILED', e.message); } });
  } catch (e) { Logger.log('stock count ' + b.batch_no + ': ' + e.message); log_('STOCK_COUNT', b.batch_no, null, 'FAILED', e.message); } });
  Logger.log('stock count emails sent: ' + done); return done;
}
// ---------- Send report (portal → Admin → Email reports): every 5 minutes, send what the admin asked for ----------
function jobResend() {
  var R = rpc_('mail_resend_take', {}) || [];
  R.forEach(function (q) {
    var d = String(q.on_date).slice(0, 10), who = { name: q.name || 'Sir/Madam', email: q.email, branch_id: null }, bad = [];
    var w = new Date(d + 'T00:00:00Z'), dow = w.getUTCDay(), f = function (n) { return new Date(w.getTime() + n * 864e5).toISOString().slice(0, 10); };
    NOTE_ = 'Send report';
    (q.reports || []).forEach(function (r) { try {
        if (r === 'STOCK_COUNT') { if (!stockCount_(who, d)) bad.push(TITLES[r] + ': no weekly count on ' + nice_(d)); }
        else if (['VARIANCE', 'FOC', 'EXPIRY'].indexOf(r) >= 0) sendReport(r, f(-dow), f(6 - dow), true, who);   // Sunday – Saturday week of the date
        else if (r === 'QTY_MTD') sendReport(r, d.slice(0, 8) + '01', d, true, who);
        else if (sendReport(r, d, d, true, who) === 'none') bad.push(TITLES[r] + ': nothing to send for ' + nice_(d));
      } catch (e) { bad.push(TITLES[r] + ': ' + e.message); } });
    NOTE_ = null;
    rpc_('mail_resend_done', { p_id: q.id, p_status: bad.length === (q.reports || []).length ? 'FAILED' : 'SENT', p_note: bad.join('; ') || null });
  });
}

// ---------- daily backup to Google Drive (the free database plan has no backups) ----------
var BACKUP_TABLES = ['branches','routes','vans','staff','customers','customer_assignment','items','item_recipe','van_day','loading_lines','return_lines','expenses','collections',
  'requirement_lines','sales_lines','sales_deletes','petty_cash','day_close_items','wh_batches','wh_lines','sc_batches','sc_lines','sc_system','office_log','email_recipients','role_access'];
function jobBackup() {
  var day = day_(0), blobs = [], miss = [];
  var all = BACKUP_TABLES; try { all = rpc_('backup_tables', {}) || BACKUP_TABLES; } catch (e) { Logger.log('backup_tables: ' + e.message); }   // every table, read past the access rules (admin / mailer only)
  all.forEach(function (t) { try { var rows = [];
      for (var off = 0; ; off += 5000) { var p = rpc_('backup_table', { p_table: t, p_offset: off, p_limit: 5000 }) || []; rows = rows.concat(p); if (p.length < 5000) break; }
      blobs.push(Utilities.newBlob(JSON.stringify(rows), 'application/json', t + '.json')); }
    catch (e) { try { blobs.push(Utilities.newBlob(JSON.stringify(rest_(t, '')), 'application/json', t + '.json')); } catch (e2) { miss.push(t); Logger.log('backup ' + t + ': ' + e2.message); } } });
  try { blobs.push(Utilities.newBlob(rpc_('backup_schema', {}), 'text/plain', '_schema.sql')); } catch (e) { Logger.log('backup_schema: ' + e.message); }
  var it = DriveApp.getFoldersByName('Mahrjan Backup'), folder = it.hasNext() ? it.next() : DriveApp.createFolder('Mahrjan Backup');
  folder.createFile(Utilities.zip(blobs, 'mahrjan-backup-' + day + '.zip'));
  var old = Date.now() - 30 * 864e5, f = folder.getFiles(); while (f.hasNext()) { var x = f.next(); if (/^mahrjan-backup-/.test(x.getName()) && x.getDateCreated().getTime() < old) x.setTrashed(true); }
  log_('BACKUP', day, null, miss.length ? 'FAILED' : 'SENT', blobs.length + ' tables saved' + (miss.length ? '; not readable by the mailer login: ' + miss.join(', ') : ''));
  Logger.log('backup ' + day + ': ' + blobs.length + ' tables' + (miss.length ? ', missing ' + miss.join(', ') : ''));
}

function setup() {
  var H = ['jobVanLoad', 'jobSameDay', 'jobNight', 'jobMorningCheck', 'jobStockCount', 'jobBackup', 'jobResend'];
  ScriptApp.getProjectTriggers().forEach(function (t) { if (H.indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  var at = function (fn, h, m) { ScriptApp.newTrigger(fn).timeBased().atHour(h).nearMinute(m).everyDays(1).inTimezone(TZ).create(); };
  [[6, 30], [7, 0], [7, 30], [8, 0], [8, 30], [9, 0]].forEach(function (x) { at('jobVanLoad', x[0], x[1]); }); at('jobNight', 3, 5); at('jobMorningCheck', 7, 45); at('jobStockCount', 9, 0); at('jobStockCount', 21, 0); at('jobBackup', 2, 30);
  [[20, 30], [21, 0], [21, 30], [22, 0], [23, 0], [0, 0], [1, 0]].forEach(function (x) { at('jobSameDay', x[0], x[1]); });
  ScriptApp.newTrigger('jobResend').timeBased().everyMinutes(5).create();
  Logger.log('Timers created. Run testAll to check.');
}
// ---------- manual ----------
function testAll() { var y = day_(864e5 + 6 * 3600000), w = lastWeek_(), t = function (r, f, to) { try { Logger.log(r + ': ' + sendReport(r, f, to, true)); } catch (e) { Logger.log(r + ' FAILED: ' + e.message); } };
  ['VAN_KM','SALES_QTY','DAMAGE','GRV','VISIT','HEALTH'].forEach(function (r) { t(r, y, y); });
  ['VARIANCE','FOC','EXPIRY'].forEach(function (r) { t(r, w.from, w.to); }); t('QTY_MTD', y.slice(0, 8) + '01', y); }
/** Send yesterday's visit report again (to check its layout). */
/** Send yesterday's daily short & excess again (to check its layout). */
function testVanKm() { Logger.log('VAN_KM: ' + sendReport('VAN_KM', day_(0), day_(0), true)); }
function testDailySe() { var y = day_(864e5 + 6 * 3600000); Logger.log('DAILY_SE: ' + sendReport('DAILY_SE', y, y, true)); }
function testVisit() { var y = day_(864e5 + 6 * 3600000); Logger.log('VISIT: ' + sendReport('VISIT', y, y, true)); }
/** Send only the reports that are not sent yet (after a failed testAll). */
function testRest() { var y = day_(864e5 + 6 * 3600000), w = lastWeek_(), t = function (r, f, to) { try { Logger.log(r + ': ' + sendReport(r, f, to)); } catch (e) { Logger.log(r + ' FAILED: ' + e.message); } };
  ['VAN_KM','SALES_QTY','DAMAGE','GRV','VISIT','HEALTH'].forEach(function (r) { t(r, y, y); });
  ['VARIANCE','FOC','EXPIRY'].forEach(function (r) { t(r, w.from, w.to); }); t('QTY_MTD', y.slice(0, 8) + '01', y); }
/** Re-send one report: change the values below, then Run. */
function sendNow() { sendReport('DAMAGE', '2026-11-20', '2026-11-20', 'CORRECTED'); }
