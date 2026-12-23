/* layouts/decide.js: the working part of the review and report layouts. No network, no library.
   The author writes only the question, the pictures, the reasons and the recommendation. This script adds Approve, Comment
   and Reject to every .asx-dec, the list at the side, the large picture view and the one button that copies all answers.
   Answers stay in this browser, under a key that holds the page name and its version. Nothing is sent, nothing is started.
   The scene review (data-asx-layout="scenes") is a review page with one card per scene of one reel: a strip of the
   scenes at the top instead of the list at the side, a player that plays only its scene, and the answers copied per scene number. */
(function () {
  var main = document.querySelector('main[data-asx-layout="review"], main[data-asx-layout="report"], main[data-asx-layout="scenes"]');
  if (!main) return;
  var root = document.documentElement;
  var isScenes = main.getAttribute('data-asx-layout') === 'scenes';
  var isReview = main.getAttribute('data-asx-layout') === 'review' || isScenes;
  var KEY = 'asx-answers:' + main.getAttribute('data-asx-page') + ':' + main.getAttribute('data-asx-version');
  var sendTo = main.getAttribute('data-asx-send-to') || 'the chat';
  var WORD = { approve: 'Approved', comment: 'Commented', reject: 'Rejected' };
  var each = function (list, fn) { Array.prototype.forEach.call(list, fn); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function button(text, cls) { var b = el('button', 'asx-button' + (cls ? ' ' + cls : ''), text); b.type = 'button'; return b; }
  function calm() { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }

  /* ---------- look: theme and light or dark ---------- */
  var LOOK = 'asx-look', look = {};
  try { look = JSON.parse(localStorage.getItem(LOOK) || '{}') || {}; } catch (e) { look = {}; }
  function setLook() {
    if (look.theme && (root.getAttribute('data-asx-themes') || '').indexOf(look.theme + ':') >= 0) root.setAttribute('data-astryx-theme', look.theme);
    if (look.mode) root.setAttribute('data-theme', look.mode); else root.removeAttribute('data-theme');
    try { localStorage.setItem(LOOK, JSON.stringify(look)); } catch (e) { /* works without storage */ }
  }
  function segment(label, options, current, pick) {
    var g = el('div', 'asx-seg'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', label);
    options.forEach(function (o) {
      var b = el('button', '', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(o[0] === current));
      b.addEventListener('click', function () { each(g.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); }); pick(o[0]); });
      g.appendChild(b);
    });
    return g;
  }
  setLook();
  var lookBox = main.querySelector('.asx-look');
  if (lookBox) {
    var themes = (root.getAttribute('data-asx-themes') || '').split(',').filter(Boolean).map(function (t) { return t.split(':'); });
    if (themes.length > 1) lookBox.appendChild(segment('Brand', themes, root.getAttribute('data-astryx-theme'), function (v) { look.theme = v; setLook(); }));
    lookBox.appendChild(segment('Light or dark', [['', 'Auto'], ['light', 'Light'], ['dark', 'Dark']], look.mode || '', function (v) { look.mode = v; setLook(); }));
  }

  /* ---------- answers ---------- */
  var answers = {}, kept = true;
  try { answers = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { kept = false; }
  function keep() { try { localStorage.setItem(KEY, JSON.stringify(answers)); kept = true; } catch (e) { kept = false; } }
  var decs = Array.prototype.slice.call(main.querySelectorAll('.asx-dec')).map(function (box, i) {
    return { box: box, n: i + 1, num: box.getAttribute('data-asx-scene') || String(i + 1), id: box.getAttribute('data-asx-id') || String(i + 1), q: box.querySelector('.asx-dec__q'),
      short: box.getAttribute('data-asx-short'), small: !!box.closest('.asx-small'), extra: box.getAttribute('data-asx-extra') || main.getAttribute('data-asx-extra'),
      open: box.getAttribute('data-asx-comment') || main.getAttribute('data-asx-comment'),
      was: box.getAttribute('data-asx-was'), wasNote: box.getAttribute('data-asx-was-note'), fresh: box.getAttribute('data-asx-new') };
  });
  decs.forEach(function (d) { d.title = d.q.textContent.trim(); var r = d.box.querySelector('.asx-dec__rec strong'); d.rec = r ? r.textContent.trim() : ''; });
  // An answer given on an earlier version of the page, for a card that did not change (data-asx-was="approve" with
  // data-asx-was-note saying where it comes from). The card starts with that answer until the reader changes or takes it back;
  // the copied text names where it came from.
  decs.forEach(function (d) { if (d.was && WORD[d.was] && !answers[d.id]) answers[d.id] = { v: d.was, carried: d.wasNote || 'from an earlier version' }; });
  var carried = function (a) { return a.carried ? ' (' + a.carried + ')' : ''; };
  var live = el('p', 'asx-visually-hidden'); live.setAttribute('role', 'status'); main.appendChild(live);
  var lockUntil = 0; /* after a fold the next decision slides under the pointer: a double click must not answer it */
  var get = function (d) { return answers[d.id] || {}; };
  var isOpen = function (d) { return !get(d).v; };
  var count = function () { return decs.filter(function (d) { return !isOpen(d); }).length; };

  decs.forEach(function (d) {
    var box = d.box;
    if (!box.id) box.id = 'decision-' + d.n;
    d.q.setAttribute('tabindex', '-1');
    var head = el('div', 'asx-dec__head'), label = el('div', 'asx-dec__label'), body = el('div', 'asx-dec__body');
    d.mark = el('span', 'asx-mark' + (d.small ? ' is-quiet' : ''), d.num); d.mark.setAttribute('aria-hidden', 'true');
    d.state = el('span', 'asx-state', '');
    label.append(d.mark, d.state);
    // data-asx-new="New scene": a card that was not on the earlier version is marked with that word
    if (d.fresh) label.appendChild(el('span', 'asx-new', d.fresh));
    d.again = button('Open again', 'asx-dec__again'); d.again.hidden = true;
    d.again.setAttribute('aria-label', 'Open again: ' + d.title);
    d.said = el('span', 'asx-dec__said asx-state'); d.said.hidden = true;
    while (box.firstChild) { var c = box.firstChild; if (c === d.q) box.removeChild(c); else body.appendChild(c); }
    head.append(label, d.q, d.again);
    d.q.appendChild(d.said);
    box.append(head, body);
    d.body = body;

    var dock = el('div', 'asx-dock'), row = el('div', 'asx-dock__row'), acts = el('div', 'asx-answers');
    acts.setAttribute('role', 'group'); acts.setAttribute('aria-label', 'Your answer: ' + d.title);
    var rec = body.querySelector('.asx-dec__rec'); if (rec && !d.small) row.appendChild(rec);
    d.b = { approve: button('Approve', d.small ? '' : 'is-primary'), comment: button('Comment'), reject: button('Reject') };
    acts.append(d.b.approve, d.b.comment, d.b.reject);
    d.acts = acts;
    if (d.extra) {
      var lab = el('label', 'asx-extra'); d.x = el('input'); d.x.type = 'checkbox'; lab.append(d.x, document.createTextNode(d.extra));
      d.x.checked = !!get(d).extra;
      d.x.addEventListener('change', function () { var a = get(d); a.extra = d.x.checked; answers[d.id] = a; keep(); paint(); });
      acts.appendChild(lab);
    }
    row.appendChild(acts); dock.appendChild(row);

    var say = el('div', 'asx-say'); say.hidden = true; say.id = box.id + '-say';
    var sl = el('label', '', 'Your comment'); d.t = el('textarea', 'asx-input'); d.t.id = box.id + '-text'; sl.htmlFor = d.t.id; d.t.value = get(d).text || '';
    var sr = el('div', 'asx-say__row'), save = button('Save comment', 'is-primary'), close = button('Close'), sm = el('span', 'asx-say__msg'); sm.setAttribute('role', 'status');
    sr.append(save, close, sm); say.append(sl, d.t, sr);
    // The comment field sits under the answer bar, not inside it: the bar floats over the card while
    // its content scrolls by, and an open field inside it covered half the picture.
    // pin marks where the content ends; while it is below the screen, the bar floats and shows only its buttons.
    var pin = el('div', 'asx-dock__pin');
    body.append(pin, dock, say);
    // The comment belongs beside the video it is about. A card that holds a video gets two parts:
    // the video, and beside it (on a wide card) everything else: the text, the answer bar and the comment field. review.css puts
    // them side by side when the card is wide enough and one under the other on a phone. In a scene card the answer bar and the
    // comment field come first, right beside the player, and the scene's script, voice, captions, motion and sounds follow.
    var media = null;
    if (!d.small) each(body.children, function (c) { if (!media && c !== pin && c !== dock && c !== say && (c.tagName === 'VIDEO' || c.querySelector('video'))) media = c; });
    if (media) {
      var side = el('div', 'asx-dec__side');
      Array.prototype.slice.call(body.children).forEach(function (c) { if (c !== media) side.appendChild(c); });
      // a scene card: the answer bar and the comment field are one group, so on a wide card both stay in view beside the player
      // while the scene sheet scrolls by (scenes.css)
      if (isScenes) { var act = el('div', 'asx-scene__act'); side.insertBefore(act, pin); act.append(pin, dock, say); each(side.querySelectorAll(':scope > .asx-scene__sheet'), function (s) { side.appendChild(s); }); }
      body.appendChild(side);
      media.classList.add('asx-dec__media'); box.classList.add('has-media');
      d.videos = Array.prototype.slice.call(media.querySelectorAll('video'));
      if (media.tagName === 'VIDEO') d.videos.push(media);
    }
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) {
        var e = es[es.length - 1];
        dock.classList.toggle('is-stuck', !e.isIntersecting && e.boundingClientRect.top > 0);
      }, { rootMargin: '0px 0px -96px 0px' }).observe(pin);
    }
    d.b.comment.setAttribute('aria-expanded', 'false'); d.b.comment.setAttribute('aria-controls', say.id);
    d.sayFor = null;

    function openSay(kind) {
      d.sayFor = kind; say.hidden = false; sm.textContent = '';
      sl.textContent = kind === 'reject' ? 'What should be different? (you can leave this empty)' : (d.label || 'Your comment');
      save.textContent = kind === 'reject' ? 'Done' : 'Save comment'; close.hidden = kind === 'reject' || !!d.label;
      d.b.comment.setAttribute('aria-expanded', String(kind === 'comment'));
      d.t.focus({ preventScroll: true });
      say.scrollIntoView({ block: 'nearest' });
    }
    function closeSay() {
      if (d.label) { d.sayFor = 'comment'; sl.textContent = d.label; save.textContent = 'Save comment'; close.hidden = true; d.b.comment.setAttribute('aria-expanded', 'true'); return; }
      say.hidden = true; d.sayFor = null; d.b.comment.setAttribute('aria-expanded', 'false');
    }
    d.closeSay = closeSay;
    // data-asx-comment="<label>" on a card or on <main>: the comment field stays open from the start, with that label.
    // It is for a page that collects fixes per item, for example one comment per film.
    if (d.open && !d.small) { d.label = d.open === 'open' ? 'Your comment' : d.open; say.hidden = false; closeSay(); }
    d.t.addEventListener('input', function () { var a = get(d); a.text = d.t.value; answers[d.id] = a; sm.textContent = ''; keep(); paintCopy(); });
    d.b.approve.addEventListener('click', function () { if (Date.now() < lockUntil) return; if (get(d).v === 'approve') take(d); else answer(d, 'approve'); });
    d.b.comment.addEventListener('click', function () { if (Date.now() < lockUntil) return; if (d.sayFor === 'comment' && !d.label) closeSay(); else openSay('comment'); });
    d.b.reject.addEventListener('click', function () {
      if (Date.now() < lockUntil) return;
      if (get(d).v === 'reject') { take(d); closeSay(); return; }
      set(d, 'reject'); d.sayFor = 'reject'; lockUntil = Date.now() + 450; paint(); openSay('reject'); live.textContent = 'Rejected and saved. You can say what should be different.';
    });
    save.addEventListener('click', function () {
      if (d.sayFor === 'comment' && !d.t.value.trim()) { sm.textContent = 'Write a comment first, or press Approve or Reject.'; d.t.focus(); return; }
      answer(d, d.sayFor);
    });
    close.addEventListener('click', function () { closeSay(); d.b.comment.focus(); });
    d.again.addEventListener('click', function () { d.opened = true; paint(); d.q.focus({ preventScroll: true }); });
  });

  function set(d, v) { var a = get(d); a.v = v; a.text = d.t.value.trim(); a.at = new Date().toISOString(); delete a.carried; answers[d.id] = a; keep(); }
  function take(d) { var a = get(d); delete a.v; delete a.carried; answers[d.id] = a; keep(); d.opened = false; paint(); live.textContent = 'Answer taken back.'; }
  function answer(d, v) {
    set(d, v); d.opened = false; d.closeSay(); lockUntil = Date.now() + 450; paint();
    var next = nextOpen(d);
    live.textContent = WORD[v] + '. ' + count() + ' of ' + decs.length + ' answered.' + (next ? ' Next: ' + next.title : ' All answered. Copy your answers.');
    if (d.box.getBoundingClientRect().top < 0) d.box.scrollIntoView({ block: 'start' });
    if (next) next.q.focus({ preventScroll: true }); else if (finishTitle) finishTitle.focus({ preventScroll: true });
  }
  function nextOpen(from) {
    var i = from ? decs.indexOf(from) : -1;
    return decs.slice(i + 1).concat(decs.slice(0, i + 1)).filter(isOpen)[0] || null;
  }
  function go(d) { d.box.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' }); d.q.focus({ preventScroll: true }); }

  /* one press for the small ones that are still open */
  each(main.querySelectorAll('.asx-small'), function (g) {
    var mine = decs.filter(function (d) { return g.contains(d.box); });
    var b = button(''); g.querySelector('.asx-small__head').appendChild(b);
    b.addEventListener('click', function () {
      if (Date.now() < lockUntil) return;
      mine.filter(isOpen).forEach(function (d) { set(d, 'approve'); d.opened = false; d.closeSay(); });
      lockUntil = Date.now() + 450; paint(); live.textContent = count() + ' of ' + decs.length + ' answered.';
    });
    g.asxPaint = function () { var n = mine.filter(isOpen).length; b.hidden = n < 2; b.textContent = n === mine.length ? 'Approve all ' + n : 'Approve the other ' + n; };
  });

  /* ---------- list at the side (review page) ---------- */
  var rail = null, slotCount = null, items = [], countEl, fill, filter = 'all', filterBox = null, finishTitle = null, copyButtons = [], preview = null, msgs = [];
  function copyButton() {
    var b = button('Copy answers', 'asx-rail__copy');
    b.addEventListener('click', function () { copyText(text(), b); });
    copyButtons.push(b); return b;
  }
  if (isReview && decs.length) {
    // a scene page: a strip of the scenes at the top, each with its still, number, name and state;
    // every other review page: the list at the side
    rail = el('nav', isScenes ? 'asx-strip' : 'asx-rail'); rail.setAttribute('aria-label', isScenes ? 'Scenes' : 'Decisions');
    var top = el('div', isScenes ? 'asx-strip__count' : ''); countEl = el('p', 'asx-rail__count'); var track = el('div', 'asx-rail__track'); fill = el('span', 'asx-rail__fill'); track.appendChild(fill); top.append(countEl, track);
    var ol = el('ol', isScenes ? 'asx-strip__list' : 'asx-rail__list'); ol.id = 'asx-rail-list';
    var smallSeen = false;
    decs.forEach(function (d) {
      if (d.small && !smallSeen) { smallSeen = true; var s = el('li', 'asx-rail__sep', d.box.closest('.asx-small').getAttribute('data-asx-short') || 'Small ones'); ol.appendChild(s); }
      var li = el('li'), a = el('a'); a.href = '#' + d.box.id;
      var m = el('span', 'asx-mark' + (d.small ? ' is-quiet' : ''), d.num), t = el('span', isScenes ? 'asx-strip__name' : '', d.short || d.title), st = el('span', 'asx-rail__state asx-state'); m.setAttribute('aria-hidden', 'true');
      if (d.fresh) t.appendChild(el('span', 'asx-new', d.fresh));
      t.appendChild(st);
      var still = isScenes && d.box.querySelector('video[poster]');
      if (still) { var th = el('img', 'asx-strip__still'); th.src = still.getAttribute('poster'); th.alt = ''; th.width = 36; th.height = 64; a.appendChild(th); }
      a.append(m, t); li.appendChild(a); ol.appendChild(li);
      a.addEventListener('click', function (e) { e.preventDefault(); rail.classList.remove('is-open'); toggle.setAttribute('aria-expanded', 'false'); if (filter !== 'all') setFilter('all'); go(d); });
      items.push({ d: d, li: li, a: a, m: m, st: st });
    });
    var acts = el('div', 'asx-rail__actions'), next = button('Next open', 'asx-rail__next'); next.appendChild(el('span', 'asx-rail__word', isScenes ? '\u00a0scene' : '\u00a0decision'));
    next.addEventListener('click', function () { var d = nextOpen(current()); rail.classList.remove('is-open'); toggle.setAttribute('aria-expanded', 'false'); if (filter === 'answered') setFilter('all'); if (d) go(d); else finishTitle.scrollIntoView({ block: 'center' }); });
    var toggle = button('List', 'asx-rail__toggle'); toggle.setAttribute('aria-expanded', 'false'); toggle.setAttribute('aria-controls', ol.id);
    toggle.addEventListener('click', function () { var on = rail.classList.toggle('is-open'); toggle.setAttribute('aria-expanded', String(on)); });
    acts.append(next, copyButton());
    var rm = el('p', 'asx-rail__msg'); msgs.push(rm);
    rail.append(top);
    if (decs.length > 10 || main.hasAttribute('data-asx-filters')) {
      filterBox = el('div', 'asx-filters'); rail.appendChild(filterBox);
    }
    if (isScenes) {
      rail.append(ol, acts, rm); var head = main.querySelector('.asx-top'); main.insertBefore(rail, head ? head.nextSibling : main.firstChild);
      // the strip stays at the top: a jump to a scene stops under it, whatever height it has on this screen (scenes.css reads it)
      var stripH = function () { main.style.setProperty('--asx-strip-h', Math.ceil(rail.getBoundingClientRect().height) + 'px'); };
      stripH(); window.addEventListener('resize', stripH);
    }
    else { rail.append(toggle, ol, acts, rm); main.insertBefore(rail, main.firstChild); }

    var fin = el('section', 'asx-finish'); finishTitle = el('h2', '', ''); finishTitle.tabIndex = -1; finishTitle.id = 'asx-finish';
    var how = el('p', '', 'Copy your answers and paste them into ' + sendTo + '. This page sends nothing and starts nothing.');
    var det = el('details'), sum = el('summary', '', 'See the text first'); preview = el('pre'); det.append(sum, preview);
    var fb = copyButton(); fin.append(finishTitle, how, fb, det); main.querySelector('.asx-decs').appendChild(fin);
  } else if (decs.length) {
    var slot = main.querySelector('[data-asx-copy-slot]');
    if (slot) { slotCount = el('p', 'asx-sec__count'); slot.append(slotCount, copyButton()); var sp = el('p', 'asx-rail__msg'); slot.appendChild(sp); msgs.push(sp); }
  }
  function setFilter(v) { filter = v; paint(); }
  function current() {
    var cur = null; decs.forEach(function (d) { if (!d.box.hidden && d.box.getBoundingClientRect().top <= window.innerHeight * 0.4) cur = d; });
    return cur;
  }

  /* ---------- paint ---------- */
  function paint() {
    var n = count();
    decs.forEach(function (d) {
      var a = get(d), folded = !!a.v && !d.opened && d.sayFor !== 'reject';
      d.box.classList.toggle('is-folded', folded); d.body.hidden = folded; d.again.hidden = !folded;
      if (folded && d.videos) d.videos.forEach(function (v) { if (!v.paused) v.pause(); });
      if (a.v) d.mark.setAttribute('data-v', a.v); else d.mark.removeAttribute('data-v');
      [d.state, d.said].forEach(function (x) { if (a.v) x.setAttribute('data-v', a.v); else x.removeAttribute('data-v'); });
      d.state.textContent = a.v ? WORD[a.v] : 'Needs your answer';
      d.said.hidden = !folded; d.said.textContent = folded ? WORD[a.v] + carried(a) + (a.text ? ': ' + a.text : '') + (a.extra ? ' \u00B7 ' + d.extra : '') : '';
      if (a.v) d.acts.setAttribute('data-v', a.v); else d.acts.removeAttribute('data-v');
      d.b.approve.setAttribute('aria-pressed', String(a.v === 'approve')); d.b.reject.setAttribute('aria-pressed', String(a.v === 'reject'));
      d.b.comment.classList.toggle('has-text', !!a.text);
      if (a.v === 'comment') d.b.comment.setAttribute('aria-pressed', 'true'); else d.b.comment.removeAttribute('aria-pressed');
      d.box.hidden = isReview && (filter === 'open' ? !!a.v && !d.opened : filter === 'answered' ? !a.v : false);
    });
    items.forEach(function (it) {
      var v = get(it.d).v;
      if (v) it.m.setAttribute('data-v', v); else it.m.removeAttribute('data-v');
      if (v) it.st.setAttribute('data-v', v); else it.st.removeAttribute('data-v'); it.st.textContent = v ? WORD[v] : 'Open'; it.st.classList.toggle('asx-visually-hidden', !v); it.li.hidden = it.d.box.hidden;
    });
    each(main.querySelectorAll('.asx-small'), function (g) { g.asxPaint(); g.hidden = filter !== 'all' && !g.querySelector('.asx-dec:not([hidden])'); });
    if (rail) {
      countEl.textContent = n + ' of ' + decs.length + ' answered'; fill.style.setProperty('--asx-v', (100 * n / decs.length) + '%');
      rail.querySelector('.asx-rail__next').hidden = n === decs.length;
      finishTitle.textContent = n === decs.length ? 'All answered' : n ? n + ' of ' + decs.length + ' answered' : 'When you are done';
      if (filterBox) {
        var was = filterBox.contains(document.activeElement); filterBox.innerHTML = '';
        var seg = segment('Show', [['all', 'All ' + decs.length], ['open', 'Open ' + (decs.length - n)], ['answered', 'Answered ' + n]], filter, setFilter);
        filterBox.appendChild(seg); if (was) seg.querySelector('[aria-pressed="true"]').focus();
      }
    }
    paintCopy(); mark();
  }
  function paintCopy() {
    var n = count(), all = n === decs.length;
    copyButtons.forEach(function (b) { b.disabled = false; b.classList.toggle('is-primary', all); if (!b.asxBusy) b.textContent = n === 0 ? 'Copy answers' : all ? 'Copy all ' + n + ' answers' : 'Copy ' + n + (n === 1 ? ' answer' : ' answers'); });
    var none = !n && !decs.some(function (d) { return get(d).text || get(d).extra; });
    if (rail) rail.querySelector('.asx-rail__copy').hidden = none;
    if (slotCount) { slotCount.textContent = n + ' of ' + decs.length + ' answered'; slotCount.parentNode.querySelector('.asx-rail__copy').hidden = none; }
    if (preview) preview.textContent = text();
    msgs.forEach(function (m) { m.textContent = kept ? '' : 'This browser keeps no answers. Copy them before you close the page.'; });
  }
  function notesText(t) {
    var notes = []; try { notes = JSON.parse(localStorage.getItem('asx-notes:' + document.title) || '[]'); } catch (e) { notes = []; }
    if (notes.length) { t.push('', 'Notes:'); notes.forEach(function (n) { t.push('- [' + n.about + '] ' + n.text); }); }
  }
  /* a scene page: every scene in its order, under its number, so the reel's own tab can work through them one by one */
  function sceneText() {
    var t = [document.title + ': my answers (page ' + main.getAttribute('data-asx-page') + ', version ' + main.getAttribute('data-asx-version') + ')'];
    if (main.getAttribute('data-asx-reel')) t.push('Reel: ' + main.getAttribute('data-asx-reel'));
    t.push(count() + ' of ' + decs.length + ' scenes answered', '');
    decs.forEach(function (d) {
      var a = get(d), when = d.box.getAttribute('data-asx-time'), say = (a.text || '').replace(/\n+/g, '\n   ');
      t.push('Scene ' + d.num + ' \u00B7 ' + d.title + (when ? ' \u00B7 ' + when : '') + (d.fresh ? ' (' + d.fresh + ')' : ''));
      if (a.v) t.push('   ' + (a.v === 'comment' ? 'COMMENT' : WORD[a.v].toUpperCase()) + carried(a) + (say ? (a.v === 'comment' ? ': ' : '. Comment: ') + say : ''));
      else t.push('   NO ANSWER YET' + (say ? ', draft: ' + say : ''));
      if (a.extra) t.push('   EXTRA: ' + d.extra);
    });
    notesText(t);
    return t.join('\n');
  }
  function text() {
    if (isScenes) return sceneText();
    var t = [document.title + ': my answers (page ' + main.getAttribute('data-asx-page') + ', version ' + main.getAttribute('data-asx-version') + ')', count() + ' of ' + decs.length + ' answered', ''];
    decs.forEach(function (d) {
      var a = get(d); if (!a.v) return;
      t.push(d.id + '. ' + d.title);
      t.push('   ' + (a.v === 'comment' ? 'COMMENT' : WORD[a.v].toUpperCase()) + (a.v === 'approve' && d.rec ? ' (' + d.rec + ')' : '') + carried(a) + (a.text ? (a.v === 'comment' ? ': ' : '. Comment: ') + a.text.replace(/\n+/g, '\n   ') : ''));
      if (a.extra) t.push('   EXTRA: ' + d.extra);
    });
    var open = decs.filter(isOpen);
    if (open.length) { t.push('', 'Still open: ' + open.map(function (d) { return d.id; }).join(', ')); }
    open.filter(function (d) { return get(d).text || get(d).extra; }).forEach(function (d) { t.push('   ' + d.id + ' (no answer yet)' + (get(d).text ? ', draft: ' + get(d).text : '') + (get(d).extra ? ', extra: ' + d.extra : '')); });
    notesText(t);
    return t.join('\n');
  }
  function copyText(s, b) {
    function done(ok) { b.asxBusy = true; b.textContent = ok ? 'Copied' : 'Open "See the text first"'; live.textContent = ok ? 'Answers copied.' : 'Copying is blocked. The text is at the end of the decisions.'; setTimeout(function () { b.asxBusy = false; paintCopy(); }, 1800); }
    function old() { var ta = el('textarea', 'asx-visually-hidden'), ok = false; ta.value = s; document.body.appendChild(ta); ta.select(); try { ok = document.execCommand('copy'); } catch (e) { ok = false; } document.body.removeChild(ta); b.focus({ preventScroll: true }); done(ok); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(function () { done(true); }, old); else old();
  }
  var queued = false;
  // In the scene strip the current scene's entry is kept in view: on a phone the strip is one row that scrolls sideways.
  var lastCur = null;
  function mark() {
    queued = false; var c = current(), on = null;
    items.forEach(function (it) { if (it.d === c) { it.a.setAttribute('aria-current', 'true'); on = it.a; } else it.a.removeAttribute('aria-current'); });
    if (!isScenes || !on || c === lastCur) return; lastCur = c;
    var L = on.closest('.asx-strip__list'); if (!L || L.scrollWidth <= L.clientWidth) return;
    var a = on.getBoundingClientRect(), l = L.getBoundingClientRect();
    if (a.left < l.left || a.right > l.right) L.scrollLeft += (a.left - l.left) - (l.width - a.width) / 2;
  }
  function queue() { if (!queued) { queued = true; requestAnimationFrame(mark); } }
  window.addEventListener('scroll', queue, { passive: true }); window.addEventListener('resize', queue);

  /* ---------- a player that plays only its scene: video[data-asx-start][data-asx-end], in seconds of the whole reel ----------
     Play starts at the scene's first frame and stops on its last one; a seek outside the scene is brought back into it.
     One video plays at a time. The still (poster) stays until the first play, so nothing loads before that. */
  var players = Array.prototype.slice.call(main.querySelectorAll('video'));
  players.forEach(function (v) {
    v.addEventListener('play', function () { players.forEach(function (o) { if (o !== v && !o.paused) o.pause(); }); });
    var a = parseFloat(v.getAttribute('data-asx-start')), b = parseFloat(v.getAttribute('data-asx-end'));
    if (!(b > a && a >= 0)) return;
    var last = Math.max(a, b - 0.04), raf = 0; /* stop a little before the cut, so the next scene's first frame never shows */
    function watch() { raf = 0; if (v.currentTime >= last) { v.pause(); v.currentTime = last; return; } if (!v.paused) raf = requestAnimationFrame(watch); }
    v.addEventListener('play', function () { if (v.currentTime < a - 0.05 || v.currentTime >= last - 0.01) v.currentTime = a; if (!raf) raf = requestAnimationFrame(watch); });
    v.addEventListener('seeking', function () { if (v.currentTime < a - 0.05 || v.currentTime > last + 0.05) v.currentTime = Math.min(last, Math.max(a, v.currentTime)); });
  });

  /* ---------- pictures: several sets (desktop, phone) and the large view ---------- */
  each(main.querySelectorAll('.asx-compare'), function (c) {
    var sets = Array.prototype.slice.call(c.querySelectorAll('.asx-compare__set'));
    each(c.querySelectorAll('figure'), function (f) { if (!f.querySelector('.asx-compare__name')) { var n = el('p', 'asx-compare__name', f.classList.contains('is-before') ? 'Before' : 'After'); f.insertBefore(n, f.firstChild); var fc = f.querySelector('figcaption'); if (fc) n.after(fc); } });
    if (sets.length > 1) {
      var show = function (v) { sets.forEach(function (s, i) { s.hidden = String(i) !== v; }); };
      c.insertBefore(segment('Pictures', sets.map(function (s, i) { return [String(i), s.getAttribute('data-asx-set') || 'Set ' + (i + 1)]; }), '0', show), c.firstChild);
      c.firstChild.style.justifySelf = 'start';
      show('0');
      window.addEventListener('beforeprint', function () { sets.forEach(function (s) { s.hidden = false; }); });
      window.addEventListener('afterprint', function () { show('0'); each(c.querySelectorAll('.asx-seg button'), function (b, i) { b.setAttribute('aria-pressed', String(i === 0)); }); });
    }
  });
  var light = null, stage, cap, bar, group = [], at = 0, backTo = null;
  function showPic(i) {
    at = (i + group.length) % group.length; var g = group[at]; stage.innerHTML = '';
    var w = el('div', 'asx-light__pic'); each(g.zoom.childNodes, function (n) { if (!(n.classList && n.classList.contains('asx-zoom__hint'))) w.appendChild(n.cloneNode(true)); });
    stage.appendChild(w); cap.textContent = g.cap; each(bar.querySelectorAll('.asx-seg button'), function (b, k) { b.setAttribute('aria-pressed', String(k === at)); });
  }
  function openPic(list, i, from) {
    if (!light) {
      light = el('dialog', 'asx-light'); bar = el('div', 'asx-light__bar'); stage = el('div', 'asx-light__stage'); cap = el('p', 'asx-light__cap'); light.append(bar, stage, cap); light.setAttribute('aria-label', 'Large picture'); main.appendChild(light);
      light.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight') showPic(at + 1); else if (e.key === 'ArrowLeft') showPic(at - 1); });
      light.addEventListener('click', function (e) { if (e.target === stage) light.close(); });
      light.addEventListener('close', function () { if (backTo) backTo.focus({ preventScroll: true }); });
    }
    group = list; backTo = from; bar.innerHTML = '';
    bar.appendChild(list.length > 1 ? segment('Picture', list.map(function (g, k) { return [String(k), g.name]; }), String(i), function (v) { showPic(Number(v)); }) : el('span'));
    var x = button('Close'); x.addEventListener('click', function () { light.close(); }); bar.appendChild(x);
    showPic(i); light.showModal();
  }
  function zoomable(figs) {
    var list = figs.map(function (f) {
      var pic = f.querySelector('.asx-pic') || f.querySelector('img'), img = f.querySelector('img'), fc = f.querySelector('figcaption'), nm = f.querySelector('.asx-compare__name');
      if (!img) return null;
      var z = el('button', 'asx-zoom'); z.type = 'button'; if (img.getAttribute('height') > img.getAttribute('width') * 1.2) z.classList.add('is-tall');
      pic.parentNode.insertBefore(z, pic);
      if (pic === img) z.appendChild(img); else { while (pic.firstChild) z.appendChild(pic.firstChild); pic.parentNode.removeChild(pic); }
      z.appendChild(el('span', 'asx-zoom__hint', 'Make it large'));
      z.setAttribute('aria-label', 'Make it large: ' + img.alt);
      return { zoom: z, name: nm ? nm.textContent : 'Picture', cap: fc ? fc.textContent.trim() : img.alt };
    }).filter(Boolean);
    list.forEach(function (g, i) { g.zoom.addEventListener('click', function () { openPic(list, i, g.zoom); }); });
  }
  each(main.querySelectorAll('.asx-compare__set'), function (s) { zoomable(Array.prototype.slice.call(s.querySelectorAll('figure'))); });
  each(main.querySelectorAll('figure[data-asx-zoom]'), function (f) { zoomable([f]); });

  /* ---------- closed parts: a link opens its part, printing opens all ---------- */
  function reveal(hash) {
    var t = hash && hash.length > 1 && document.getElementById(decodeURIComponent(hash.slice(1))); if (!t) return;
    for (var p = t; p && p !== main; p = p.parentNode) if (p.tagName === 'DETAILS') p.open = true;
    t.scrollIntoView({ block: 'start' });
  }
  main.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[href^="#"]'); if (a && !a.closest('.asx-rail')) setTimeout(function () { reveal(a.getAttribute('href')); }, 0); });
  window.addEventListener('hashchange', function () { reveal(location.hash); });
  var closed = [], modeWas = null;
  window.addEventListener('beforeprint', function () { modeWas = document.documentElement.getAttribute('data-theme'); document.documentElement.setAttribute('data-theme', 'light'); closed = Array.prototype.filter.call(main.querySelectorAll('details:not([open])'), function (d) { d.open = true; return true; }); decs.forEach(function (d) { d.body.hidden = false; }); });
  window.addEventListener('afterprint', function () { if (modeWas) document.documentElement.setAttribute('data-theme', modeWas); else document.documentElement.removeAttribute('data-theme'); closed.forEach(function (d) { d.open = false; }); closed = []; paint(); });
  each(main.querySelectorAll('[data-asx-open-all]'), function (b) {
    b.addEventListener('click', function () { var on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Close all parts' : 'Open all parts'; each(main.querySelectorAll('details.asx-part'), function (d) { d.open = on; }); });
  });
  var ns = document.getElementById('asx-n-save'); if (ns) ns.addEventListener('click', function () { setTimeout(paintCopy, 0); });
  paint();
  if (location.hash) reveal(location.hash);
})();
