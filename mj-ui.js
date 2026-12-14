/* Mahrjan app popups: one styled yes/no card (MJ_ASK) and one styled message bar (MJ_TOAST).
   Used by the van sales app, the warehouse module and the stock count in place of the browser's grey boxes. */
(function () {
  if (window.MJ_ASK) return;
  var CSS = '#mjask{position:fixed;inset:0;z-index:2147483646;background:rgba(13,40,24,.55);display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;font-family:Archivo,system-ui,sans-serif}'
    + '#mjask .c{background:#fff;color:#14181a;border-radius:16px;width:100%;max-width:380px;max-height:86vh;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 16px 40px rgba(0,0,0,.3)}'
    + '#mjask .h{padding:16px 18px 6px;font:700 17px Archivo,system-ui,sans-serif;display:flex;gap:10px;align-items:center}'
    + '#mjask .h i{flex:none;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:800 16px Archivo,system-ui,sans-serif;font-style:normal;color:#fff;background:#C98A04}'
    + '#mjask.dg .h i{background:#B3261E}'
    + '#mjask .b{padding:4px 18px 14px;overflow:auto;font:400 14px/1.5 Archivo,system-ui,sans-serif;color:#33413a}'
    + '#mjask .b p{margin:6px 0}#mjask .b ul{margin:6px 0;padding:8px 10px;list-style:none;background:#f3f6f4;border-radius:10px;font:500 13px/1.55 "IBM Plex Mono",monospace;color:#14181a}'
    + '#mjask .f{display:flex;gap:8px;padding:12px 14px;border-top:1px solid #e6ebe8}'
    + '#mjask button{flex:1;min-height:48px;border-radius:12px;font:700 15px Archivo,system-ui,sans-serif;cursor:pointer;border:1px solid #cdd6d0;background:#fff;color:#14181a}'
    + '#mjask button.y{background:#117537;border-color:#117537;color:#fff}#mjask.dg button.y{background:#B3261E;border-color:#B3261E}'
    + '#mjtoast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147483647;width:max-content;max-width:min(92vw,420px);box-sizing:border-box;display:flex;gap:10px;align-items:flex-start;'
    + 'padding:12px 14px;border-radius:12px;background:#14181a;color:#fff;font:600 14px/1.4 Archivo,system-ui,sans-serif;box-shadow:0 8px 22px rgba(0,0,0,.28);cursor:pointer;transition:opacity .2s}'
    + '#mjtoast i{flex:none;width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:800 13px Archivo,system-ui,sans-serif;font-style:normal;background:rgba(255,255,255,.18)}'
    + '#mjtoast.bad{background:#B3261E}#mjtoast.ok{background:#117537}@media print{#mjask,#mjtoast{display:none!important}}';
  function css() { if (document.getElementById('mjuicss')) return; var s = document.createElement('style'); s.id = 'mjuicss'; s.textContent = CSS; document.head.appendChild(s); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  // text: the old confirm text. Lines that follow a "…:" line become a list; the last paragraph is the question.
  function body(text) {
    var paras = String(text).split(/\n\s*\n/), out = '';
    paras.forEach(function (p) { var L = p.split('\n').filter(function (x) { return x.trim() !== ''; }); if (!L.length) return;
      if (L.length > 1) { out += '<p>' + esc(L[0]) + '</p><ul>' + L.slice(1).map(function (x) { return '<li>' + esc(x.trim()) + '</li>'; }).join('') + '</ul>'; }
      else out += '<p>' + esc(L[0]) + '</p>'; });
    return out;
  }
  window.MJ_ASK = function (text, o) {
    o = o || {}; css();
    return new Promise(function (res) {
      var old = document.getElementById('mjask'); if (old) old.remove();
      var d = document.createElement('div'); d.id = 'mjask'; if (o.danger) d.className = 'dg';
      d.setAttribute('role', 'alertdialog'); d.setAttribute('aria-modal', 'true');
      d.innerHTML = '<div class="c"><div class="h"><i>' + (o.danger ? '✕' : '!') + '</i><span>' + esc(o.title || 'Please confirm') + '</span></div>'
        + '<div class="b">' + body(text) + '</div><div class="f"><button type="button" class="n">' + esc(o.no || 'Cancel') + '</button><button type="button" class="y">' + esc(o.ok || 'Yes') + '</button></div></div>';
      var done = function (v) { d.remove(); document.removeEventListener('keydown', key, true); res(v); };
      var key = function (e) { if (e.key === 'Escape') { e.preventDefault(); done(false); } };
      d.querySelector('.n').onclick = function () { done(false); };
      d.querySelector('.y').onclick = function () { done(true); };
      document.addEventListener('keydown', key, true);
      document.body.appendChild(d); setTimeout(function () { var b = d.querySelector('.y'); if (b) b.focus(); }, 30);
    });
  };
  var BAD = /not posted|not saved|nothing was saved|^not |first|^enter |must|can be .* at most|less than|max |missing|failed|error|expired|no connection|no reply|cannot|can't|wrong|not found|not allowed|not open|not connected|numbers only|stopped/i;
  var OK = /^✓|posted|saved|deleted|restored|copied|sent|updated|added|done|closed/i;
  var tmr = null;
  window.MJ_TOAST = function (msg, kind) {
    css(); var m = String(msg == null ? '' : msg); if (!m) return;
    var t = document.getElementById('mjtoast'); if (!t) { t = document.createElement('div'); t.id = 'mjtoast'; t.setAttribute('role', 'status'); t.onclick = function () { t.style.opacity = '0'; setTimeout(function () { t.remove(); }, 200); }; }
    var k = kind || (BAD.test(m) ? 'bad' : OK.test(m) ? 'ok' : '');
    t.className = k; t.innerHTML = '<i>' + (k === 'bad' ? '✕' : k === 'ok' ? '✓' : 'i') + '</i><span>' + esc(m.replace(/^✓\s*/, '')) + '</span>';
    t.style.opacity = '1'; document.body.appendChild(t);
    clearTimeout(tmr); tmr = setTimeout(function () { t.style.opacity = '0'; setTimeout(function () { if (t.style.opacity === '0') t.remove(); }, 250); }, k === 'bad' ? 6000 : 4000);
  };
})();
