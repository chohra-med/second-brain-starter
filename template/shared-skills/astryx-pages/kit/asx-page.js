/* asx-page.js: the small shared script of the Astryx page kit. No network, no library.
   build-page.mjs inlines it between the ASX:SCRIPT markers.
   - Copy buttons: <button data-copy="id"> copies the element with that id. Text for a ticket or a message is real HTML
     (written as text/html and text/plain through ClipboardItem). An element marked data-plain (a terminal command or
     an answers line) is copied as plain text, with a <pre> as its HTML form.
   - Tabs: [data-asx-tabs] holds buttons with role="tab" and aria-controls, and the panels they name.
   - Dialogs: [data-asx-open="id"] opens a native <dialog>; [data-asx-close] closes the one around it.
   - Notes box: saved in this browser only; "Copy notes for chat" is how they reach the agent.
   - Choices: [data-asx-choice] boxes with two buttons, a counter and "Copy my decisions".
   - Stacked tables: table.asx-table.is-stack gets column labels on its cells and explicit table roles. */
(function () {
  function say(btn, msg) {
    var o = btn.getAttribute('data-label') || btn.textContent;
    btn.setAttribute('data-label', o);
    btn.textContent = msg;
    setTimeout(function () { btn.textContent = o; }, 1600);
  }
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function copyRich(html, text, btn, src) {
    function done(ok) { say(btn, ok ? 'Copied' : 'Press Cmd+C'); }
    function fallback() {
      var ok = false, ta;
      try {
        ta = document.createElement('textarea');
        ta.value = text; ta.className = 'asx-visually-hidden';
        document.body.appendChild(ta); ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e) { ok = false; }
      if (ok) { done(true); return; }
      try {
        var r = document.createRange(); r.selectNodeContents(src);
        var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      } catch (e2) { /* nothing to select */ }
      say(btn, 'Selected: press Cmd+C');
    }
    try {
      if (window.ClipboardItem && navigator.clipboard && navigator.clipboard.write) {
        navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([text], { type: 'text/plain' })
        })]).then(function () { done(true); }, fallback);
      } else if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }, fallback);
      } else { fallback(); }
    } catch (e) { fallback(); }
  }
  document.querySelectorAll('button[data-copy]').forEach(function (b) {
    b.addEventListener('click', function () {
      var el = document.getElementById(b.getAttribute('data-copy'));
      if (!el) { say(b, 'Nothing to copy'); return; }
      var text = el.innerText || el.textContent || '';
      var html = el.hasAttribute('data-plain') ? '<pre>' + esc(text) + '</pre>' : el.innerHTML;
      copyRich(html, text.trim(), b, el);
    });
  });

  document.querySelectorAll('[data-asx-tabs]').forEach(function (box) {
    var tabs = Array.prototype.slice.call(box.querySelectorAll('[role="tab"]'));
    function select(t, focus) {
      tabs.forEach(function (x) {
        var on = x === t;
        x.setAttribute('aria-selected', String(on));
        x.setAttribute('tabindex', on ? '0' : '-1');
        var p = document.getElementById(x.getAttribute('aria-controls'));
        if (p) p.hidden = !on;
      });
      if (focus) t.focus();
    }
    tabs.forEach(function (t, i) {
      t.addEventListener('click', function () { select(t, false); });
      t.addEventListener('keydown', function (e) {
        var n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : null;
        if (n === null) return;
        e.preventDefault(); select(tabs[(n + tabs.length) % tabs.length], true);
      });
    });
    if (tabs.length) select(tabs.filter(function (x) { return x.getAttribute('aria-selected') === 'true'; })[0] || tabs[0], false);
  });

  document.querySelectorAll('[data-asx-open]').forEach(function (b) {
    b.addEventListener('click', function () {
      var d = document.getElementById(b.getAttribute('data-asx-open'));
      if (!d) return;
      if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
    });
  });
  document.querySelectorAll('[data-asx-close]').forEach(function (b) {
    b.addEventListener('click', function () {
      var d = b.closest('dialog');
      if (!d) return;
      if (typeof d.close === 'function') d.close(); else d.removeAttribute('open');
    });
  });

  var save = document.getElementById('asx-n-save');
  if (save) {
    var KEY = 'asx-notes:' + document.title;
    var list = document.getElementById('asx-n-list'), msg = document.getElementById('asx-n-msg');
    var load = function () { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } };
    var store = function (a) { try { localStorage.setItem(KEY, JSON.stringify(a)); return true; } catch (e) { return false; } };
    var render = function () {
      list.innerHTML = '';
      load().forEach(function (n) { var li = document.createElement('li'); li.textContent = '[' + n.about + '] ' + n.text + ' (' + n.at + ')'; list.appendChild(li); });
    };
    save.addEventListener('click', function () {
      var t = document.getElementById('asx-n-text').value.trim();
      if (!t) { msg.textContent = 'Write a note first.'; return; }
      var a = load(); a.push({ about: document.getElementById('asx-n-about').value, text: t, at: new Date().toLocaleString() });
      msg.textContent = store(a) ? 'Note saved in this browser. Use "Copy notes for chat" to send them.' : 'This browser blocks storage: copy the note into the chat instead.';
      document.getElementById('asx-n-text').value = ''; render();
    });
    document.getElementById('asx-n-copy').addEventListener('click', function (e) {
      var lines = load().map(function (n) { return '- [' + n.about + '] ' + n.text; }).join('\n');
      var text = 'Notes on the page "' + document.title + '":\n' + (lines || '- (no notes)');
      copyRich('<pre>' + esc(text) + '</pre>', text, e.currentTarget, list);
    });
    render();
  }

  /* Two-way choices. Markup:
       <div class="asx-choice" data-asx-choice="A1" data-asx-title="Spacing inside cards">
         <button class="asx-button is-primary" type="button" data-asx-pick="Validate" aria-pressed="false">Validate</button>
         <button class="asx-button" type="button" data-asx-pick="Not now" aria-pressed="false">Not now</button>
         <p class="asx-choice__state" role="status"></p>
       </div>
     A second click on the chosen button clears it. Choices are kept in this browser only (when storage is allowed);
     [data-asx-choice-count] shows "n of m chosen"; a button with data-asx-copy-choices copies one plain line per
     choice: id | title | choice. Nothing is sent anywhere: the copied text is how a choice reaches the agent.
     A RadioList works the same way: <fieldset data-asx-choice="Q1" data-asx-title="..."> holding <input type="radio" name="..."
     data-asx-pick="the option text">. Nothing is pre-selected; the checked radio is the choice. */
  var choiceBoxes = Array.prototype.slice.call(document.querySelectorAll('[data-asx-choice]'));
  if (choiceBoxes.length) {
    var CKEY = 'asx-choices:' + document.title;
    var chosen = {};
    try { chosen = JSON.parse(localStorage.getItem(CKEY) || '{}') || {}; } catch (e) { chosen = {}; }
    var keep = function () { try { localStorage.setItem(CKEY, JSON.stringify(chosen)); return true; } catch (e) { return false; } };
    var paint = function () {
      var n = 0;
      choiceBoxes.forEach(function (box) {
        var id = box.getAttribute('data-asx-choice'), pick = chosen[id] || '';
        if (pick) { n++; box.setAttribute('data-asx-chosen', pick); } else { box.removeAttribute('data-asx-chosen'); }
        box.querySelectorAll('[data-asx-pick]').forEach(function (b) {
          if (b.type === 'radio') b.checked = b.getAttribute('data-asx-pick') === pick;
          else b.setAttribute('aria-pressed', String(b.getAttribute('data-asx-pick') === pick));
        });
        var st = box.querySelector('.asx-choice__state');
        if (st) st.textContent = pick ? 'Your choice: ' + pick : 'No choice yet';
      });
      document.querySelectorAll('[data-asx-choice-count]').forEach(function (el) {
        el.textContent = n + ' of ' + choiceBoxes.length + ' chosen';
      });
    };
    choiceBoxes.forEach(function (box) {
      var id = box.getAttribute('data-asx-choice');
      box.querySelectorAll('[data-asx-pick]').forEach(function (b) {
        if (b.type === 'radio') { /* RadioList: a fieldset of real radio inputs; the choice is the one checked */
          b.addEventListener('change', function () { if (b.checked) { chosen[id] = b.getAttribute('data-asx-pick'); keep(); paint(); } });
          return;
        }
        b.addEventListener('click', function () {
          var v = b.getAttribute('data-asx-pick');
          if (chosen[id] === v) delete chosen[id]; else chosen[id] = v;
          keep(); paint();
        });
      });
    });
    document.querySelectorAll('[data-asx-copy-choices]').forEach(function (b) {
      b.addEventListener('click', function () {
        var head = b.getAttribute('data-asx-copy-choices') || ('Decisions on the page "' + document.title + '"');
        var lines = choiceBoxes.map(function (box) {
          var id = box.getAttribute('data-asx-choice');
          return '- ' + id + ' | ' + (box.getAttribute('data-asx-title') || '') + ' | ' + (chosen[id] || 'No choice yet');
        });
        var text = head + ':\n' + lines.join('\n');
        copyRich('<pre>' + esc(text) + '</pre>', text, b, choiceBoxes[0]);
      });
    });
    paint();
  }

  /* Table rows as cards on a phone. A table with class "asx-table is-stack" becomes one
     card per row below 480 px (the CSS does that). Here each cell gets its column name in data-asx-label, unless the
     page wrote one, and the table gets explicit table roles, because display:block drops them in some browsers. */
  Array.prototype.forEach.call(document.querySelectorAll('table.asx-table.is-stack'), function (t) {
    var heads = Array.prototype.map.call(t.querySelectorAll('thead th'), function (th) { return (th.textContent || '').trim(); });
    t.setAttribute('role', 'table');
    Array.prototype.forEach.call(t.querySelectorAll('thead, tbody'), function (g) { g.setAttribute('role', 'rowgroup'); });
    Array.prototype.forEach.call(t.querySelectorAll('tr'), function (tr) {
      tr.setAttribute('role', 'row');
      var col = 0;
      Array.prototype.forEach.call(tr.children, function (c) {
        if (c.tagName === 'TH') {
          c.setAttribute('role', c.parentNode.parentNode.tagName === 'THEAD' ? 'columnheader' : 'rowheader');
        } else {
          c.setAttribute('role', 'cell');
          if (!c.hasAttribute('data-asx-label') && heads[col]) c.setAttribute('data-asx-label', heads[col]);
        }
        col += c.colSpan || 1;
      });
    });
  });

  /* "On this page" outline (documentation frame): the link of the section being read gets aria-current="true".
     Plain scroll handler, no library; without it the links still work. */
  var outline = document.querySelector('[data-asx-outline]');
  if (outline) {
    var olinks = Array.prototype.slice.call(outline.querySelectorAll('a[href^="#"]'));
    var otargets = olinks.map(function (a) { return document.getElementById(a.getAttribute('href').slice(1)); });
    var oqueued = false;
    var omark = function () {
      oqueued = false;
      var cur = -1;
      otargets.forEach(function (t, i) { if (t && t.getBoundingClientRect().top <= 96) cur = i; });
      olinks.forEach(function (a, i) { if (i === cur) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
    };
    var oqueue = function () { if (!oqueued) { oqueued = true; (window.requestAnimationFrame || setTimeout)(omark); } };
    window.addEventListener('scroll', oqueue, { passive: true });
    window.addEventListener('resize', oqueue);
    omark();
  }
})();
