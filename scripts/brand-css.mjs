// Writes brand/brand.css from brand/brand.json (the one place colours, fonts and shape live).
// Variable names are Gloop's design-system tokens (--accent, --ink, --paper ...). `--check` fails if stale.
import { readFileSync, writeFileSync } from 'node:fs';
const b = JSON.parse(readFileSync(new URL('../brand/brand.json', import.meta.url)));
const vars = (o, pad = '  ') => Object.entries(o).map(([k, v]) => `${pad}--${k}: ${v};`).join('\n');
const css = `/* Generated from brand.json by scripts/brand-css.mjs. Do not edit by hand. */
:root {
${vars(b.colors.light)}
${vars(b.fonts)}
${vars(b.shape)}
  color-scheme: light;
}
/* Dark values apply only where a page opts in with data-theme="dark". */
:root[data-theme="dark"] {
${vars(b.colors.dark)}
  color-scheme: dark;
}
`;
const out = new URL('../brand/brand.css', import.meta.url);
if (process.argv.includes('--check')) {
  if (readFileSync(out, 'utf8') !== css) { console.error('brand.css is stale: run npm run brand'); process.exit(1); }
  console.log('brand.css up to date');
} else writeFileSync(out, css);
