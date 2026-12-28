// layout-checks.mjs: what build-page.mjs checks on a page with data-asx-layout="review", "report" or "scenes".
// "scenes": one reel, one article.asx-dec.asx-scene per scene, each with a player that plays only its scene,
// a still and the scene sheet (still, script, voice, captions, motion, sound, length). No recommendation is asked for.
// A problem fails the build (exit 1). A warning only tells the author.
const has = (h, cls) => new RegExp(`class="[^"]*\\b${cls}\\b(?!_)`).test(h);
const words = (t) => t.split(/\s+/).filter(Boolean).length;

export function checkLayout(layout, html, textOf) {
  const problems = [], warnings = [], name = layout === 'scenes' ? 'scene review page' : `${layout} page`;
  const reviewLike = layout === 'review' || layout === 'scenes';
  const main = (html.match(/<main\b[^>]*>/) || [''])[0];
  for (const a of ['data-asx-page', 'data-asx-version']) if (!new RegExp(`\\b${a}="[^"]+"`).test(main)) problems.push(`${name}: <main> needs ${a}; the saved answers belong to one page in one version`);
  if ((html.match(/<h1\b/g) || []).length !== 1) problems.push(`${name}: exactly one h1 says what this is`);
  const answer = html.match(/<p\b[^>]*class="[^"]*\basx-top__answer\b[^"]*"[^>]*>([\s\S]*?)<\/p>/);
  if (!answer || !textOf(answer[1])) problems.push(`${name}: the answer (asx-top__answer) is missing at the top`);
  else if (words(textOf(answer[1])) > 40) warnings.push(`${name}: the answer has ${words(textOf(answer[1]))} words; keep it to 40 or fewer`);
  const first = html.match(/<p\b[^>]*class="[^"]*\basx-top__first\b[^"]*"[^>]*>([\s\S]*?)<\/p>/);
  if (!first || !textOf(first[1])) problems.push(`${name}: say at the top what to check first (asx-top__first)`);
  else if (!/\bminutes?\b/i.test(textOf(first[1]))) problems.push(`${name}: the line asx-top__first says about how many minutes it takes`);

  const decs = [...html.matchAll(/<article\b[^>]*class="[^"]*\basx-dec\b[^"]*"[^>]*>[\s\S]*?<\/article>/g)].map((m) => ({ h: m[0], at: m.index }));
  if (!decs.length && reviewLike && !has(html, 'asx-empty')) problems.push(`${name}: no ${layout === 'scenes' ? 'scene' : 'decision'} (article.asx-dec) and no empty state ("Nothing needs you now")`);
  const ids = new Set();
  for (const { h, at } of decs) {
    const id = (h.match(/\bdata-asx-id="([^"]+)"/) || [])[1];
    const who = `the ${layout === 'scenes' ? 'scene' : 'decision'} ${id || '(without data-asx-id)'}`;
    const small = html.lastIndexOf('class="asx-small"', at) > html.lastIndexOf('</section>', at);
    if (!id) problems.push(`${name}: ${who} needs data-asx-id, it is the name in the copied answers`);
    if (ids.has(id)) problems.push(`${name}: ${who} appears twice`); ids.add(id);
    if (!/<h[23]\b[^>]*class="[^"]*\basx-dec__q\b/.test(h)) problems.push(`${name}: ${who} has no question (h2 or h3 with asx-dec__q)`);
    const was = (h.match(/<article\b[^>]*\bdata-asx-was="([^"]*)"/) || [])[1];
    if (was !== undefined && !['approve', 'comment', 'reject'].includes(was)) problems.push(`${name}: ${who} has data-asx-was="${was}"; it is approve, comment or reject`);
    if (was !== undefined && !/<article\b[^>]*\bdata-asx-was-note="[^"]+"/.test(h)) problems.push(`${name}: ${who} carries an answer over but does not say from where (data-asx-was-note, for example "approved on version 2 as scene 2")`);
    if (layout === 'scenes') { problems.push(...checkScene(h, `${name}: ${who}`)); continue; }
    const rec = h.match(/<p\b[^>]*class="[^"]*\basx-dec__rec\b[^"]*"[^>]*>([\s\S]*?)<\/p>/);
    if (!rec || !/<strong>[\s\S]*?\S[\s\S]*?<\/strong>/.test(rec[1])) problems.push(`${name}: ${who} has no recommendation (asx-dec__rec with a <strong>)`);
    if (!small && !/class="[^"]*\basx-dec__after\b/.test(h)) problems.push(`${name}: ${who} does not say what happens after a yes (asx-dec__after)`);
    const sets = [...h.matchAll(/<div\b[^>]*class="[^"]*\basx-compare__set\b[^"]*"[^>]*>([\s\S]*?)<\/div>/g)];
    for (const s of sets) if (!/\bis-before\b/.test(s[1]) || !/\bis-after\b/.test(s[1])) problems.push(`${name}: ${who} has a comparison without both is-before and is-after`);
    if (!small && layout === 'review' && !sets.length && !/data-asx-visual="none"/.test(h)) warnings.push(`${who} shows no before and after; add them, or write data-asx-visual="none" when nothing looks different`);
    if (/\basx-path\b|<pre\b/.test(h)) warnings.push(`${who} holds a file path or a command; move it to the part behind the review, and use a link or a button here`);
    // A decision that sends the reader somewhere shows where: a link to open, not only a name.
    // A decision that names another page, a file or a film to watch holds a link to it, or says data-asx-where="here".
    const say = textOf(h);
    // A named place counts only when the same sentence asks the reader to act there ("answer each one on the films page"),
    // so "the price goes on the service page" of a website decision does not warn.
    const away = /\b[\w.-]+\.(?:md|html?|pdf|xlsx|csv|mp4|mov|zip)\b/i.test(say)
      || /\b(?:answer|copy|watch|listen|read|look|open|see|find|check|follow)\b[^.?!]{0,80}?\b(?:on|in|from) (?:the|that|your) (?:[\w'-]+ ){1,3}(?:page|report|folder|sheet|file)s?\b/i.test(say)
      || (/\b(?:watch|listen)\b/i.test(say) && !/<(?:video|audio)\b/.test(h));
    if (away && !/\bhref="(?!#)[^"]+"/.test(h) && !/\bdata-asx-where="here"/.test(h)) warnings.push(`${who} sends the reader to another page, file or film but holds no link to it; add a line "Where: ..." with an asx-button link (to the exact #item when the page has one), or write data-asx-where="here" when everything is on this page`);
    for (const i of h.matchAll(/<img\b[^>]*>/g)) if (!/\bwidth="\d+"/.test(i[0]) || !/\bheight="\d+"/.test(i[0]) || !/\balt="[^"]+"/.test(i[0])) problems.push(`${name}: a picture in ${who} needs width, height and alt`);
  }
  const lastDec = decs.length ? decs[decs.length - 1].at : -1;
  if (reviewLike) {
    const behind = html.search(/class="asx-behind"/);
    if (behind >= 0 && behind < lastDec) problems.push(`${name}: the part behind the review (asx-behind) comes after the decisions`);
    if (behind >= 0 && /<details\b[^>]*\bopen\b/.test(html.slice(behind))) problems.push(`${name}: files, checks and numbers behind the review start closed`);
    if (!/id="asx-n-text"/.test(html)) problems.push(`${name}: the notes box is missing at the end`);
  } else {
    const finding = html.search(/class="[^"]*\basx-find\b/), part = html.search(/<details\b[^>]*class="[^"]*\basx-part\b/);
    if (finding < 0) problems.push(`${name}: no ranked finding (asx-find)`);
    if (part >= 0 && finding > part) problems.push(`${name}: the findings come before the detail parts`);
    for (const m of html.matchAll(/<article\b[^>]*class="[^"]*\basx-find\b[^"]*"[^>]*>([\s\S]*?)<\/article>/g)) {
      const t = textOf((m[1].match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/) || [, ''])[1]);
      if (!has(m[1], 'asx-weight')) problems.push(`${name}: the finding "${t}" has no weight (asx-weight), for example "Fix this week"`);
      if (!has(m[1], 'asx-find__step')) problems.push(`${name}: the finding "${t}" has no first step (asx-find__step)`);
    }
    const ends = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
    const dead = [...new Set([...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]))].filter((x) => !ends.has(x));
    if (dead.length) problems.push(`${name}: links without a target: ${dead.slice(0, 8).join(', ')}`);
  }
  return { problems, warnings };
}

