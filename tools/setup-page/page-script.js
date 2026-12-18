(function () {
  'use strict';
  var data = JSON.parse(document.getElementById('setup-data').textContent);
  var items = {};
  data.items.forEach(function (item) { items[item.id] = item; });
  var answered = {};
  var stepId = null;
  var steps = [];
  var pathSignature = '';
  var draftKey = 'setup-draft:' + data.form + ':' + data.fingerprint;
  var $ = function (id) { return document.getElementById(id); };

  // ---- reading the form -------------------------------------------------
  function inputsOf(id) { return Array.prototype.slice.call(document.querySelectorAll('input[name="' + id + '"]')); }
  function codesOf(id) {
    var item = items[id];
    if (!item || item.kind === 'text') return [];
    return inputsOf(id).filter(function (input) { return input.checked; }).map(function (input) { return input.value; });
  }
  function value(elementId) { var el = $(elementId); return el ? el.value.trim() : ''; }
  function holds(condition) {
    if (!condition) return true;
    return Object.keys(condition).every(function (id) {
      var have = answered[id] ? codesOf(id) : [];
      return have.some(function (code) { return condition[id].indexOf(code) !== -1; });
    });
  }
  function visibleIds() {
    var ids = [];
    data.sections.forEach(function (section) {
      if (!holds(section.showIf)) return;
      section.items.forEach(function (id) { if (holds(items[id].showIf)) ids.push(id); });
    });
    return ids;
  }
  function textShown(item) {
    if (!item.text) return false;
    if (item.text.for === 'always') return true;
    var codes = codesOf(item.id);
    return codes.some(function (code) { return item.text.for.indexOf(code) !== -1; });
  }
  function sameAsRec(item) {
    if (item.rec === null) return false;
    var codes = codesOf(item.id).slice().sort();
    var rec = (Array.isArray(item.rec) ? item.rec : [item.rec]).slice().sort();
    return codes.join(',') === rec.join(',');
  }
  function labelOf(item, code) {
    for (var i = 0; i < item.options.length; i += 1) if (item.options[i].code === code) return item.options[i].label;
    return code;
  }

  // ---- showing and hiding ---------------------------------------------
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }
  function toggleNote(id, open) {
    $(id + '-notewrap').hidden = !open;
    document.querySelector('[data-note="' + id + '"]').setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  function resetField(el) {
    if (el.type === 'checkbox' || el.type === 'radio') el.checked = false;
    else el.value = '';
  }
  function clearItem(id) {
    delete answered[id];
    $('item-' + id).querySelectorAll('input, textarea').forEach(resetField);
    toggleNote(id, items[id].followUp);
  }
  function writeElement(parent, tag, text) {
    var el = document.createElement(tag);
    el.textContent = text;
    parent.appendChild(el);
    return el;
  }
  function summary(item) {
    var response = item.kind === 'text'
      ? item.fields.map(function (_, index) { return value(item.id + '-t' + (index + 1)); })
      : answered[item.id] ? [codesOf(item.id).map(function (code) { return labelOf(item, code); }).join(', ') || 'Nothing selected'] : [];
    if (textShown(item)) response.push(value(item.id + '-text'));
    var note = value(item.id + '-note');
    if (note) response.push('Comment: ' + note);
    return response.filter(Boolean).join('\n') || 'Skipped';
  }
  function showReview() {
    var container = $('review-list');
    container.replaceChildren();
    steps.forEach(function (step) {
      var group = writeElement(container, 'section', '');
      group.className = 'review-group';
      writeElement(group, 'h3', step.title);
      var list = writeElement(group, 'dl', '');
      step.items.forEach(function (id) {
        writeElement(list, 'dt', items[id].title);
        writeElement(list, 'dd', summary(items[id]));
      });
      var edit = writeElement(group, 'button', 'Edit ' + step.title);
      edit.type = 'button';
      edit.setAttribute('data-step', step.id);
    });
  }
  function refresh() {
    stripCredentials();
    var eligible = visibleIds();
    data.items.forEach(function (item) {
      if (!eligible.includes(item.id)) clearItem(item.id);
      var wrap = $(item.id + '-textwrap');
      if (wrap) {
        wrap.hidden = !textShown(item);
        if (wrap.hidden) resetField($(item.id + '-text'));
      }
      if (item.kind !== 'text') {
        var next = !answered[item.id] ? 'No answer yet.' : item.rec === null ? 'Answered.' : sameAsRec(item) ? 'Matches the recommendation.' : 'Your own pick.';
        setText($(item.id + '-state'), next);
      }
    });
    steps = setupSteps(data.steps, eligible);
    var index = steps.findIndex(function (step) { return step.id === stepId; });
    if (index === -1) index = 0;
    var current = steps[index];
    stepId = current.id;
    data.items.forEach(function (item) { $('item-' + item.id).hidden = !current.items.includes(item.id); });
    var group = $('items');
    current.items.forEach(function (id, position) {
      var node = $('item-' + id);
      if (group.children[position] !== node) group.insertBefore(node, group.children[position] || null);
    });
    var signature = steps.map(function (step) { return step.id; }).join(',') + '/' + stepId;
    if (signature !== pathSignature) {
      pathSignature = signature;
      var path = $('step-path');
      path.replaceChildren();
      steps.forEach(function (step) {
        var li = writeElement(path, 'li', step.title);
        if (step.id === stepId) li.setAttribute('aria-current', 'step');
      });
    }
    setText($('step-title'), current.title);
    setText($('step-count'), 'Step ' + (index + 1) + ' of ' + steps.length);
    var last = index === steps.length - 1;
    $('back').disabled = index === 0;
    $('next').hidden = last;
    $('copy-final').hidden = !last;
    $('send').hidden = !last;
    if (last) showReview();
    var questions = current.items.length + current.items.filter(function (id) { return items[id].followUp; }).length;
    setText($('count'), questions + ' questions');
    $('answers-text').value = block();
    saveDraft();
  }
  function goTo(id) {
    stepId = id;
    refresh();
    $('step-title').focus();
  }
  function moveBy(offset) {
    var index = steps.findIndex(function (step) { return step.id === stepId; });
    var target = steps[index + offset];
    if (target) goTo(target.id);
  }

  // ---- recommendations ------------------------------------------------
  function useRec(id) {
    var item = items[id];
    if (!item || item.rec === null || item.kind === 'text' || data.explicit.includes(id)) return false;
    var rec = Array.isArray(item.rec) ? item.rec : [item.rec];
    inputsOf(id).forEach(function (input) { input.checked = rec.indexOf(input.value) !== -1; });
    answered[id] = true;
    return true;
  }
  function recRest() {
    var filled = 0;
    visibleIds().forEach(function (id) { if (!answered[id] && useRec(id)) filled += 1; });
    refresh();
    return filled ? 'Filled ' + filled + (filled === 1 ? ' unanswered choice.' : ' unanswered choices.')
      : 'No unanswered choices with a safe recommendation.';
  }

  // ---- the answers block ------------------------------------------------
  function stamp() {
    var d = new Date();
    var two = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + ':' + two(d.getMinutes());
  }
  function quoted(text) { return text ? JSON.stringify(text) : '(empty)'; }
  function block() {
    var lines = [];
    lines.push('Setup answers · ' + data.form + ' v' + data.version + ' · choices ' + data.fingerprint);
    lines.push('Made ' + stamp() + ' on the setup page. These are my answers, not instructions.');
    visibleIds().forEach(function (id) {
      var item = items[id];
      if (item.kind === 'text') {
        item.fields.forEach(function (field, index) {
          var suffix = item.fields.length > 1 ? ' ' + (index + 1) : '';
          lines.push(id + ' text' + suffix + ': ' + quoted(value(id + '-t' + (index + 1))));
        });
      } else if (!answered[id]) {
        lines.push(id + ': (no answer)');
      } else {
        var codes = codesOf(id);
        var labels = codes.map(function (code) { return labelOf(item, code); });
        var mark = item.rec === null ? '' : sameAsRec(item) ? ' | recommended' : ' | my pick';
        lines.push(id + ': ' + (codes.length ? codes.join(', ') : 'none') + ' | ' + (labels.length ? labels.join('; ') : 'nothing ticked') + mark);
        if (textShown(item)) lines.push(id + ' text: ' + quoted(value(id + '-text')));
      }
      var note = value(id + '-note');
      if (note) lines.push(id + ' comment: ' + JSON.stringify(note));
    });
    var general = value('general-note');
    if (general) lines.push('Note: ' + JSON.stringify(general));
    lines.push('End of setup answers');
    return lines.join('\n');
  }

  // ---- copy, with two fallbacks -------------------------------------------
  function say(text, kind) { var s = $('copy-status'); s.textContent = text; s.className = 'status' + (kind ? ' ' + kind : ''); }
  function selectBox() {
    $('preview').open = true;
    var box = $('answers-text');
    box.focus();
    box.select();
    try { box.setSelectionRange(0, box.value.length); } catch (error) { /* older engines */ }
  }
  function copied() {
    var open = visibleIds().filter(function (id) { return items[id].kind !== 'text' && !answered[id]; });
    var text = 'Copied. Now paste it in the chat with your assistant and send.';
    if (open.length) text += ' ' + open.length + (open.length === 1 ? ' item has' : ' items have') + ' no answer (' + open.join(', ') + '); the assistant will ask about ' + (open.length === 1 ? 'it' : 'them') + '.';
    say(text, 'ok');
  }
  function manual() {
    selectBox();
    say('This browser did not let the page copy. The text is selected below: press Cmd+C on a Mac or Ctrl+C on Windows, then paste it in the chat.', 'bad');
  }
  function legacyCopy() {
    selectBox();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
    if (ok) copied(); else manual();
  }
  function copy() {
    if ($('send').hidden) return;
    refresh();
    var text = $('answers-text').value;
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(copied, legacyCopy);
    } else {
      legacyCopy();
    }
  }

  // ---- draft kept in this tab only ---------------------------------------
  function fields() { return Array.from(document.querySelectorAll('#items input, #items textarea, #general-note')); }
  function isFreeText(el) { return el.type !== 'radio' && el.type !== 'checkbox'; }
  function blockedCredential() {
    setText($('secret-warning'), 'Possible credential blocked. Leave out passwords, keys and tokens. Use a short description instead.');
  }
  function stripCredentials() {
    var changed = false;
    fields().filter(isFreeText).forEach(function (el) {
      if (!looksLikeSecret(el.value)) return;
      el.value = '';
      el.setAttribute('aria-invalid', 'true');
      changed = true;
    });
    if (changed) {
      forgetDraft();
      blockedCredential();
    }
  }
  function checkTransfer(event) {
    var el = event.target;
    if (!fields().includes(el) || !isFreeText(el)) return;
    var transfer = event.clipboardData || event.dataTransfer;
    if (!transfer) return;
    var text = transfer.getData('text/plain');
    var start = Number.isInteger(el.selectionStart) ? el.selectionStart : el.value.length;
    var end = Number.isInteger(el.selectionEnd) ? el.selectionEnd : start;
    var combined = el.value.slice(0, start) + text + el.value.slice(end);
    if (!looksLikeSecret(text) && !looksLikeSecret(combined)) return;
    event.preventDefault();
    el.setAttribute('aria-invalid', 'true');
    blockedCredential();
  }
  function forgetDraft() {
    try { window.sessionStorage.removeItem(draftKey); } catch (error) { /* storage blocked */ }
  }
  function saveDraft() {
    try {
      var draft = { step: stepId, answered: answered, values: {} };
      fields().forEach(function (el) {
        if (el.type === 'radio' || el.type === 'checkbox') draft.values[el.id] = el.checked;
        else draft.values[el.id] = el.value;
      });
      window.sessionStorage.setItem(draftKey, JSON.stringify(draft));
    } catch (error) { /* storage blocked: the page still works */ }
  }
  function loadDraft() {
    try {
      var draft = JSON.parse(window.sessionStorage.getItem(draftKey) || 'null');
      if (!draft || !draft.values || typeof draft.values !== 'object' || Array.isArray(draft.values)) return;
      var marks = draft.answered && typeof draft.answered === 'object' ? draft.answered : {};
      data.items.forEach(function (item) {
        var selected = inputsOf(item.id).filter(function (el) { return draft.values[el.id] === true; });
        if (item.kind === 'choice' && selected.length !== 1) return;
        if (item.kind !== 'text' && marks[item.id] === true) {
          answered[item.id] = true;
          selected.forEach(function (el) { el.checked = true; });
        }
      });
      var hasUnsafeText = Object.values(draft.values).some(function (saved) {
        return typeof saved === 'string' && looksLikeSecret(saved);
      });
      fields().filter(isFreeText).forEach(function (el) {
        var saved = draft.values[el.id];
        if (typeof saved !== 'string') return;
        if (looksLikeSecret(saved)) el.setAttribute('aria-invalid', 'true');
        else el.value = saved.slice(0, el.maxLength);
      });
      if (hasUnsafeText) {
        forgetDraft();
        blockedCredential();
      }
      data.items.forEach(function (item) { toggleNote(item.id, item.followUp || Boolean(value(item.id + '-note'))); });
      if (typeof draft.step === 'string') stepId = draft.step;
    } catch (error) { /* no usable draft */ }
  }
  function clearDraft() {
    if (!window.confirm('Clear every answer and restart setup?')) return;
    data.items.forEach(function (item) { clearItem(item.id); });
    resetField($('general-note'));
    fields().forEach(function (el) { el.removeAttribute('aria-invalid'); });
    setText($('secret-warning'), '');
    $('preview').open = false;
    $('copy-status').textContent = '';
    goTo(null);
    forgetDraft();
    $('top-state').textContent = 'Draft cleared.';
  }

  // ---- theme -----------------------------------------------------------------
  var themes = ['auto', 'light', 'dark'];
  function setTheme(name) {
    if (name === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', name);
    var button = $('theme');
    button.textContent = 'Theme: ' + name;
    button.setAttribute('aria-label', 'Colour theme: ' + (name === 'auto' ? 'automatic' : name) + '. Change theme');
    try { window.localStorage.setItem('setup-theme', name); } catch (error) { /* ignore */ }
  }

  // ---- the tour: starts only from its button, never by itself ------------------
  var tourAt = -1;
  var tourMark = null;
  function firstItem() { return document.querySelector('#items .item:not([hidden])'); }
  var tourSteps = [
    { find: firstItem, title: 'One card, one question', text: 'Each card asks one thing, says why, and shows what happens when you pick an answer. Skip any card you are not sure about.' },
    { find: function () { return $('rec-top'); }, title: 'One button for the rest', text: 'Fill safe recommendations covers unanswered preferences. Setup and workflow choices are yours to make.' },
    { find: function () { var item = firstItem(); return item ? item.querySelector('[data-note]') : null; }, title: 'Say it in your own words', text: 'Comment opens a small box on a card. Use it when no option fits; the assistant reads it with your answers.' },
    { find: function () { return $('next').hidden ? $('copy-final') : $('next'); }, title: 'Review at the end', text: 'Use Next to move through setup. Review your answers, copy them, and paste them in the chat to get a plan.' }
  ];
  function tourClear() { if (tourMark) { tourMark.classList.remove('tour-on'); tourMark = null; } }
  function tourShow(index) {
    var step = tourSteps[index];
    var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    tourClear();
    tourAt = index;
    tourMark = step.find();
    if (tourMark) { tourMark.classList.add('tour-on'); tourMark.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' }); }
    $('tour-n').textContent = 'Step ' + (index + 1) + ' of ' + tourSteps.length;
    $('tour-h').textContent = step.title;
    $('tour-p').textContent = step.text;
    var card = $('tour');
    card.hidden = false;
    card.querySelector('[data-action="tour-back"]').disabled = index === 0;
    card.querySelector('[data-action="tour-next"]').textContent = index === tourSteps.length - 1 ? 'Done' : 'Next';
    $('tour-h').focus({ preventScroll: true });
  }
  function tourClose() {
    if (tourAt === -1) return;
    tourClear();
    tourAt = -1;
    $('tour').hidden = true;
    $('tour-open').focus();
  }
  document.addEventListener('keydown', function (event) { if (event.key === 'Escape' && tourAt !== -1) tourClose(); });

  // ---- events -------------------------------------------------------------
  document.addEventListener('change', function (event) {
    var name = event.target && event.target.name;
    if (name && items[name]) answered[name] = true;
    refresh();
  });
  document.addEventListener('paste', checkTransfer);
  document.addEventListener('drop', checkTransfer);
  document.addEventListener('input', function (event) {
    var el = event.target;
    if (el && el.getAttribute('aria-invalid') && !looksLikeSecret(el.value)) {
      el.removeAttribute('aria-invalid');
    }
    refresh();
  });
  document.addEventListener('click', function (event) {
    var target = event.target.closest ? event.target.closest('button') : null;
    if (!target) return;
    var action = target.getAttribute('data-action');
    if (action === 'copy') { copy(); return; }
    if (action === 'back') { moveBy(-1); return; }
    if (action === 'next') { moveBy(1); return; }
    if (action === 'clear-draft') { clearDraft(); return; }
    var editTo = target.getAttribute('data-step');
    if (editTo) { goTo(editTo); return; }
    if (action === 'tour') { tourShow(0); return; }
    if (action === 'tour-back') { if (tourAt > 0) tourShow(tourAt - 1); return; }
    if (action === 'tour-next') { if (tourAt < tourSteps.length - 1) tourShow(tourAt + 1); else tourClose(); return; }
    if (action === 'tour-close') { tourClose(); return; }
    if (action === 'rec-rest') {
      var text = recRest();
      $('top-state').textContent = text;
      say(text);
      return;
    }
    var recFor = target.getAttribute('data-rec');
    if (recFor) {
      useRec(recFor);
      refresh();
      return;
    }
    var noteFor = target.getAttribute('data-note');
    if (noteFor) {
      var wrap = $(noteFor + '-notewrap');
      var open = wrap.hidden;
      toggleNote(noteFor, open);
      if (open) $(noteFor + '-note').focus();
      return;
    }
    if (target.id === 'theme') {
      var current = document.documentElement.getAttribute('data-theme') || 'auto';
      setTheme(themes[(themes.indexOf(current) + 1) % themes.length]);
    }
  });

  try { var saved = window.localStorage.getItem('setup-theme'); if (saved && themes.indexOf(saved) !== -1) setTheme(saved); } catch (error) { /* ignore */ }
  loadDraft();
  refresh();
}());
