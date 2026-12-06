// Translation check. Chalane ka tarika (project folder me):
//   node scripts/check-i18n.mjs                 -> har language me kya baaki hai
//   node scripts/check-i18n.mjs --write mr      -> scripts/missing-mr.json banata hai (sirf baaki text, English ke saath),
//                                                  jise kisi bhi translator/AI ko de sakte hain
// Master list: scripts/i18n-master-en.json  { "<app ki chaabi>": "<English text>" }
// Invoice ke text (GST invoice, bill, PDF) jaan-boojhkar English me rakhe gaye hain, unhe baaki na maanein.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'lib', 'i18n');
const master = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'i18n-master-en.json'), 'utf8'));

// package.json me "type":"module" nahi hai, isliye dictionary file ko seedha import nahi kar sakte; text se object banate hain
function loadDict(file) {
  const src = fs.readFileSync(file, 'utf8');
  const name = (src.match(/const\s+(\w+)\s*=/) || [])[1];
  const body = src.replace(/export\s+default\s+[^;\n]*;?/g, '');
  return new Function(`${body}\nreturn ${name};`)();
}

const placeholders = (s) => (String(s).match(/\{\d+\}/g) || []).sort().join(',');
const files = fs.readdirSync(dir).filter((f) => /^[a-z]{2,3}\.js$/.test(f) && f !== 'en.js');
const writeIdx = process.argv.indexOf('--write');
const writeCode = writeIdx > -1 ? process.argv[writeIdx + 1] : null;
const keys = Object.keys(master);

console.log(`Master list: ${keys.length} text\n`);
for (const f of files) {
  const code = f.replace('.js', '');
  const dict = loadDict(path.join(dir, f));
  const missing = keys.filter((k) => !Object.prototype.hasOwnProperty.call(dict, k));
  const bad = keys.filter((k) => dict[k] !== undefined && placeholders(dict[k]) !== placeholders(k));
  const stale = Object.keys(dict).filter((k) => !(k in master));
  console.log(`${code}: ${keys.length - missing.length}/${keys.length} translated, ${missing.length} baaki, ${bad.length} placeholder galat, ${stale.length} purane/extra`);
  if (bad.length) bad.slice(0, 10).forEach((k) => console.log(`   placeholder mismatch: ${JSON.stringify(k)}`));
  if (writeCode === code) {
    const out = Object.fromEntries(missing.map((k) => [k, master[k]]));
    const target = path.join(root, 'scripts', `missing-${code}.json`);
    fs.writeFileSync(target, JSON.stringify(out, null, 1));
    console.log(`   -> ${path.relative(root, target)} likha (${missing.length} text)`);
  }
}
if (!files.length) console.log('Abhi sirf English hai. Nayi language file banakar chalayein.');
