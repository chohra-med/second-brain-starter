// layout-checks.mjs: what build-page.mjs checks on a page with data-asx-layout="review" or "report".
// A problem fails the build (exit 1). A warning only tells the author.
const has = (h, cls) => new RegExp(`class="[^"]*\\b${cls}\\b(?!_)`).test(h);
const words = (t) => t.split(/\s+/).filter(Boolean).length;

export function checkLayout(layout, html, textOf) {
  const problems = [], warnings = [], name = `${layout} page`;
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
  if (!decs.length && layout === 'review' && !has(html, 'asx-empty')) problems.push(`${name}: no decision (article.asx-dec) and no empty state ("Nothing needs you now")`);
  const ids = new Set();
  for (const { h, at } of decs) {
    const id = (h.match(/\bdata-asx-id="([^"]+)"/) || [])[1];
    const who = `the decision ${id || '(without data-asx-id)'}`;
    const small = html.lastIndexOf('class="asx-small"', at) > html.lastIndexOf('</section>', at);
    if (!id) problems.push(`${name}: ${who} needs data-asx-id, it is the name in the copied answers`);
    if (ids.has(id)) problems.push(`${name}: ${who} appears twice`); ids.add(id);
    if (!/<h[23]\b[^>]*class="[^"]*\basx-dec__q\b/.test(h)) problems.push(`${name}: ${who} has no question (h2 or h3 with asx-dec__q)`);
    const rec = h.match(/<p\b[^>]*class="[^"]*\basx-dec__rec\b[^"]*"[^>]*>([\s\S]*?)<\/p>/);
    if (!rec || !/<strong>[\s\S]*?\S[\s\S]*?<\/strong>/.test(rec[1])) problems.push(`${name}: ${who} has no recommendation (asx-dec__rec with a <strong>)`);
    if (!small && !/class="[^"]*\basx-dec__after\b/.test(h)) problems.push(`${name}: ${who} does not say what happens after a yes (asx-dec__after)`);
    const sets = [...h.matchAll(/<div\b[^>]*class="[^"]*\basx-compare__set\b[^"]*"[^>]*>([\s\S]*?)<\/div>/g)];
    for (const s of sets) if (!/\bis-before\b/.test(s[1]) || !/\bis-after\b/.test(s[1])) problems.push(`${name}: ${who} has a comparison without both is-before and is-after`);
    if (!small && layout === 'review' && !sets.length && !/data-asx-visual="none"/.test(h)) warnings.push(`${who} shows no before and after; add them, or write data-asx-visual="none" when nothing looks different`);
    if (/\basx-path\b|<pre\b/.test(h)) warnings.push(`${who} holds a file path or a command; move it to the part behind the review, and use a link or a button here`);
    for (const i of h.matchAll(/<img\b[^>]*>/g)) if (!/\bwidth="\d+"/.test(i[0]) || !/\bheight="\d+"/.test(i[0]) || !/\balt="[^"]+"/.test(i[0])) problems.push(`${name}: a picture in ${who} needs width, height and alt`);
  }
  const lastDec = decs.length ? decs[decs.length - 1].at : -1;
  if (layout === 'review') {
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
