(function () {
  'use strict';
  var data = JSON.parse(document.getElementById('page-data').textContent);
  var app = document.getElementById('app');
  var open = data.items.filter(function (item) { return item.status === 'open'; });
  var done = data.items.filter(function (item) { return item.status === 'done'; });
  var storeName = 'answer-page:' + data.page;
  var draft = {};
  var controls = {};
  var db = null;
  var comments = null;
  try { draft = JSON.parse(localStorage.getItem(storeName)) || {}; } catch (error) { draft = {}; }

  function entry(item) {
    var saved = draft[item.id];
    if (!saved || saved.rev !== item.rev) saved = draft[item.id] = { rev: item.rev, choice: '', note: '', sent: '', copied: '' };
    return saved;
  }
  function keep() { try { localStorage.setItem(storeName, JSON.stringify(draft)); } catch (error) { /* the page works without it */ } }
  function filled(saved) { return saved.choice !== '' || saved.note.trim() !== ''; }
  function fingerprint(saved) { return JSON.stringify([saved.choice, saved.note.trim()]); }
  function answered() { return open.filter(function (item) { return filled(entry(item)); }); }
  // An answer that was sent and then changed or cleared still has to reach the saved row.
  function unsent() {
    return open.filter(function (item) {
      var saved = entry(item);
      return saved.sent ? saved.sent !== fingerprint(saved) : filled(saved);
    });
  }
  function block(items) {
    var lines = items.map(function (item) {
      var saved = entry(item);
      return item.id + ' ' + item.rev + ' ' + (saved.choice || '-') + ' ' + JSON.stringify(saved.note.trim());
    });
    return ['Page answers ' + data.page].concat(lines, 'End of page answers').join('\n');
  }
  function make(tag, text, className) {
    var node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  function add(parent) {
    Array.prototype.slice.call(arguments, 1).forEach(function (child) { parent.appendChild(child); });
    return parent;
  }

  var count = make('p', '', 'muted');
  count.id = 'count';
  var status = make('p');
  status.id = 'status';
  status.setAttribute('role', 'status');
  var recommend = make('button', 'Use the recommended choices for the rest', 'second');
  var send = make('button', 'Send');
  var copy = make('button', 'Copy answers', 'second');
  var output = make('textarea');
  recommend.type = send.type = copy.type = 'button';
  recommend.id = 'recommend';
  send.id = 'send';
  copy.id = 'copy';
  output.id = 'output';
  output.readOnly = true;
  output.hidden = true;
  output.setAttribute('aria-label', 'Your answers as text');
  send.hidden = true;

  function refresh() {
    var waiting = 0;
    open.forEach(function (item) {
      var saved = entry(item);
      var label = 'Waiting for you';
      if (!filled(saved)) waiting += 1;
      if (!filled(saved) && saved.sent && saved.sent !== fingerprint(saved)) label = 'Cleared, not sent yet';
      else if (!filled(saved)) label = 'Waiting for you';
      else if (saved.sent === fingerprint(saved)) label = 'Sent';
      else if (saved.copied === fingerprint(saved)) label = 'Copied: paste it into your chat';
      else label = 'Answered, not sent yet';
      controls[item.id].state.textContent = label;
    });
    count.textContent = waiting + ' waiting for you, ' + (open.length - waiting) + ' answered, ' + done.length + ' done.';
    copy.disabled = answered().length === 0;
    send.disabled = unsent().length === 0;
    recommend.hidden = !open.some(function (item) { return item.choices.length > 0 && !entry(item).choice; });
  }
  function fill(item) {
    var saved = entry(item);
    controls[item.id].note.value = saved.note;
    controls[item.id].radios.forEach(function (radio) { radio.checked = radio.value === saved.choice; });
  }
  function head(card, item) {
    add(card, make('h2', item.title));
    if (item.what) add(card, make('p', item.what));
    if (item.link) {
      var link = make('a', item.link);
      link.href = item.link;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      add(card, add(make('p'), link));
    }
  }

  add(app, make('h1', data.title));
  if (data.intro) add(app, make('p', data.intro));
  add(app, count);
  open.forEach(function (item) {
    var saved = entry(item);
    var card = make('section', '', 'card');
    card.id = 'item-' + item.id;
    var state = make('p', '', 'state');
    head(card, item);
    if (item.reply) add(card, make('p', 'Latest from your assistant: ' + item.reply, 'reply'));
    var radios = [];
    var choices = make('fieldset');
    add(choices, make('legend', 'Your choice', 'muted'));
    item.choices.forEach(function (choice) {
      var radio = make('input');
      radio.type = 'radio';
      radio.name = item.id;
      radio.value = choice.value;
      radio.addEventListener('change', function () { entry(item).choice = choice.value; keep(); refresh(); });
      radios.push(radio);
      var words = choice.label + (choice.recommended ? ' (recommended)' : '') + (choice.means ? ': ' + choice.means : '');
      add(choices, add(make('label', '', 'choice'), radio, make('span', words)));
    });
    if (item.choices.length) add(card, choices);
    if (item.why) add(card, make('p', 'Why this recommendation: ' + item.why, 'muted'));
    var note = make('textarea');
    note.maxLength = 2000;
    note.id = 'note-' + item.id;
    var noteLabel = make('label', item.choices.length ? 'Note (optional)' : 'Your answer', 'muted');
    noteLabel.htmlFor = note.id;
    note.addEventListener('input', function () { entry(item).note = note.value; keep(); refresh(); });
    controls[item.id] = { state: state, note: note, radios: radios };
    add(card, noteLabel, note);
    if (radios.length) {
      var clear = make('button', 'Clear my choice', 'second');
      clear.type = 'button';
      clear.addEventListener('click', function () { entry(item).choice = ''; fill(item); keep(); refresh(); });
      add(card, clear);
    }
    add(app, add(card, state));
    note.value = saved.note;
    fill(item);
  });
  if (open.length === 0) add(app, make('p', 'Nothing is waiting for you.'));
  else add(app, recommend, add(make('div'), send, copy), status, output);
  if (done.length) {
    var finished = add(make('details'), make('summary', 'Done (' + done.length + ')'));
    done.forEach(function (item) {
      var card = make('section', '', 'card');
      head(card, item);
      add(finished, add(card, make('p', item.reply, 'reply')));
    });
    add(app, finished);
  }

  recommend.addEventListener('click', function () {
    open.forEach(function (item) {
      var saved = entry(item);
      item.choices.forEach(function (choice) { if (choice.recommended && !saved.choice) saved.choice = choice.value; });
      fill(item);
    });
    keep();
    refresh();
    status.textContent = 'Recommended choices filled in. Nothing is sent yet.';
  });

  copy.addEventListener('click', function () {
    var items = answered();
    var text = block(items);
    output.value = text;
    output.hidden = false;
    function copied() {
      items.forEach(function (item) { entry(item).copied = fingerprint(entry(item)); });
      keep();
      refresh();
      status.textContent = 'Copied. Paste it into your chat with your assistant.';
    }
    function byHand() {
      output.select();
      var worked = false;
      try { worked = document.execCommand('copy'); } catch (error) { worked = false; }
      if (worked) copied();
      else status.textContent = 'Copy did not work here. Select the text below, copy it, and paste it into your chat.';
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(copied, byHand);
    else byHand();
  });

  // Only a published page whose host offers these two has them. Everything else uses Copy answers.
  async function tellClaude(anchor, items) {
    if (!comments || !anchor) return false;
    if ((await comments.canSendToClaude()) !== 'available') return false;
    var text = block(items);
    if (new TextEncoder().encode(text).length > 4000) text = 'I saved my answers on this page (' + data.page + '). They are in its answers collection.';
    await comments.sendToClaude({ anchor: anchor, text: text });
    return true;
  }
  send.addEventListener('click', async function () {
    var items = unsent();
    var anchor = null;
    send.disabled = true;
    status.textContent = 'Saving.';
    try { if (comments) anchor = await comments.anchorFor(send); } catch (error) { anchor = null; }
    try {
      for (var i = 0; i < items.length; i += 1) {
        var saved = entry(items[i]);
        var sent = fingerprint(saved);
        await db.doc('answers/' + data.page + '--' + items[i].id).set({ page: data.page, item: items[i].id, rev: saved.rev, choice: saved.choice, note: saved.note.trim(), sentAt: new Date().toISOString() });
        saved.sent = filled(saved) || fingerprint(saved) !== sent ? sent : '';
        keep();
      }
    } catch (error) {
      refresh();
      status.textContent = 'Not saved (' + ((error && error.code) || 'error') + '). Use Copy answers and paste the text into your chat.';
      return;
    }
    refresh();
    var told = false;
    try { told = await tellClaude(anchor, items); } catch (error) { told = false; }
    status.textContent = told ? 'Saved on this page and sent to Claude.' : 'Saved on this page. Now write in your chat: read my answers from the page.';
  });

  async function connect() {
    if (!window.claude || typeof window.claude.use !== 'function') return;
    window.claude.use('comments').then(function (found) { comments = found; }, function () {});
    db = await window.claude.use('db');
    if (!db) return;
    send.hidden = false;
    var found = await db.collection('answers').get();
    found.docs.forEach(function (doc) {
      var row = doc.data() || {};
      open.forEach(function (item) {
        if (row.page !== data.page || row.item !== item.id || row.rev !== item.rev) return;
        if (typeof row.choice !== 'string' || typeof row.note !== 'string') return;
        var saved = entry(item);
        // Something typed or cleared here wins over the saved row.
        if (filled(saved) || saved.sent) {
          if (fingerprint(saved) === fingerprint(row)) saved.sent = fingerprint(saved);
          return;
        }
        saved.choice = row.choice;
        saved.note = row.note;
        saved.sent = fingerprint(saved);
        fill(item);
      });
    });
    keep();
    refresh();
  }

  refresh();
  connect().catch(function () { status.textContent = 'Saved answers could not be loaded. Copy answers still works.'; });
}());
