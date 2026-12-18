/* reviewer.js: the review page of the reviewer-slides skill. No network, no library.
   Reads the slide list from <script id="rs-data" type="application/json">, draws one review card per slide,
   saves every answer in this browser (localStorage, per deck, keyed by slide id, so an answer stays with its
   slide when slides are added or moved), marks new slides and slides that changed since the person last saw
   them, shows one discussion per slide beside it (the person's comments and the agent's answers, from
   conversation.json; the latest round shows, earlier rounds fold away, the new comment box sits at its end),
   puts a "Needs change" the agent has since answered with a fix back to "To review", shows the choices the
   person makes first at the top (their option slides live there, not in the list), and gives the review back as
   text for the chat or as a JSON file, picks first. A changed slide shows the new version; the version before folds.
   "Live" drives the real deck in a frame with the deck engine's message {deck: 'go', i, step}. */
(function () {
  var dataEl = document.getElementById('rs-data');
  if (!dataEl) return;
  var D = JSON.parse(dataEl.textContent);
  var KEY = 'reviewer-slides:v2:' + D.deck.id;
  var KEY_V1 = 'reviewer-slides:v1:' + D.deck.id; // answers keyed by slide number (the oldest page format)
  var THREADS = D.threads || {};
  var KNOWN = D.known || {};
  var FPMAP = D.fpmap || {}; // fingerprints of the older kind (page number included) -> what the slide shows
  var STATUS = [
    { id: 'todo', word: 'To review', badge: 'is-todo' },
    { id: 'ok', word: 'OK', badge: 'is-done' },
    { id: 'change', word: 'Needs change', badge: 'is-you' },
    { id: 'drop', word: 'Drop', badge: 'is-wait' }
  ];
  var MARK = {
    'new': { word: 'New slide', short: 'New', cls: 'rs-mark is-new' },
    changed: { word: 'Changed since you last saw it', short: 'Changed', cls: 'rs-mark is-changed' },
    fixed: { word: 'Fixed: check it', short: 'Fixed', cls: 'rs-mark is-fixed' }
  };
  var byId = {};
  STATUS.forEach(function (s) { byId[s.id] = s; });
  var SL = {};
  D.slides.forEach(function (sl) { SL[sl.id] = sl; });
  var total = D.slides.length;
  // Choices the person makes first: the open ones show at the top; their option slides live
  // only there, so the slide list, the rail and the counts leave them out.
  var CHOICES = D.choices || [];
  var INCHOICE = {};
  CHOICES.forEach(function (c) { c.options.forEach(function (o) { if (o.slide && SL[o.slide]) INCHOICE[o.slide] = c.id; }); });
  var LISTED = D.slides.filter(function (sl) { return !INCHOICE[sl.id]; });
  var listedTotal = LISTED.length;
  var filter = 'all'; // all, todo, ok, change, drop, notes, new, changed or answer

  // ---------- small helpers ----------
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function stepName(k) { return k === 0 ? 'Start' : 'Click ' + k; }
  function hhmm(d) { return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function norm(t) {
    return String(t || '').replace(/\s*\n\s*/g, ' / ').replace(/\s+/g, ' ').trim().replace(/(\s*\/)+$/, '').trim().toLowerCase();
  }
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtAt(at) {
    var m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}:\d{2})$/.exec(at || '');
    return m ? Number(m[3]) + ' ' + MON[Number(m[2]) - 1] + ' ' + m[4] : (at || '');
  }

  // ---------- storage ----------
  var canStore = true;
  function blank() { return { status: 'todo', checks: {}, comment: '', add: '', seen: null, at: null, closed: null, read: null, fixed: null }; }
  function touched(r) {
    return !!(r && ((r.status && r.status !== 'todo') || r.comment || r.add ||
      Object.keys(r.checks || {}).some(function (k) { return r.checks[k]; })));
  }
  function fromOld(r) {
    var x = blank();
    x.status = byId[r.status] ? r.status : 'todo';
    x.checks = {};
    if (Array.isArray(r.checks_ticked)) r.checks_ticked.forEach(function (c) { x.checks[c] = true; });
    else Object.keys(r.checks || {}).forEach(function (c) { if (r.checks[c]) x.checks[c] = true; });
    x.comment = r.comment || ''; x.add = r.add || '';
    x.seen = r.seen || r.seen_fp || r.fp || r.fp_reviewed || null;
    x.at = r.at || null;
    x.fixed = null; // fixes show no mark (see below)
    return x;
  }
  function mergeInto(a, b) {
    if (a.status === 'todo') a.status = b.status;
    Object.keys(b.checks || {}).forEach(function (k) { if (b.checks[k]) a.checks[k] = true; });
    ['comment', 'add'].forEach(function (f) {
      if (b[f] && norm(a[f]).indexOf(norm(b[f])) < 0) a[f] = a[f] ? a[f] + '\n' + b[f] : b[f];
    });
    if (!a.seen) a.seen = b.seen;
    if (b.at && (!a.at || b.at > a.at)) a.at = b.at;
  }
  // Which slide an old answer belongs to: its fingerprint first, then its title, then its number in the reviewed deck.
  function targetOf(n, fp, title) {
    if (fp && KNOWN[fp] && SL[KNOWN[fp]]) return KNOWN[fp];
    if (fp && FPMAP[fp] && KNOWN[FPMAP[fp]] && SL[KNOWN[FPMAP[fp]]]) return KNOWN[FPMAP[fp]];
    if (title) for (var i = 0; i < D.slides.length; i++) if (D.slides[i].title === title) return D.slides[i].id;
    var v = D.v1 && D.v1[String(n)];
    return v && SL[v] ? v : null;
  }
  function place(next, n, fp, title, x) {
    var to = targetOf(n, fp, title);
    if (!to) { x.was = n; x.title = title || (D.v1titles || {})[String(n)] || ''; next.orphans.push(x); return; }
    if (next.slides[to]) mergeInto(next.slides[to], x); else next.slides[to] = x;
  }
  var migrated = 0;
  function load() {
    var v = null, old = null;
    try { v = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { canStore = false; }
    if (v && v.slides) return v;
    try { old = JSON.parse(localStorage.getItem(KEY_V1) || 'null'); } catch (e) { old = null; }
    var next = { slides: {}, overall: '', orphans: [] };
    if (old && old.slides) {
      next.overall = old.overall || '';
      next.v1raw = old; // the untouched old answers, kept until "Clear the review"
      next.migrated = new Date().toISOString();
      Object.keys(old.slides).forEach(function (k) {
        var r = old.slides[k];
        if (!touched(r)) return;
        migrated += 1;
        place(next, Number(k), r.fp, null, fromOld(r));
      });
    }
    return next;
  }
  var S = load();
  if (!S.orphans) S.orphans = [];
  if (!S.choices) S.choices = {};
  var choicesDropped = 0;
  Object.keys(S.choices).forEach(function (k) { // a pick for a choice that is decided or gone is not needed any more
    if (!CHOICES.some(function (c) { return c.id === k; })) { delete S.choices[k]; choicesDropped += 1; }
  });
  // A comment that is already in the conversation is not a new comment any more.
  var said = {};
  Object.keys(THREADS).forEach(function (id) {
    THREADS[id].entries.forEach(function (e) { if (e.who === 'you') said[norm(e.text)] = true; });
  });
  var cleared = 0;
  function dropSaid(r) {
    ['comment', 'add'].forEach(function (f) { if (r[f] && said[norm(r[f])]) { r[f] = ''; cleared += 1; } });
  }
  Object.keys(S.slides).forEach(function (id) { dropSaid(S.slides[id]); });
  S.orphans.forEach(dropSaid);
  S.orphans = S.orphans.filter(touched);
  if (S.overall && said[norm(S.overall)]) { S.overall = ''; cleared += 1; }
  // No old marks stay: a slide the person marked "Needs change" goes back to "To review" once the agent has answered.
  // A clean start (a page built with --fresh) clears every status, tick and mark saved before it, once;
  // comments not sent yet stay.
  var freshNow = false;
  if (D.fresh && S.fresh !== D.fresh) {
    Object.keys(S.slides).forEach(function (id) {
      var r = S.slides[id];
      r.status = 'todo'; r.checks = {}; r.seen = null; r.fixed = null; r.at = null;
      if (!touched(r)) delete S.slides[id];
    });
    S.orphans = S.orphans.filter(touched);
    S.fresh = D.fresh;
    freshNow = true;
  }
  // A slide you marked "Needs change" that the AI answered after that (a fix, not a question back) is done:
  // it goes back to "To review" with no extra mark; its "New answer" shows where the answer is.
  var fixedNow = 0, marksDropped = 0; // marksDropped: old "Fixed" marks removed (saved, not announced)
  Object.keys(S.slides).forEach(function (id) {
    var r = S.slides[id];
    if (r && r.fixed) { r.fixed = null; marksDropped += 1; }
    if (!SL[id] || !r || r.status !== 'change') return;
    var a = lastFix(id);
    if (!a || (r.at && !(atDate(a.at) > new Date(r.at)))) return;
    r.status = 'todo';
    fixedNow += 1;
  });

  var savedEl = document.getElementById('rs-saved');
  var saveTimer = null;
  function saveNow() {
    S.at = new Date().toISOString();
    try { localStorage.setItem(KEY, JSON.stringify(S)); canStore = true; } catch (e) { canStore = false; }
    savedEl.textContent = canStore
      ? 'Saved in this browser at ' + hhmm(new Date()) + '.'
      : 'This browser blocks saving. Use "Copy review for chat" before you close the page.';
    refreshText();
  }
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 250); }
  function rec(id) {
    var r = S.slides[id];
    if (!r) r = S.slides[id] = blank();
    return r;
  }

  // ---------- marks and conversations ----------
  function threadOf(id) { return THREADS[id] || { state: 'open', entries: [] }; }
  function lastAi(id) {
    var e = threadOf(id).entries;
    for (var i = e.length - 1; i >= 0; i--) if (e[i].who === 'ai') return e[i];
    return null;
  }
  // the AI's last answer when it is a fix (an answer marked kind "question" asks you instead)
  function lastFix(id) {
    var a = lastAi(id);
    return a && a.kind !== 'question' ? a : null;
  }
  function atDate(at) { return new Date(String(at).replace(' ', 'T')); }
  // the time of the AI's last answer, when it came after the person set the status (else null)
  function answeredAt(id, r) {
    var a = lastAi(id);
    if (!a) return null;
    var t = atDate(a.at);
    if (r && r.at && !(t > new Date(r.at))) return null;
    return a.at;
  }
  function unread(id) {
    var a = lastAi(id), r = S.slides[id];
    return !!(a && !(r && r.read && r.read >= a.at));
  }
  function isClosed(id) {
    var r = S.slides[id];
    if (r && r.closed != null) return r.closed;
    return threadOf(id).state === 'closed';
  }
  function markOf(sl) {
    var r = S.slides[sl.id];
    var seen = r && r.seen;
    if (seen && FPMAP[seen]) seen = FPMAP[seen];
    if (!seen) {
      if (!sl.base) return D.base ? 'new' : '';
      seen = sl.base.fp;
    }
    return seen !== sl.fp ? 'changed' : '';
  }

  // The discussion of one slide, or of the whole talk. The latest round (your last comment and the answers
  // after it) shows; earlier rounds fold away. The new comment box sits at its end, so what you write shows
  // in the discussion, as "not sent yet", right where you write it.
  var threadUi = {};
  function msgItem(e) {
    var li = el('li', 'rs-msg ' + (e.who === 'ai' ? 'is-ai' : 'is-you'));
    var hd = el('p', 'rs-msg__head');
    hd.appendChild(el('b', null, e.who === 'ai' ? 'AI' : 'You'));
    hd.appendChild(document.createTextNode(', ' + fmtAt(e.at) + (e.via ? ', ' + e.via : '') +
      (e.kind === 'question' ? ', a question for you' : '')));
    li.appendChild(hd);
    String(e.text).split(/\n+/).forEach(function (p) { if (p.trim()) li.appendChild(el('p', 'rs-msg__p', p.trim())); });
    return li;
  }
  function latestFrom(entries) {
    for (var i = entries.length - 1; i >= 0; i--) if (entries[i].who === 'you') return i;
    return Math.max(0, entries.length - 1);
  }
  function buildThread(id, draftLabel) {
    var th = threadOf(id);
    var box = el('section', 'rs-talk');
    var head = el('div', 'rs-talk__head');
    var sumText = el('h3', 'rs-talk__title');
    var stateB = el('span', 'asx-badge');
    var newB = el('span', 'rs-mark is-answer', 'New answer');
    head.appendChild(sumText); head.appendChild(stateB); head.appendChild(newB);
    box.appendChild(head);
    var cut = latestFrom(th.entries);
    if (cut > 0) {
      var older = el('details', 'asx-fold rs-earlier');
      older.appendChild(el('summary', null, 'Earlier in this discussion (' + cut + (cut === 1 ? ' comment)' : ' comments)')));
      var ol = el('ol', 'rs-msgs');
      th.entries.slice(0, cut).forEach(function (e) { ol.appendChild(msgItem(e)); });
      older.appendChild(ol);
      box.appendChild(older);
    }
    var empty = el('p', 'rs-talk__empty', 'No comments yet. What you write below shows here first, as not sent yet.');
    box.appendChild(empty);
    var msgs = el('ol', 'rs-msgs');
    th.entries.slice(cut).forEach(function (e) { msgs.appendChild(msgItem(e)); });
    var draft = el('li', 'rs-msg is-draft');
    msgs.appendChild(draft);
    box.appendChild(msgs);
    var slot = el('div', 'rs-talk__write');
    box.appendChild(slot);
    var actions = el('div', 'rs-thread__actions');
    var tog = el('button', 'asx-button rs-small'); tog.type = 'button';
    actions.appendChild(tog);
    box.appendChild(actions);
    tog.addEventListener('click', function () {
      var want = !isClosed(id);
      var r = rec(id);
      r.closed = (want === (threadOf(id).state === 'closed')) ? null : want;
      var a = lastAi(id);
      if (a) r.read = a.at;
      save(); paintThread(id);
      if (SL[id]) paint(id);
      counts();
    });
    threadUi[id] = { box: box, sumText: sumText, stateB: stateB, newB: newB, draft: draft, tog: tog,
      draftLabel: draftLabel, slot: slot, empty: empty };
    paintThread(id);
    return box;
  }
  function paintThread(id) {
    var T = threadUi[id];
    if (!T) return;
    var n = threadOf(id).entries.length;
    var r = S.slides[id] || {};
    var closed = isClosed(id);
    T.sumText.textContent = n ? 'Discussion, ' + n + (n === 1 ? ' comment' : ' comments') : 'Discussion';
    T.stateB.className = 'asx-badge ' + (closed ? 'is-done' : 'is-todo');
    T.stateB.textContent = closed ? 'Closed' : 'Open';
    T.stateB.hidden = n === 0;
    T.box.classList.toggle('is-closed', closed && n > 0);
    T.newB.hidden = !unread(id);
    var dc = id === '_deck' ? (S.overall || '') : (r.comment || '');
    var da = id === '_deck' ? '' : (r.add || '');
    T.draft.textContent = '';
    T.draft.hidden = !(dc || da);
    if (dc || da) {
      var hd = el('p', 'rs-msg__head');
      hd.appendChild(el('b', null, 'You'));
      hd.appendChild(document.createTextNode(', not sent yet (' + T.draftLabel + ')'));
      T.draft.appendChild(hd);
      if (dc) dc.split(/\n+/).forEach(function (p) { if (p.trim()) T.draft.appendChild(el('p', 'rs-msg__p', p.trim())); });
      if (da) T.draft.appendChild(el('p', 'rs-msg__p', 'Add: ' + da.replace(/\s*\n\s*/g, ' / ')));
    }
    T.empty.hidden = !!(n || dc || da);
    T.tog.textContent = closed ? 'Reopen the discussion' : 'Close the discussion';
    T.tog.hidden = n === 0;
  }

  // ---------- one card per slide ----------
  var list = document.getElementById('rs-list');
  var rail = document.getElementById('rs-rail');
  var cards = {};
  var railItems = {};

  LISTED.forEach(function (sl) {
    var n = sl.n, id = sl.id;
    var r = S.slides[id];
    var card = el('article', 'asx-card rs-slide');
    card.id = 's' + n;
    card.setAttribute('aria-labelledby', 's' + n + '-t');

    var head = el('div', 'rs-head');
    head.appendChild(el('span', 'asx-tag', n + ' / ' + total));
    var h = el('h2', 'rs-title', sl.title); h.id = 's' + n + '-t';
    head.appendChild(h);
    var badge = el('span', 'asx-badge');
    head.appendChild(badge);
    var markB = el('span', 'rs-mark');
    head.appendChild(markB);
    var meta = [];
    if (sl.min) meta.push(sl.min + ' min planned');
    meta.push(sl.steps === 0 ? 'no clicks' : sl.steps === 1 ? '1 click' : sl.steps + ' clicks');
    if (sl.base && sl.base.n !== n) meta.push('was slide ' + sl.base.n);
    head.appendChild(el('span', 'rs-meta', meta.join(' · ')));
    var seenBtn = el('button', 'asx-button rs-small', 'I have seen it');
    seenBtn.type = 'button';
    head.appendChild(seenBtn);
    card.appendChild(head);

    var body = el('div', 'rs-body');
    // left: the slide and its click states
    var view = el('div', 'rs-view');
    var stage = el('figure', 'rs-stage');
    var img = el('img');
    img.src = sl.shots[0]; img.alt = 'Slide ' + n + ', ' + stepName(0); img.loading = 'lazy'; img.width = 1600; img.height = 900;
    stage.appendChild(img);
    var cap = el('figcaption', 'rs-cap', stepName(0) + (sl.steps ? ' of ' + (sl.steps + 1) + ' states' : ''));
    stage.appendChild(cap);
    view.appendChild(stage);

    var strip = el('div', 'rs-strip');
    strip.setAttribute('role', 'group');
    strip.setAttribute('aria-label', 'Click states of slide ' + n);
    var thumbs = [];
    function show(k) {
      img.src = sl.shots[k]; img.alt = 'Slide ' + n + ', ' + stepName(k);
      cap.textContent = stepName(k) + ' of ' + (sl.steps + 1) + ' states';
      thumbs.forEach(function (t, j) { t.setAttribute('aria-pressed', String(j === k)); });
      card.dataset.k = k;
    }
    if (sl.steps > 0) {
      sl.shots.forEach(function (src, k) {
        var b = el('button', 'rs-thumb'); b.type = 'button';
        b.setAttribute('aria-pressed', String(k === 0));
        var ti = el('img'); ti.src = src; ti.alt = ''; ti.loading = 'lazy'; ti.width = 160; ti.height = 90;
        b.appendChild(ti);
        b.appendChild(el('span', null, stepName(k)));
        b.addEventListener('click', function () { stopPlay(); show(k); });
        thumbs.push(b);
        strip.appendChild(b);
      });
      show(sl.steps); // open on the last click: the whole new version at once; the thumbnails step back
    }
    var tools = el('div', 'rs-tools');
    var play = null, playTimer = null;
    function stopPlay() { if (playTimer) { clearInterval(playTimer); playTimer = null; if (play) { play.setAttribute('aria-pressed', 'false'); play.textContent = 'Play the clicks'; } } }
    if (sl.steps > 0) {
      play = el('button', 'asx-button', 'Play the clicks'); play.type = 'button'; play.setAttribute('aria-pressed', 'false');
      play.addEventListener('click', function () {
        if (playTimer) { stopPlay(); return; }
        var k = 0; show(0);
        play.setAttribute('aria-pressed', 'true'); play.textContent = 'Stop';
        playTimer = setInterval(function () { k += 1; if (k > sl.steps) { stopPlay(); return; } show(k); }, 1400);
      });
      tools.appendChild(play);
    }
    if (D.deck.live) {
      var live = el('button', 'asx-button', 'Live in the deck'); live.type = 'button';
      live.addEventListener('click', function () { openLive(n, Number(card.dataset.k) || 0); });
      tools.appendChild(live);
    }
    if (tools.childNodes.length) strip.appendChild(tools);
    view.appendChild(strip);

    // the version before stays folded: the pictures above are the new version
    if (sl.before) {
      var bf = el('details', 'asx-fold rs-before');
      bf.appendChild(el('summary', null, 'Version before, as you reviewed it' +
        (sl.before.label ? ' (page of ' + sl.before.label + ')' : '') + (sl.before.n !== n ? ', then slide ' + sl.before.n : '')));
      var bi = el('img'); bi.src = sl.before.shot; bi.alt = 'Slide ' + n + ', the version before, its last click';
      bi.loading = 'lazy'; bi.width = 1600; bi.height = 900;
      bf.appendChild(bi);
      bf.appendChild(el('p', 'rs-cap', 'Its last click. The pictures above are the new version.'));
      view.appendChild(bf);
    }

    if (sl.notes && sl.notes.length) {
      var fold = el('details', 'asx-fold rs-notes');
      fold.appendChild(el('summary', null, 'Speaker notes'));
      sl.notes.forEach(function (p) { fold.appendChild(el('p', null, p)); });
      view.appendChild(fold);
    }
    body.appendChild(view);

    // right: the status, then the discussion with the new comment box at its end, then the checks (folded)
    var form = el('div', 'rs-form');
    var fs = el('fieldset', 'rs-status');
    fs.appendChild(el('legend', 'asx-label', 'Status'));
    var seg = el('div', 'rs-seg');
    STATUS.forEach(function (st) {
      var lab = el('label', 'rs-opt');
      var inp = el('input'); inp.type = 'radio'; inp.name = 'st' + n; inp.value = st.id;
      inp.checked = (r ? r.status : 'todo') === st.id;
      inp.addEventListener('change', function () { var x = rec(id); x.status = st.id; x.fixed = null; stamp(id); });
      lab.appendChild(inp); lab.appendChild(el('span', null, st.word));
      seg.appendChild(lab);
    });
    fs.appendChild(seg);
    form.appendChild(fs);

    var thread = buildThread(id, 'it joins the discussion when the AI answers');
    form.appendChild(thread);
    [['comment', 'New comment', 'What should change on this slide? It shows in the discussion above, as not sent yet.'],
     ['add', 'What to add', 'Text, a picture, a click, a fact to show']].forEach(function (f) {
      var wrap = el('div', 'asx-field');
      var fid = 's' + n + '-' + f[0];
      var lab = el('label', 'asx-label', f[1]); lab.htmlFor = fid;
      var ta = el('textarea', 'asx-input rs-text'); ta.id = fid; ta.rows = 3; ta.placeholder = f[2];
      ta.value = (r && r[f[0]]) || '';
      ta.addEventListener('input', function () {
        var x = rec(id); x[f[0]] = ta.value; stamp(id); paintThread(id);
      });
      wrap.appendChild(lab); wrap.appendChild(ta);
      threadUi[id].slot.appendChild(wrap);
    });

    var cf = el('details', 'asx-fold rs-checks');
    var cs = el('summary');
    cf.appendChild(cs);
    function paintChecks() {
      var x = S.slides[id];
      var k = D.checks.filter(function (c) { return x && x.checks && x.checks[c]; }).length;
      cs.textContent = 'Checks, ' + k + ' of ' + D.checks.length + ' ticked';
    }
    D.checks.forEach(function (c) {
      var lab = el('label', 'rs-check');
      var inp = el('input'); inp.type = 'checkbox';
      inp.checked = !!(r && r.checks && r.checks[c]);
      inp.addEventListener('change', function () { var x = rec(id); x.checks[c] = inp.checked; stamp(id); paintChecks(); });
      lab.appendChild(inp); lab.appendChild(el('span', null, c));
      cf.appendChild(lab);
    });
    paintChecks();
    form.appendChild(cf);
    body.appendChild(form);
    card.appendChild(body);
    list.appendChild(card);

    seenBtn.addEventListener('click', function () {
      var x = rec(id); x.seen = sl.fp; x.fixed = null;
      var a = lastAi(id);
      if (a) x.read = a.at;
      save(); paint(id); paintThread(id); counts();
    });
    cards[id] = { card: card, badge: badge, markB: markB, seenBtn: seenBtn };

    // rail item
    var a = el('a', 'rs-rail__item'); a.href = '#s' + n;
    a.appendChild(el('span', 'rs-rail__n', String(n)));
    a.appendChild(el('span', 'rs-rail__t', sl.title));
    var end = el('span', 'rs-rail__end');
    var rm = el('span', 'rs-mark');
    var ra = el('span', 'rs-mark is-answer', 'New answer');
    ra.title = 'New answer from the AI';
    var w = el('span', 'rs-rail__s');
    end.appendChild(rm); end.appendChild(ra); end.appendChild(w);
    a.appendChild(end);
    rail.appendChild(a);
    railItems[id] = { a: a, w: w, m: rm, ans: ra, end: end };
    paint(id);
  });

  function stamp(id) {
    var x = rec(id);
    x.at = new Date().toISOString();
    save(); paint(id); counts();
  }

  function paint(id) {
    var sl = SL[id];
    var r = S.slides[id];
    var st = byId[(r && r.status) || 'todo'] || byId.todo;
    var c = cards[id];
    c.badge.className = 'asx-badge ' + st.badge;
    c.badge.textContent = st.word;
    c.card.dataset.status = st.id;
    c.card.classList.toggle('is-you', st.id === 'change');
    var mk = markOf(sl);
    c.markB.hidden = !mk;
    if (mk) { c.markB.className = MARK[mk].cls; c.markB.textContent = MARK[mk].word; }
    c.card.classList.toggle('rs-is-new', mk === 'new');
    c.card.classList.toggle('rs-is-changed', mk === 'changed');
    c.card.classList.toggle('rs-is-fixed', mk === 'fixed');
    var un = unread(id);
    c.seenBtn.hidden = !(mk || un);
    var ri = railItems[id];
    ri.a.dataset.status = st.id;
    ri.w.textContent = st.id === 'todo' ? '' : st.word;
    ri.m.hidden = !mk;
    if (mk) { ri.m.className = MARK[mk].cls; ri.m.textContent = MARK[mk].short; }
    ri.ans.hidden = !un;
    ri.end.hidden = !(mk || un || st.id !== 'todo');
    ri.a.classList.toggle('has-note', !!(r && (r.comment || r.add)));
    applyFilter();
  }

  // ---------- counts and filters ----------
  var filterBtns = Array.prototype.slice.call(document.querySelectorAll('[data-rs-filter]'));
  function matches(sl) {
    var r = S.slides[sl.id];
    var st = (r && r.status) || 'todo';
    if (filter === 'all') return true;
    if (filter === 'notes') return !!(r && (r.comment || r.add));
    if (filter === 'new') return markOf(sl) === 'new';
    if (filter === 'changed') return markOf(sl) === 'changed';
    if (filter === 'fixed') return markOf(sl) === 'fixed';
    if (filter === 'answer') return unread(sl.id);
    return st === filter;
  }
  function applyFilter() {
    D.slides.forEach(function (sl) {
      if (!cards[sl.id]) return; // still being built
      var show = matches(sl);
      cards[sl.id].card.hidden = !show;
      railItems[sl.id].a.hidden = !show;
    });
  }
  function counts() {
    var c = { all: listedTotal, todo: 0, ok: 0, change: 0, drop: 0, notes: 0, 'new': 0, changed: 0, fixed: 0, answer: 0 };
    LISTED.forEach(function (sl) {
      var r = S.slides[sl.id];
      c[(r && r.status) || 'todo'] += 1;
      if (r && (r.comment || r.add)) c.notes += 1;
      var mk = markOf(sl);
      if (mk) c[mk] += 1;
      if (unread(sl.id)) c.answer += 1;
    });
    filterBtns.forEach(function (b) {
      var num = b.querySelector('.asx-count__num');
      if (num) num.textContent = String(c[b.getAttribute('data-rs-filter')]);
    });
    var prog = document.getElementById('rs-progress');
    if (prog) prog.textContent = (listedTotal - c.todo) + ' of ' + listedTotal + ' slides reviewed' +
      (CHOICES.length ? ' · ' + pickedCount() + ' of ' + CHOICES.length + (CHOICES.length === 1 ? ' choice' : ' choices') + ' made' : '');
  }
  filterBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      filter = b.getAttribute('data-rs-filter');
      filterBtns.forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      applyFilter();
    });
  });

  // ---------- choices: decide first ----------
  var choiceHost = document.getElementById('rs-choices-list');
  var choiceUi = {};
  function pickedCount() {
    return CHOICES.filter(function (c) { var p = S.choices[c.id]; return p && (p.key || p.text); }).length;
  }
  function paintChoice(c) {
    var u = choiceUi[c.id];
    if (!u) return;
    var p = S.choices[c.id] || {};
    var o = c.options.filter(function (x) { return x.key === p.key; })[0];
    u.state.className = 'asx-badge ' + (o || p.text ? 'is-done' : 'is-you');
    u.state.textContent = o ? 'Your pick: ' + o.key + ', ' + o.label : p.text ? 'Answered in your words' : 'To decide';
    u.cards.forEach(function (x) { x.card.classList.toggle('is-picked', !!o && x.key === o.key); });
  }
  function pickChoice(c, key, text) {
    var p = S.choices[c.id] || (S.choices[c.id] = { key: null, text: '', at: null });
    if (key !== undefined) p.key = key;
    if (text !== undefined) p.text = text;
    p.at = new Date().toISOString();
    if (!p.key && !p.text) delete S.choices[c.id];
    save(); paintChoice(c); counts();
  }
  if (choiceHost && CHOICES.length) {
    document.getElementById('rs-choices').hidden = false;
    CHOICES.forEach(function (c) {
      var box = el('section', 'rs-choice');
      box.id = 'choice-' + c.id;
      box.setAttribute('aria-labelledby', 'choice-' + c.id + '-t');
      var head = el('div', 'rs-choice__head');
      var t = el('h3', 'rs-choice__t', c.title); t.id = 'choice-' + c.id + '-t';
      head.appendChild(t);
      var state = el('span', 'asx-badge');
      head.appendChild(state);
      box.appendChild(head);
      box.appendChild(el('p', 'rs-choice__q', c.question));
      var opts = el('div', 'rs-choice__opts');
      opts.setAttribute('role', 'radiogroup');
      opts.setAttribute('aria-labelledby', 'choice-' + c.id + '-t');
      var p = S.choices[c.id] || {};
      var cardsOf = [];
      c.options.forEach(function (o) {
        var sl = o.slide ? SL[o.slide] : null;
        var card = el('div', 'rs-pick');
        var lab = el('label', 'rs-pick__main');
        var src = sl ? sl.shots[sl.shots.length - 1] : o.image;
        if (src) {
          var im = el('img'); im.src = src; im.loading = 'lazy'; im.width = 1600; im.height = 900;
          im.alt = sl ? 'Slide ' + sl.n + ', ' + sl.title + ', its last click' : 'Option ' + o.key + ', ' + o.label;
          lab.appendChild(im);
        }
        var row = el('span', 'rs-pick__row');
        var inp = el('input'); inp.type = 'radio'; inp.name = 'choice-' + c.id; inp.value = o.key;
        inp.checked = p.key === o.key;
        inp.addEventListener('change', function () { if (inp.checked) pickChoice(c, o.key); });
        row.appendChild(inp);
        row.appendChild(el('span', 'rs-pick__label', o.key + ' · ' + o.label));
        if (c.recommended === o.key) row.appendChild(el('span', 'rs-mark is-rec', 'My pick'));
        lab.appendChild(row);
        if (o.note) lab.appendChild(el('span', 'rs-pick__note', o.note));
        if (sl) lab.appendChild(el('span', 'rs-pick__meta', 'Slide ' + sl.n + ' · ' + (sl.steps === 1 ? '1 click' : sl.steps + ' clicks')));
        card.appendChild(lab);
        if (sl && D.deck.live) {
          var lv = el('button', 'asx-button rs-small', 'Live in the deck'); lv.type = 'button';
          lv.setAttribute('aria-label', 'Live in the deck: slide ' + sl.n + ', option ' + o.key);
          lv.addEventListener('click', function () { openLive(sl.n, 0); });
          card.appendChild(lv);
        }
        opts.appendChild(card);
        cardsOf.push({ key: o.key, card: card });
      });
      box.appendChild(opts);
      var foot = el('div', 'rs-choice__foot');
      if (c.free || !c.options.length) {
        var fid = 'choice-' + c.id + '-text';
        var fl = el('label', 'asx-label', c.options.length ? 'Or say it in your words' : 'Your answer'); fl.htmlFor = fid;
        var ta = el('textarea', 'asx-input rs-text'); ta.id = fid; ta.rows = 2; ta.value = p.text || '';
        ta.addEventListener('input', function () { pickChoice(c, undefined, ta.value); });
        var wrap = el('div', 'asx-field'); wrap.appendChild(fl); wrap.appendChild(ta);
        foot.appendChild(wrap);
      }
      if (c.options.length) {
        var none = el('button', 'asx-button rs-small', 'Clear my pick'); none.type = 'button';
        none.addEventListener('click', function () {
          Array.prototype.forEach.call(opts.querySelectorAll('input'), function (x) { x.checked = false; });
          pickChoice(c, null);
        });
        foot.appendChild(none);
      }
      box.appendChild(foot);
      choiceHost.appendChild(box);
      choiceUi[c.id] = { state: state, cards: cardsOf };
      paintChoice(c);
    });
  }

  // ---------- the whole talk: its conversation and a new comment ----------
  var deckHost = document.getElementById('rs-deck-thread');
  if (deckHost) deckHost.appendChild(buildThread('_deck', 'it joins this discussion when the AI answers'));
  var overall = document.getElementById('rs-overall');
  if (overall) {
    var overallLab = document.querySelector('label[for="rs-overall"]');
    if (threadUi._deck) { if (overallLab) threadUi._deck.slot.appendChild(overallLab); threadUi._deck.slot.appendChild(overall); }
    overall.value = S.overall || '';
    overall.addEventListener('input', function () {
      S.overall = overall.value; save(); paintThread('_deck');
    });
  }

  // ---------- answers and conversations that no slide holds now ----------
  function paintOrphans() {
    var box = document.getElementById('rs-orphans');
    var host = document.getElementById('rs-orphans-list');
    if (!box || !host) return;
    host.textContent = '';
    var rows = [];
    S.orphans.forEach(function (o) { rows.push({ head: 'Reviewed slide ' + o.was + (o.title ? ', ' + o.title : ''), r: o }); });
    Object.keys(S.slides).forEach(function (id) {
      if (id !== '_deck' && !SL[id] && touched(S.slides[id])) rows.push({ head: 'Slide ' + id, r: S.slides[id] });
    });
    rows.forEach(function (x) {
      var li = el('li', 'rs-msg is-you');
      var hd = el('p', 'rs-msg__head'); hd.appendChild(el('b', null, x.head));
      hd.appendChild(document.createTextNode(', ' + (byId[x.r.status] || byId.todo).word));
      li.appendChild(hd);
      if (x.r.comment) li.appendChild(el('p', 'rs-msg__p', x.r.comment.replace(/\s*\n\s*/g, ' / ')));
      if (x.r.add) li.appendChild(el('p', 'rs-msg__p', 'Add: ' + x.r.add.replace(/\s*\n\s*/g, ' / ')));
      host.appendChild(li);
    });
    (D.orphanThreads || []).forEach(function (t) {
      t.entries.forEach(function (e) {
        var li = el('li', 'rs-msg ' + (e.who === 'ai' ? 'is-ai' : 'is-you'));
        var hd = el('p', 'rs-msg__head'); hd.appendChild(el('b', null, (e.who === 'ai' ? 'AI' : 'You')));
        hd.appendChild(document.createTextNode(', ' + fmtAt(e.at) + ', ' + (t.title || t.id)));
        li.appendChild(hd);
        li.appendChild(el('p', 'rs-msg__p', e.text));
        host.appendChild(li);
      });
    });
    box.hidden = !host.childNodes.length;
  }

  // ---------- the review as text and as a file ----------
  function exportObj() {
    return {
      tool: 'reviewer-slides', version: 2,
      deck: { name: D.deck.name, path: D.deck.path, id: D.deck.id },
      built: D.built, exported: new Date().toISOString(),
      checks: D.checks, overall: S.overall || '',
      deck_thread: isClosed('_deck') ? 'closed' : 'open',
      deck_thread_set_by_you: !!(S.slides._deck && S.slides._deck.closed != null),
      choices: CHOICES.map(function (c) {
        var p = S.choices[c.id] || {};
        var o = c.options.filter(function (x) { return x.key === p.key; })[0];
        return { id: c.id, title: c.title, question: c.question, recommended: c.recommended || null,
          key: o ? o.key : null, label: o ? o.label : null, text: p.text || '', at: p.at || null };
      }),
      option_slides: D.slides.filter(function (sl) { return INCHOICE[sl.id]; }).map(function (sl) { return sl.n; }),
      slides: LISTED.map(function (sl) {
        var r = S.slides[sl.id] || {};
        var checks = r.checks || {};
        var mk = markOf(sl);
        return {
          n: sl.n, id: sl.id, title: sl.title, status: r.status || 'todo',
          comment: r.comment || '', add: r.add || '',
          checks_ticked: D.checks.filter(function (c) { return checks[c]; }),
          mark: mk, changed_since: mk === 'changed', seen_fp: r.seen || null, fp_now: sl.fp,
          thread: isClosed(sl.id) ? 'closed' : 'open', thread_set_by_you: r.closed != null,
          answered_at: answeredAt(sl.id, r),
          fixed_at: r.fixed || null,
          at: r.at || null
        };
      }),
      orphans: S.orphans.map(function (o) { return { was: o.was, title: o.title, status: o.status, comment: o.comment, add: o.add }; })
    };
  }
  function toText(o) {
    var by = { change: [], drop: [], ok: [], todo: [] };
    o.slides.forEach(function (s) { (by[s.status] || by.todo).push(s); });
    var L = [];
    (o.choices || []).forEach(function (c) { // the picks go first
      var ans = c.key ? c.label + ' (' + c.key + ')' : '';
      if (c.text) ans += (ans ? '; ' : '') + 'in my words: ' + c.text.replace(/\s*\n\s*/g, ' / ');
      L.push('Choices: ' + c.title + ': ' + (ans || 'not picked yet'));
    });
    if (L.length) L.push('');
    L.push('Review of "' + o.deck.name + '" (' + o.slides.length + ' slides): ' + by.change.length + (by.change.length === 1 ? ' needs a change, ' : ' need a change, ') +
      by.drop.length + ' to drop, ' + by.ok.length + ' OK, ' + by.todo.length + ' not reviewed.');
    L.push('Deck: ' + o.deck.path);
    if (o.option_slides && o.option_slides.length) L.push('Slides ' + o.option_slides.join(', ') + ' are options in a choice above, not in these counts.');
    function listed(s) { return s.comment || s.add || s.thread_set_by_you; }
    function item(s, withChecks) {
      L.push('- Slide ' + s.n + ', ' + s.title + (s.mark === 'new' ? ' (new slide)' : s.mark === 'changed' ? ' (changed since you saw it)' : '') + ' [id ' + s.id + ']');
      if (s.comment) L.push('  New comment: ' + s.comment.replace(/\s*\n\s*/g, ' / '));
      if (s.add) L.push('  Add: ' + s.add.replace(/\s*\n\s*/g, ' / '));
      if (s.thread_set_by_you) L.push('  Conversation: you ' + (s.thread === 'closed' ? 'closed it' : 'reopened it'));
      if (s.status === 'change' && s.answered_at && !s.comment && !s.add) L.push('  Answered in the conversation at ' + s.answered_at + ': not a new request. Check the slide, then set OK or write a new comment.');
      if (withChecks && s.checks_ticked.length < o.checks.length) {
        var open = o.checks.filter(function (c) { return s.checks_ticked.indexOf(c) < 0; });
        L.push('  Not ticked: ' + open.join('; '));
      }
    }
    if (by.change.length) { L.push(''); L.push('Needs change'); by.change.forEach(function (s) { item(s, true); }); }
    var fixedList = o.slides.filter(function (s) { return s.fixed_at && s.status === 'todo'; });
    if (fixedList.length) {
      L.push(''); L.push('Fixed by the AI after your "Needs change", not checked yet: slides ' +
        fixedList.map(function (s) { return s.n; }).join(', '));
    }
    if (by.drop.length) { L.push(''); L.push('Drop'); by.drop.forEach(function (s) { item(s, false); }); }
    var okNotes = by.ok.filter(listed);
    if (okNotes.length) { L.push(''); L.push('OK, with a note'); okNotes.forEach(function (s) { item(s, false); }); }
    var todoNotes = by.todo.filter(listed);
    if (todoNotes.length) { L.push(''); L.push('Not reviewed, with a note'); todoNotes.forEach(function (s) { item(s, false); }); }
    if (by.todo.length) { L.push(''); L.push('Not reviewed: slides ' + by.todo.map(function (s) { return s.n; }).join(', ')); }
    if (o.overall) { L.push(''); L.push('Whole talk, new comment: ' + o.overall.replace(/\s*\n\s*/g, ' / ')); }
    if (o.deck_thread_set_by_you) { L.push(''); L.push('Whole talk conversation: you ' + (o.deck_thread === 'closed' ? 'closed it' : 'reopened it')); }
    if (o.orphans.length) {
      L.push(''); L.push('Answers with no slide now');
      o.orphans.forEach(function (x) {
        L.push('- Reviewed slide ' + x.was + (x.title ? ', ' + x.title : '') + ': ' + x.status +
          (x.comment ? '. Comment: ' + x.comment.replace(/\s*\n\s*/g, ' / ') : '') + (x.add ? '. Add: ' + x.add.replace(/\s*\n\s*/g, ' / ') : ''));
      });
    }
    return L.join('\n');
  }
  function flash(btn, msg) {
    var o = btn.getAttribute('data-label') || btn.textContent;
    btn.setAttribute('data-label', o); btn.textContent = msg;
    setTimeout(function () { btn.textContent = o; }, 1800);
  }
  // "Copy review for chat" is the kit's copy button (data-copy="rs-text"); this keeps its text current.
  var textEl = document.getElementById('rs-text');
  function refreshText() { if (textEl) textEl.textContent = toText(exportObj()); }
  var dlBtn = document.getElementById('rs-download');
  if (dlBtn) dlBtn.addEventListener('click', function () {
    var o = exportObj();
    o.text = toText(o);
    var blob = new Blob([JSON.stringify(o, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    var d = new Date();
    a.href = URL.createObjectURL(blob);
    a.download = D.deck.slug + '-review-' + d.toISOString().slice(0, 10) + '-' + hhmm(d).replace(':', '') + '.json';
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
    flash(dlBtn, 'Saved to Downloads');
  });
  var loadInput = document.getElementById('rs-load');
  if (loadInput) loadInput.addEventListener('change', function () {
    var f = loadInput.files && loadInput.files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var o = JSON.parse(String(fr.result));
        if (o.tool !== 'reviewer-slides' || !Array.isArray(o.slides)) throw new Error('not a review file');
        var next = { slides: {}, overall: o.overall || '', orphans: [], choices: {} };
        (o.choices || []).forEach(function (c) {
          if (c && c.id && (c.key || c.text)) next.choices[c.id] = { key: c.key || null, text: c.text || '', at: c.at || null };
        });
        o.slides.forEach(function (s) {
          var x = fromOld(s);
          if (s.thread_set_by_you) x.closed = s.thread === 'closed';
          if (s.id && SL[s.id]) { if (next.slides[s.id]) mergeInto(next.slides[s.id], x); else next.slides[s.id] = x; }
          else if (touched(x)) place(next, s.n, s.seen_fp || s.fp_reviewed, s.title, x);
        });
        S = next; saveNow(); location.reload();
      } catch (e) {
        savedEl.textContent = 'That file is not a review file from this page. Nothing was changed.';
      }
    };
    fr.readAsText(f);
  });
  var clearBtn = document.getElementById('rs-clear');
  var armed = null;
  if (clearBtn) clearBtn.addEventListener('click', function () {
    if (!armed) {
      clearBtn.textContent = 'Click again to clear every answer';
      armed = setTimeout(function () { armed = null; clearBtn.textContent = 'Clear the review'; }, 4000);
      return;
    }
    clearTimeout(armed); armed = null;
    try { localStorage.removeItem(KEY); localStorage.removeItem(KEY_V1); } catch (e) { /* nothing stored */ }
    location.reload();
  });

  // ---------- live view: the real deck in a frame ----------
  var dlg = document.getElementById('rs-live');
  var frame = null, liveN = 1, liveK = 0;
  var liveLabel = document.getElementById('rs-live-label');
  function stepsOf(n) { return D.slides[n - 1] ? D.slides[n - 1].steps : 0; }
  function liveSay() {
    var sl = D.slides[liveN - 1];
    liveLabel.textContent = 'Slide ' + liveN + ' of ' + total + ', ' + stepName(liveK) + ' of ' + (stepsOf(liveN) + 1) + ': ' + (sl ? sl.title : '');
  }
  function liveGo(n, k) {
    liveN = Math.max(1, Math.min(total, n)); liveK = Math.max(0, Math.min(stepsOf(liveN), k));
    if (frame && frame.contentWindow) frame.contentWindow.postMessage({ deck: 'go', i: liveN - 1, step: liveK }, '*');
    liveSay();
  }
  function openLive(n, k) {
    if (!dlg) return;
    if (!frame) {
      frame = document.getElementById('rs-frame');
      frame.addEventListener('load', function () { liveGo(liveN, liveK); });
      liveN = n; liveK = k;
      frame.src = D.deck.live + '#' + n;
      liveSay();
    } else liveGo(n, k);
    if (typeof dlg.showModal === 'function') { if (!dlg.open) dlg.showModal(); } else dlg.setAttribute('open', '');
  }
  window.addEventListener('message', function (e) {
    if (!frame || e.source !== frame.contentWindow) return;
    var d = e.data || {};
    if (d.deck === 'go') { liveN = d.i + 1; liveK = d.step || 0; liveSay(); }
  });
  function liveNext() { if (liveK < stepsOf(liveN)) liveGo(liveN, liveK + 1); else if (liveN < total) liveGo(liveN + 1, 0); }
  function livePrev() { if (liveK > 0) liveGo(liveN, liveK - 1); else if (liveN > 1) liveGo(liveN - 1, stepsOf(liveN - 1)); }
  var bn = document.getElementById('rs-live-next'), bp = document.getElementById('rs-live-prev');
  var bc = document.getElementById('rs-live-close'), bj = document.getElementById('rs-live-card');
  if (bn) bn.addEventListener('click', liveNext);
  if (bp) bp.addEventListener('click', livePrev);
  if (bc) bc.addEventListener('click', function () { dlg.close(); });
  if (bj) bj.addEventListener('click', function () {
    dlg.close();
    var c = document.getElementById('s' + liveN);
    var lsl = D.slides[liveN - 1];
    if (!c && lsl && INCHOICE[lsl.id]) c = document.getElementById('choice-' + INCHOICE[lsl.id]);
    if (c) { c.hidden = false; c.scrollIntoView({ block: 'start' }); }
  });
  if (dlg) dlg.addEventListener('keydown', function (e) {
    if (e.target && /TEXTAREA|INPUT/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); liveNext(); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); livePrev(); }
  });

  paintOrphans();
  counts();
  applyFilter();
  refreshText();
  if (migrated || cleared || fixedNow || freshNow || marksDropped || choicesDropped) saveNow();
  if (!canStore) savedEl.textContent = 'This browser blocks saving. Use "Copy review for chat" before you close the page.';
  else if (freshNow) savedEl.textContent = 'Clean start: your earlier statuses, ticks and marks are cleared. Comments you had not sent are kept.';
  else if (fixedNow) savedEl.textContent = 'Done since your last review: ' + fixedNow + (fixedNow === 1 ? ' slide' : ' slides') +
    ' you marked "Needs change" ' + (fixedNow === 1 ? 'is' : 'are') + ' back to "To review". "New answer" shows where the answer is.';
  else if (migrated) savedEl.textContent = 'Your earlier answers (' + migrated + ' slides) now sit on the right slides, matched by slide, not by number.' +
    (cleared ? ' ' + cleared + ' comments are already in the conversations, so their boxes are empty now.' : '') +
    (S.orphans.length ? ' ' + S.orphans.length + (S.orphans.length === 1 ? ' matches' : ' match') + ' no slide now: see the end of the page.' : '');
  else if (S.at) savedEl.textContent = 'Your answers from ' + new Date(S.at).toLocaleString() + ' are loaded.';
  else savedEl.textContent = 'Answers save in this browser as you type.';

  // test hook: ?live=N opens the live view on slide N (used by the build check, harmless otherwise)
  var q = new URLSearchParams(location.search);
  if (q.has('live') && D.deck.live) openLive(Number(q.get('live')) || 1, Number(q.get('k')) || 0);
})();