// one scene card: the player that plays only this scene, its still, and the sheet with its seven parts
export const SCENE_FIELDS = ['still', 'script', 'voice', 'captions', 'motion', 'sound', 'length'];
function checkScene(h, who) {
  const out = [], open = (h.match(/<article\b[^>]*>/) || [''])[0];
  if (!/class="[^"]*\basx-scene\b/.test(open)) out.push(`${who} needs the class asx-scene beside asx-dec`);
  if (!/<h[23]\b[^>]*class="[^"]*\basx-dec__q\b/.test(h)) out.push(`${who} has no name (h2 or h3 with asx-dec__q)`);
  const v = (h.match(/<video\b[^>]*>/) || [''])[0];
  const at = (a) => { const m = v.match(new RegExp(`\\b${a}="([0-9.]+)"`)); return m ? Number(m[1]) : NaN; };
  const a = at('data-asx-start'), b = at('data-asx-end');
  if (!v) out.push(`${who} has no player (a video that plays only this scene)`);
  else {
    if (!(b > a && a >= 0)) out.push(`${who}: its video needs data-asx-start and data-asx-end in seconds of the reel, the end after the start`);
    if (!/\bposter="[^"]+"/.test(v)) out.push(`${who}: its video needs a still as poster, so the strip and the card show the scene before it plays`);
    if (!/\bwidth="\d+"/.test(v) || !/\bheight="\d+"/.test(v)) out.push(`${who}: its video needs width and height, so the page keeps its place before the video loads`);
  }
  const sheet = h.match(/<dl\b[^>]*class="[^"]*\basx-scene__sheet\b[^"]*"[^>]*>([\s\S]*)<\/dl>/);
  if (!sheet) out.push(`${who} has no scene sheet (dl.asx-scene__sheet)`);
  else for (const f of SCENE_FIELDS) if (!new RegExp(`data-asx-field="${f}"`).test(sheet[1])) out.push(`${who}: the scene sheet has no ${f} part (data-asx-field="${f}"); write "none" when the scene has none`);
  return out;
}
