// layout-tokens.mjs: the few extra tokens the review and report layouts need, worked out from a theme file at build time.
// Used by build-page.mjs only for a page with data-asx-layout="review" or "report", so every other page builds as before.
//   --asx-l0  the page          always the darker of the theme's two grounds
//   --asx-l1  a card            always the lighter one, so a card never looks like a hole in dark mode
//   --asx-l2  the thing to look at (the answer bar): the page tone inside a light card, the quiet fill inside a dark one
//   --asx-you / --asx-on-you    the one strong "needs you" fill and the text on it, the same in light and dark
//   --asx-btn-radius            the theme's button shape, when it has one
// It returns { css, problems }: a problem is a text or control pair under its WCAG limit on these layers.

const toRgb = (h) => { let s = h.replace('#', ''); if (s.length === 3) s = [...s].map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16)); };
const lum = (h) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; const [r, g, b] = toRgb(h).map(f); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

export function layoutTokens(theme) {
  const slug = (theme.match(/data-astryx-theme="([^"]+)"/) || [])[1];
  const block = (re) => { const m = theme.match(re); return m ? Object.fromEntries([...m[1].matchAll(/(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()])) : null; };
  const light = block(/^:root\[data-astryx-theme="[^"]+"\]\s*\{([\s\S]*?)\n\}/m);
  const darkOnly = block(/^:root\[data-theme="dark"\]\[data-astryx-theme="[^"]+"\]\s*\{([\s\S]*?)\n\}/m);
  if (!light) return { css: '', problems: [`layout tokens: the theme ${slug} has no light block`] };
  const dark = darkOnly ? { ...light, ...darkOnly } : null;
  const problems = [];
  const you = (dark || light)['--page-status-you-text'];
  const inks = [light['--color-text-primary'], '#FFFFFF'].sort((a, b) => ratio(b, you) - ratio(a, you));
  if (ratio(inks[0], you) < 4.5) problems.push(`layout tokens (${slug}): the text on the "needs you" fill is ${ratio(inks[0], you).toFixed(2)}:1, it needs 4.5:1`);
  const layers = (t, isDark) => {
    const names = ['--page-ground', '--color-background-surface'].sort((a, b) => lum(t[a]) - lum(t[b]));
    return { l0: names[0], l1: names[1], l2: isDark ? '--page-quiet' : names[0] };
  };
  const check = (mode, t, l) => {
    for (const [k, name] of Object.entries(l)) {
      for (const ink of ['--color-text-primary', '--page-text-secondary', '--page-accent-text', '--page-status-you-text', '--page-status-done-text']) {
        const r = ratio(t[ink], t[name]);
        if (r < 4.5) problems.push(`layout tokens (${slug}, ${mode}): ${ink} on layer ${k} is ${r.toFixed(2)}:1, it needs 4.5:1`);
      }
      const b = ratio(t['--page-control-border'], t[name]);
      if (b < 3) problems.push(`layout tokens (${slug}, ${mode}): the control border on layer ${k} is ${b.toFixed(2)}:1, it needs 3:1`);
    }
  };
  const L = layers(light, false), D = dark ? layers(dark, true) : null;
  check('light', light, L); if (D) check('dark', dark, D);
  const lines = (l) => `--asx-l0: var(${l.l0}); --asx-l1: var(${l.l1}); --asx-l2: var(${l.l2});`;
  const s = `[data-astryx-theme="${slug}"]`;
  let css = `/* layout tokens, worked out from the theme "${slug}" by layouts/layout-tokens.mjs */\n:root${s} { ${lines(L)} --asx-you: ${you}; --asx-on-you: ${inks[0]}; --asx-btn-radius: ${light['--page-button-radius'] ? 'var(--page-button-radius)' : 'var(--radius-element)'}; }`;
  if (D) css += `\n@media (prefers-color-scheme: dark) { :root:not([data-theme="light"])${s} { ${lines(D)} } }\n:root[data-theme="dark"]${s} { ${lines(D)} }`;
  return { css, problems, slug };
}
