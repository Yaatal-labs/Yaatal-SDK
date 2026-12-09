// Writes brand/brand.css from brand/brand.json (the one place colours/fonts live). `--check` fails if out of date.
import { readFileSync, writeFileSync } from 'node:fs';
const b = JSON.parse(readFileSync(new URL('../brand/brand.json', import.meta.url)));
const vars = (o) => Object.entries(o).map(([k, v]) => `  --brand-${k}: ${v};`).join('\n');
const dark = vars(b.colors.dark).replace(/\n/g, '\n  ');
const css = `/* Generated from brand.json by scripts/brand-css.mjs. Do not edit by hand. */
:root {
${vars(b.colors.light)}
  --brand-font-sans: ${b.fonts.sans};
  --brand-font-mono: ${b.fonts.mono};
  color-scheme: light;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
  ${dark}
    color-scheme: dark;
  }
}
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
