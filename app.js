'use strict';
/* JuRuski: Russian word log. Build 1.9 */

const BUILD = '1.9';
const KEY = 'juruski.v1';
const ACUTE = '\u0301', GRAVE = '\u0300';
const CYR = /[\u0400-\u04FF]/;
const VOW = 'аеёиоуыэюя';
const $ = id => document.getElementById(id);

/* =========================================================
   STORAGE
   ========================================================= */
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(KEY));
    if (d && Array.isArray(d.words)) return d;
  } catch (e) { /* fall through */ }
  return { v: 1, seq: 0, words: [] };
}
let db = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch (e) { toast('STORAGE ERROR'); }
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

const byId = id => db.words.find(w => w.id === id);
const plain = s => (s || '').replace(/[\u0300\u0301]/g, '').replace(/ѐ/g, 'е').replace(/ѝ/g, 'и').toLowerCase().trim();
const loose = s => plain(s).replace(/ё/g, 'е');
const pad = n => String(n).padStart(3, '0');

/* =========================================================
   PHONETICS
   Rule-based English-friendly spelling of Russian, using the
   stress mark. Stressed syllable in capitals.
   ========================================================= */
const EXC = {
  'что': 'shto', 'чтобы': 'SHTO-bi', 'ничего': 'ni-chi-VO', 'сегодня': 'si-VOD-nya',
  'конечно': 'ka-NYESH-na', 'скучно': 'SKOOSH-na', 'здравствуйте': 'ZDRAST-vooy-tye',
  'здравствуй': 'ZDRAST-vooy', 'пожалуйста': 'pa-ZHAL-sta', 'его': 'yi-VO',
  'сейчас': 'si-CHAS', 'солнце': 'SON-tse', 'чувство': 'CHOOST-va', 'лёгкий': 'LYOKH-kiy',
  'мягкий': 'MYAKH-kiy', 'бог': 'bokh', 'счёт': 'shchot'
};
const NO_OGO = new Set(['много', 'немного', 'строго', 'дорого', 'недорого', 'убого', 'полого', 'отлого', 'изного']);
const CLITIC = new Set(['в','во','на','до','по','за','из','от','об','о','обо','не','ни','и','а','но','же','ли','бы','с','со','к','ко','у','под','над','при','про','без','для']);
const CONS = { б:'b', в:'v', г:'g', д:'d', ж:'zh', з:'z', к:'k', л:'l', м:'m', н:'n', п:'p', р:'r', с:'s', т:'t', ф:'f', х:'kh', ц:'ts', ч:'ch', ш:'sh', щ:'shch', й:'y' };
const VOICED = 'бвгджз', VLESS = 'пфктшсчцхщ';
const DEV = { б:'п', в:'ф', г:'к', д:'т', ж:'ш', з:'с' };
const VOI = { п:'б', ф:'в', к:'г', т:'д', ш:'ж', с:'з' };
const isV = c => VOW.includes(c);
const isSign = c => c === 'ь' || c === 'ъ';

function phon(raw) {
  if (!raw) return '';
  const s = raw.toLowerCase().replace(/ѐ/g, 'е' + GRAVE).replace(/ѝ/g, 'и' + GRAVE).trim();
  const words = s.split(/\s+/).filter(Boolean);
  const anyMarked = words.some(w => /[\u0301ё]/.test(w));
  return words.map(w => w.split('-').filter(Boolean)
    .map(p => phonWord(p, anyMarked && words.length > 1)).join(' ')).join(' ');
}

function phonWord(w, inPhrase) {
  // tokens with stress flags
  let t = [];
  for (const ch of w) {
    if (ch === ACUTE) { if (t.length) t[t.length - 1].st = 1; continue; }
    if (ch === GRAVE) { if (t.length && !t[t.length - 1].st) t[t.length - 1].st = 2; continue; }
    if (CYR.test(ch)) t.push({ c: ch, st: 0 });
  }
  if (!t.length) return '';
  const pl = t.map(x => x.c).join('');
  if (EXC[pl]) return EXC[pl];

  // sound changes that the spelling hides
  const str = () => t.map(x => x.c).join('');
  const rep = (from, to) => { // replace letter sequence, keep stress flags by position where possible
    let i = str().indexOf(from);
    while (i >= 0) {
      const old = t.slice(i, i + from.length);
      const neu = [...to].map((c, k) => ({ c, st: (old.find(o => o.c === c && isV(c)) || {}).st || 0 }));
      t.splice(i, from.length, ...neu);
      i = str().indexOf(from, i + to.length);
    }
  };
  if (/ть?ся$/.test(str())) { const n = str().endsWith('ться') ? 4 : 3; t.splice(t.length - n, n, { c: 'ц', st: 0 }, { c: 'а', st: 0 }); }
  rep('вств', 'ств'); rep('стн', 'сн'); rep('здн', 'зн'); rep('лнц', 'нц'); rep('рдц', 'рц');
  rep('сч', 'щ'); rep('зч', 'щ');
  if (/[ое]го$/.test(str()) && t.length > 3 && !NO_OGO.has(pl)) t[t.length - 2].c = 'в';
  if (pl === 'его' || pl === 'него' || pl === 'кого' || pl === 'того' || pl === 'сего') t[t.length - 2].c = 'в';

  const vi = t.map((x, i) => isV(x.c) ? i : -1).filter(i => i >= 0);
  if (!vi.length) return t.map(x => CONS[x.c] || '').join('');   // в, к, с on their own
  // which vowel carries the main stress
  let stressed = t.findIndex(x => x.st === 1);
  if (stressed < 0) stressed = t.findIndex(x => x.c === 'ё');
  if (stressed < 0 && vi.length === 1 && !(inPhrase && CLITIC.has(pl))) stressed = vi[0];
  const known = stressed >= 0 || (inPhrase && vi.length <= 1);

  // voicing: final devoicing and assimilation (right to left)
  const nextReal = i => { for (let k = i + 1; k < t.length; k++) if (!isSign(t[k].c)) return t[k].c; return null; };
  for (let i = t.length - 1; i >= 0; i--) {
    const c = t[i].c, n = nextReal(i);
    if (VOICED.includes(c) && (n === null || VLESS.includes(n))) t[i].c = DEV[c];
    else if (VOI[c] && n && VOICED.includes(n) && n !== 'в') t[i].c = VOI[c];
  }

  // syllables: index where each syllable starts
  const starts = [0];
  for (let a = 0; a < vi.length - 1; a++) {
    const i = vi[a], j = vi[a + 1], n = j - i - 1;
    let k;
    if (n <= 1) k = i + 1;
    else if (isSign(t[j - 1].c)) k = j - 2;          // consonant + soft sign goes with next
    else if (isSign(t[i + 2].c)) k = i + 3;          // keep soft sign with its consonant
    else if (n === 2 && 'рл'.includes(t[i + 2].c) && !'рлмнй'.includes(t[i + 1].c)) k = i + 1; // у-тро, до-бро
    else if (n >= 3 && 'рл'.includes(t[j - 1].c) && !'рлмнй'.includes(t[j - 2].c)) k = j - 2; // сес-тра
    else if (n >= 3) k = j - 1;                       // дейст-ви
    else k = i + 2;                                   // first consonant stays behind
    starts.push(Math.max(k, i + 1));
  }

  const softAfter = c => !'жшцчщ'.includes(c);
  const out = t.map((x, i) => {
    const c = x.c, prev = i > 0 ? t[i - 1].c : null;
    if (CONS[c]) return (prev === c && c !== 'й') ? '' : CONS[c];   // double letters read as one
    if (c === 'ъ') return '';
    if (c === 'ь') return (i + 1 < t.length && isV(t[i + 1].c)) ? '' : "'";
    const iot = prev === null || isV(prev) || isSign(prev);       // е ё ю я sound with a y
    const str = !known || i === stressed || x.st > 0 || c === 'ё';
    const last = i === t.length - 1;
    switch (c) {
      case 'а': return (!str && (prev === 'ч' || prev === 'щ')) ? 'i' : 'a';
      case 'о': return str ? 'o' : 'a';
      case 'у': return 'oo';
      case 'ы': return str ? 'ih' : 'i';
      case 'и': return str ? 'ee' : 'i';
      case 'э': return 'e';
      case 'ё': return iot ? 'yo' : (softAfter(prev) ? 'yo' : 'o');
      case 'ю': return iot ? 'yu' : (softAfter(prev) ? 'yu' : 'oo');
      case 'е':
        if (str) return iot ? 'ye' : (softAfter(prev) ? 'ye' : 'e');
        if (iot) return last ? 'ye' : 'yi';
        if (!softAfter(prev)) return last ? 'e' : 'i';
        return last ? 'ye' : 'i';
      case 'я':
        if (str) return iot ? 'ya' : ((prev === 'ч' || prev === 'щ') ? 'a' : 'ya');
        if (iot) return last ? 'ya' : 'yi';
        if (prev === 'ч' || prev === 'щ') return last ? 'a' : 'i';
        return last ? 'ya' : 'i';
    }
    return '';
  });

  const syl = starts.map((s, k) => {
    const e = k + 1 < starts.length ? starts[k + 1] : t.length;
    let p = out.slice(s, e).join('');
    const hasStress = stressed >= s && stressed < e;
    if (hasStress && vi.length > 1) p = p.toUpperCase();
    return p;
  });
  return syl.join('-');
}

/* phonetic string to HTML with stressed syllable highlighted */
function phonHTML(p, tag = 'b') {
  return esc(p).split(/([ -])/).map(seg =>
    (/[A-Z]/.test(seg) && seg === seg.toUpperCase()) ? `<${tag}${tag === 'span' ? ' class="st"' : ''}>${seg}</${tag}>` : seg
  ).join('');
}
const hasStressMark = s => /[\u0301ё]/.test(s || '');
const vowelCount = s => [...plain(s)].filter(isV).length;

/* =========================================================
   WIKTIONARY LOOKUP
   ========================================================= */
const API = 'https://en.wiktionary.org/w/api.php?action=parse&format=json&formatversion=2&origin=*&redirects=1&prop=text&disableeditsection=1&disablelimitreport=1&page=';

async function wikiParse(title) {
  const r = await fetch(API + encodeURIComponent(title), { cache: 'no-store' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = await r.json();
  if (j.error) {
    if (j.error.code === 'missingtitle' || j.error.code === 'invalidtitle') return null;
    throw new Error(j.error.code || 'API error');
  }
  return { title: j.parse.title, html: j.parse.text };
}

const POS_RE = /^(noun|proper noun|verb|adjective|adverb|pronoun|preposition|conjunction|particle|interjection|numeral|determiner|participle|predicative|phrase|prepositional phrase|proverb|idiom|letter|prefix|suffix|abbreviation|contraction|article|postposition|initialism|acronym)\b/i;
const STOP_RE = /^(etymology|pronunciation|alternative forms|references|further reading|anagrams|see also|descendants)/i;

function headingLevel(n) {
  if (!n || !n.tagName) return 0;
  const m = /^H([1-6])$/.exec(n.tagName);
  if (m) return +m[1];
  if (n.classList && n.classList.contains('mw-heading')) {
    const h = n.querySelector('h1,h2,h3,h4,h5,h6');
    if (h) return +h.tagName[1];
  }
  return 0;
}
const headingText = n => ((n.querySelector && n.querySelector('h1,h2,h3,h4,h5,h6')) || n).textContent.replace(/\[edit\]/g, '').trim();

function flatten(el, out = []) {
  for (const c of el.children) {
    if (c.tagName === 'SECTION') flatten(c, out); else out.push(c);
  }
  return out;
}

const russianBlocks = doc => langBlocks(doc, 'Russian');
function langBlocks(doc, lang) {
  const root = doc.querySelector('.mw-parser-output') || doc.body;
  const anchor = root.querySelector('h2#' + lang) || (root.querySelector('#' + lang) && root.querySelector('#' + lang).closest('h2'));
  if (!anchor) return null;
  const sec = anchor.closest('section');
  if (sec && sec.contains(anchor) && headingLevel(anchor) === 2 && root.contains(sec)) {
    // Parsoid-style output: everything for Russian sits in one <section>
    return flatten(sec).filter(n => !n.contains(anchor));
  }
  let start = anchor;
  if (start.parentElement && start.parentElement.classList.contains('mw-heading')) start = start.parentElement;
  while (start.parentElement && start.parentElement !== root) start = start.parentElement;
  const list = [];
  for (let n = start.nextElementSibling; n; n = n.nextElementSibling) {
    if (headingLevel(n) === 2) break;
    if (n.tagName === 'HR') break;
    list.push(n);
  }
  return list;
}

const GENDER = { m: 'masculine', f: 'feminine', n: 'neuter', anim: 'animate', inan: 'inanimate', pl: 'plural', impf: 'imperfective', pf: 'perfective', 'm pl': 'masculine plural', 'f pl': 'feminine plural' };

function cleanForm(s) {
  return s.replace(/[^\u0400-\u04FF\u0300\u0301\s-]/g, '').replace(/\s+/g, ' ').replace(/^-+|-+$/g, '').trim();
}
function cleanLabel(s) {
  return s.replace(/\([^)]*[\u0400-\u04FF][^)]*\)/g, '').replace(/[*¹²³⁴⁵⁶⁷⁸⁹⁰]+/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
}
function ruTop(el) {
  return [...el.querySelectorAll('[lang="ru"]')].filter(e => {
    const p = e.parentElement && e.parentElement.closest('[lang="ru"]');
    return !p || !el.contains(p);
  });
}
function extractForms(cell) {
  const c = cell.cloneNode(true);
  c.querySelectorAll('sup, .tr, .Latn, [lang$="-Latn"], style, .reference').forEach(e => e.remove());
  let parts = ruTop(c).flatMap(e => e.textContent.split(/[,;\/]/));
  if (!parts.length) parts = c.textContent.split(/[,;\/\n]|\bor\b/);
  const out = parts.map(cleanForm).filter(s => CYR.test(s));
  return [...new Set(out)];
}

function parseTable(table) {
  const rows = [...table.rows];
  const grid = [];
  rows.forEach((tr, r) => {
    grid[r] = grid[r] || [];
    let c = 0;
    for (const cell of tr.cells) {
      while (grid[r][c]) c++;
      const rs = Math.max(1, cell.rowSpan || 1), cs = Math.max(1, cell.colSpan || 1);
      for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) {
        grid[r + i] = grid[r + i] || [];
        grid[r + i][c + j] = cell;
      }
      c += cs;
    }
  });
  const isHdr = r => grid[r] && grid[r].length && grid[r].every(cell => cell && cell.tagName === 'TH');
  const txt = cell => cleanLabel(cell.textContent);
  const seen = new Set(), out = [];
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r] || [];
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (!cell || cell.tagName !== 'TD' || seen.has(cell)) continue;
      seen.add(cell);
      const R = [], C = [];
      for (let i = r; i < grid.length && grid[i] && grid[i][c] === cell; i++) R.push(i);
      for (let j = c; j < row.length && row[j] === cell; j++) C.push(j);
      // row headers common to every spanned row
      const rh = R.map(i => {
        const s = [];
        for (let j = 0; j < c; j++) { const h = grid[i][j]; if (h && h.tagName === 'TH' && !s.includes(h)) s.push(h); }
        return s.map(txt).filter(Boolean);
      });
      const rowHdr = rh[0].filter(x => rh.every(a => a.includes(x)));
      // nearest block of header rows above
      let h = r - 1; while (h >= 0 && !isHdr(h)) h--;
      const block = []; while (h >= 0 && isHdr(h)) { block.unshift(h); h--; }
      const ch = C.map(j => {
        const s = [];
        for (const b of block) { const hc = grid[b][j]; if (hc && !s.includes(hc)) s.push(hc); }
        return s.map(txt).filter(Boolean);
      });
      const colHdr = ch.length ? ch[0].filter(x => ch.every(a => a.includes(x))) : [];
      let section = '';
      if (block.length && C[0] > 0) {
        const s0 = grid[block[block.length - 1]][0];
        if (s0 && s0.tagName === 'TH') section = txt(s0);
      }
      const parts = [];
      for (const p of [section, ...rowHdr, ...colHdr]) if (p && !parts.includes(p)) parts.push(p);
      const forms = extractForms(cell);
      if (forms.length) out.push({ label: parts.join(' · '), forms });
    }
  }
  return out;
}

function looksInfl(t) {
  if (!t) return false;
  if (t.classList.contains('inflection-table')) return true;
  const s = t.textContent;
  return CYR.test(s) && /nominative|infinitive|present tense|past tense|masculine|singular/i.test(s);
}

function parseEntry(nodes) {
  let hw = null, hwBlock = null;
  for (const n of nodes) {
    const s = n.matches('strong.headword') ? n : n.querySelector('strong.headword');
    if (s) { hw = s; hwBlock = n; break; }
  }
  if (!hw) return null;
  const head = cleanForm(hw.textContent);
  const line = hw.closest('.headword-line') || hw.parentElement;

  // gender / aspect
  const gEl = line.querySelector('.gender');
  const gender = gEl ? [...gEl.querySelectorAll('abbr')].map(a => GENDER[a.textContent.trim()] || (a.title || a.textContent).replace(/ gender$/, '').trim()).filter(Boolean) : [];
  if (gEl && !gender.length) gEl.textContent.trim().split(/\s+/).forEach(g => gender.push(GENDER[g] || g));

  // forms named in the headword line (genitive, plural, feminine counterpart, aspect partner...)
  const extra = [], notes = [];
  let label = '', had = true;
  const walker = line.ownerDocument.createTreeWalker(line, NodeFilter.SHOW_ELEMENT);
  for (let el = walker.nextNode(); el; el = walker.nextNode()) {
    if (el === hw || hw.contains(el) || (gEl && gEl.contains(el))) continue;
    if (el.closest('.headword-tr, [lang$="-Latn"]')) continue;
    if (el.tagName === 'I' && !el.getAttribute('lang') && !el.closest('[lang="ru"]')) {
      const t = el.textContent.trim().toLowerCase();
      if (!t || t === 'or') continue;
      if (!had && label) notes.push(label);
      label = t; had = false; continue;
    }
    if ((el.tagName === 'B' || el.tagName === 'STRONG') && (el.getAttribute('lang') === 'ru' || el.querySelector('[lang="ru"]'))) {
      const forms = extractForms(el);
      if (!forms.length) continue;
      const last = extra[extra.length - 1];
      if (last && last.label === label) forms.forEach(f => last.forms.includes(f) || last.forms.push(f));
      else extra.push({ label: label || 'form', forms });
      had = true;
    }
  }
  if (!had && label) notes.push(label);

  // definitions
  const idx = nodes.indexOf(hwBlock);
  let ol = hwBlock.querySelector('ol');
  for (let k = idx + 1; !ol && k < nodes.length; k++) {
    if (headingLevel(nodes[k])) break;
    if (nodes[k].tagName === 'OL') ol = nodes[k];
  }
  const defs = [];
  if (ol) {
    for (const li of ol.children) {
      if (li.tagName !== 'LI') continue;
      const c = li.cloneNode(true);
      c.querySelectorAll('ul, ol, dl, sup, style, .nyms-toggle, .HQToggle, .maintenance-line, .citation-whole, .h-usage-example, .e-example, .wiki-quote, .nyms').forEach(e => e.remove());
      const text = c.textContent.replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const d = { t: text };
      const ex = [];
      li.querySelectorAll('.h-usage-example').forEach(u => {
        const r = u.querySelector('.e-example') || u.querySelector('[lang="ru"]');
        const en = u.querySelector('.e-translation');
        if (r && ex.length < 3) ex.push({ ru: r.textContent.replace(/\s+/g, ' ').trim(), en: en ? en.textContent.replace(/\s+/g, ' ').trim() : '' });
      });
      if (ex.length) d.ex = ex;
      const fo = li.querySelector('.form-of-definition');
      if (fo) {
        const link = fo.querySelector('.form-of-definition-link [lang="ru"], .form-of-definition-link a, [lang="ru"]');
        if (link) {
          const lemma = cleanForm(link.textContent);
          let lab = fo.textContent.split(link.textContent)[0].replace(/\s+of\s*$/i, '').replace(/\s+/g, ' ').trim();
          const sub = [...li.querySelectorAll(':scope > ol > li')].map(x => x.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean);
          if (sub.length) lab = sub.join(' / ');
          if (lemma) d.formOf = { lemma, label: lab.toLowerCase() };
        }
      } else {
        const m = /^(.*\b(?:singular|plural|form|spelling|participle|tense|imperative|comparative|superlative|diminutive|of))\s+of\s+(\S+)/i.exec(text);
        const a = li.querySelector('a[href*="#Russian"]');
        if (m && a && CYR.test(m[2])) d.formOf = { lemma: cleanForm(a.textContent) || cleanForm(m[2]), label: m[1].toLowerCase() };
      }
      defs.push(d);
    }
  }

  // inflection table for this entry
  let all = [];
  for (let k = idx; k < nodes.length; k++) {
    const n = nodes[k];
    const t = n.tagName === 'TABLE' ? n : (n.querySelector('table.inflection-table') || n.querySelector('.NavFrame table') || n.querySelector('table'));
    if (t && looksInfl(t)) { all = parseTable(t); break; }
  }
  // related words: synonyms, related and derived terms
  const rel = [];
  const addRel = (el, k) => { const x = cleanForm(el.textContent); if (x && x !== cleanForm(head) && !rel.some(r => r.w === x)) rel.push({ w: x, k }); };
  if (ol) ol.querySelectorAll('.nyms [lang="ru"], .synonym [lang="ru"]').forEach(el => addRel(el, 'synonyms'));
  let kind = null;
  for (const n of nodes) {
    if (headingLevel(n)) { const t = headingText(n).toLowerCase(); const m = /^(synonyms|related terms|derived terms|coordinate terms)/.exec(t); kind = m ? m[1].split(' ')[0] : null; continue; }
    if (kind) ruTop(n).forEach(el => addRel(el, kind));
  }
  return { head, gender, notes, extra, defs, all, rel: rel.slice(0, 40) };
}

function parseRussian(html) {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html');
  const blocks = russianBlocks(doc);
  if (!blocks) return null;
  const groups = [];
  let cur = null;
  for (const n of blocks) {
    const lvl = headingLevel(n);
    if (lvl) {
      const t = headingText(n);
      if (POS_RE.test(t)) { cur = { pos: t.replace(/\s*\d+$/, ''), nodes: [] }; groups.push(cur); }
      else if (STOP_RE.test(t)) cur = null;
      else if (cur) cur.nodes.push(n);
      continue;
    }
    if (cur) cur.nodes.push(n);
  }
  const entries = [];
  for (const g of groups) {
    const e = parseEntry(g.nodes);
    if (e) { e.pos = g.pos.toLowerCase(); entries.push(e); }
  }
  if (!entries.length) return null;
  return { head: entries[0].head, entries };
}

async function lookup(word) {
  const base = word.replace(/[\u0300\u0301]/g, '').replace(/\s+/g, ' ').trim();
  const cands = [...new Set([base.toLowerCase(), base, base.charAt(0).toUpperCase() + base.slice(1).toLowerCase()])];
  let p = null, src = '';
  for (const c of cands) {          // most words are lower case; names like Москва are not
    const r = await wikiParse(c);
    if (!r) continue;
    p = parseRussian(r.html);
    if (p) { src = r.title; break; }
  }
  if (!p) return { status: 'none' };
  // typed an inflected form? use the dictionary form instead
  const onlyFormOf = p.entries.every(e => e.defs.length && e.defs.every(d => d.formOf) && !e.all.length);
  if (onlyFormOf) {
    const fo = p.entries[0].defs[0].formOf;
    try {
      const r2 = await wikiParse(plain(fo.lemma));
      const p2 = r2 && parseRussian(r2.html);
      if (p2) { p2.from = { form: p.head || word, label: fo.label }; p = p2; src = r2.title; }
    } catch (e) { /* keep the form-of entry */ }
  }
  // entries that only say "form of X" (e.g. прости́ as a verb form): fetch X's meaning too
  for (const e of p.entries) {
    if (!isFormOnly(e)) continue;
    const fo = e.defs[0].formOf;
    try {
      const r3 = await wikiParse(plain(fo.lemma));
      const p3 = r3 && parseRussian(r3.html);
      const d3 = p3 && p3.entries.flatMap(x => x.defs).find(d => !d.formOf);
      if (d3) e.lemmaGloss = d3.t;
    } catch (err) { /* meaning of the base word stays empty */ }
  }
  return { status: 'ok', src, ...p };
}

/* phrases: try the whole phrase, then look up each word */
const short = t => (t || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').replace(/^[\s,;:.]+/, '').split(/[;,]/)[0].trim();
async function lookupWord(core) {
  const cands = [...new Set([core.toLowerCase(), core, core.charAt(0).toUpperCase() + core.slice(1).toLowerCase()])];
  let p = null;
  for (const c of cands) {
    const r = await wikiParse(c);
    if (!r) continue;
    p = parseRussian(r.html);
    if (p) break;
  }
  if (!p) return { found: false };
  const e = p.entries[0];
  const out = { found: true, head: p.head, pos: e.pos };
  const real = e.defs.find(d => !d.formOf);
  if (real) { out.gloss = short(real.t); return out; }
  const fo = e.defs[0] && e.defs[0].formOf;
  if (fo) {
    out.formLabel = fo.label; out.lemma = fo.lemma;
    try {
      const r2 = await wikiParse(plain(fo.lemma));
      const p2 = r2 && parseRussian(r2.html);
      const d2 = p2 && p2.entries[0].defs.find(d => !d.formOf);
      if (d2) { out.gloss = short(d2.t); out.pos = p2.entries[0].pos; }
    } catch (err) { /* gloss stays empty */ }
  }
  return out;
}
async function lookupPhrase(text) {
  const whole = await lookup(text);
  const parts = [];
  for (const tok of text.trim().split(/\s+/)) {
    const m = /^([^Ѐ-ӿ]*)([Ѐ-ӿ̀́-]+?)([^Ѐ-ӿ̀́]*)$/.exec(tok);
    if (!m) continue;
    const core = m[2].replace(/[̀́]/g, '');
    const part = { word: core, pre: m[1], post: m[3] };
    Object.assign(part, await lookupWord(core));
    if (!part.head) part.head = core;
    parts.push(part);
  }
  const head = parts.map(p => p.pre + p.head + p.post).join(' ');
  if (whole.status === 'ok') return { ...whole, parts };
  if (!parts.some(p => p.found)) return { status: 'none', parts, head };
  return { status: 'ok', head, entries: [], parts, src: '' };
}
const isPhrase = s => /\s/.test((s || '').trim());

/* =========================================================
   COMMON WORDS (rough order of how often they are used)
   ========================================================= */
const COMMON = `да|yes;нет|no;спаси́бо|thank you;пожа́луйста|please, you're welcome;приве́т|hi;пока́|bye;здра́вствуйте|hello (polite);до свида́ния|goodbye;извини́|sorry (casual);как дела́|how are you;хорошо́|good, well;пло́хо|badly;о́чень|very;пра́вда|truth, really;действи́тельно|really, indeed;коне́чно|of course;мо́жет быть|maybe;наве́рное|probably;то́чно|exactly;ла́дно|okay;ничего́|nothing, it's fine;не́ за что|you're welcome;я не зна́ю|I don't know;я понима́ю|I understand;я не понима́ю|I don't understand;дава́й|let's;подожди́|wait;посмотри́|look;иди́ сюда́|come here;пошли́|let's go;сейча́с|now;сего́дня|today;за́втра|tomorrow;вчера́|yesterday;всегда́|always;никогда́|never;ещё|still, more;уже́|already;то́же|too, also;сно́ва|again;пото́м|later, then;вме́сте|together;здесь|here;там|there;где|where;куда́|where to;когда́|when;почему́|why;потому́ что|because;кто|who;что|what;како́й|which, what kind;ско́лько|how much, how many;е́сли|if;и́ли|or;но|but;мно́го|a lot;ма́ло|a little, few;бы́стро|quickly;ме́дленно|slowly;хо́лодно|it's cold;жа́рко|it's hot;вку́сно|tasty;ску́чно|boring;ве́село|fun;мо́жно|may I, it's allowed;ну́жно|need to;на́до|have to;быть|to be;знать|to know;хоте́ть|to want;мочь|to be able;говори́ть|to speak;сказа́ть|to say;ду́мать|to think;ви́деть|to see;смотре́ть|to watch, to look;слу́шать|to listen;идти́|to go on foot;е́хать|to go by transport;де́лать|to do, to make;жить|to live;люби́ть|to love;рабо́тать|to work;понима́ть|to understand;есть|to eat;пить|to drink;спать|to sleep;чита́ть|to read;писа́ть|to write;ждать|to wait;помо́чь|to help;дать|to give;взять|to take;купи́ть|to buy;нра́виться|to be liked;учи́ть|to learn, to teach;игра́ть|to play;гуля́ть|to walk, to go out;устава́ть|to get tired;дом|house, home;домо́й|home (going home);рабо́та|work, job;друг|friend;челове́к|person;вре́мя|time;день|day;ночь|night;у́тро|morning;ве́чер|evening;неде́ля|week;год|year;час|hour;мину́та|minute;вода́|water;еда́|food;ко́фе|coffee;чай|tea;хлеб|bread;ма́ма|mum;па́па|dad;семья́|family;жена́|wife;муж|husband;ребёнок|child;де́ти|children;соба́ка|dog;ко́шка|cat;кни́га|book;сло́во|word;язы́к|language;го́род|city;страна́|country;у́лица|street;магази́н|shop;маши́на|car;де́ньги|money;телефо́н|phone;жизнь|life;любо́вь|love;мир|world, peace;хоро́ший|good;плохо́й|bad;большо́й|big;ма́ленький|small;но́вый|new;ста́рый|old;молодо́й|young;краси́вый|beautiful;ру́сский|Russian;англи́йский|English;рад|glad;гото́в|ready;оди́н|one;два|two;три|three;четы́ре|four;пять|five;шесть|six;семь|seven;во́семь|eight;де́вять|nine;де́сять|ten;кра́сный|red;си́ний|blue;зелёный|green;чёрный|black;бе́лый|white`.split(';').map((s, i) => { const [ru, en] = s.split('|'); return { ru, en, rank: i }; });
const commonRank = new Map(COMMON.map(c => [loose(c.ru), c.rank]));

/* =========================================================
   SUGGESTIONS (from the words you are learning now)
   ========================================================= */
function suggestionPool() {
  const have = new Set(db.words.flatMap(w => [loose(w.word), loose(w.head || '')]));
  const known = s => have.has(loose(s));
  const act = db.words.filter(w => !w.archived && w.status === 'ok');
  const rel = [], ex = [];
  for (const w of act) for (const e of (w.entries || [])) {
    (e.rel || []).forEach(r => { if (!known(r.w) && !rel.some(x => loose(x.ru) === loose(r.w))) rel.push({ ru: r.w, why: (r.k === 'synonyms' ? 'SIMILAR TO ' : 'RELATED TO ') + shownHead(w), src: w }); });
    e.defs.forEach(d => (d.ex || []).forEach(x => {
      const n = x.ru.split(/\s+/).length;
      if (x.en && n >= 2 && n <= 7 && !known(x.ru) && !ex.some(y => y.ru === x.ru)) ex.push({ ru: x.ru, en: x.en, why: 'USES ' + shownHead(w), phrase: true });
    }));
  }
  const rk = s => commonRank.has(loose(s)) ? commonRank.get(loose(s)) : 999;
  rel.sort((a, b) => rk(a.ru) - rk(b.ru));
  rel.forEach(r => { const c = COMMON.find(c => loose(c.ru) === loose(r.ru)); if (c) r.en = c.en; });
  const common = COMMON.filter(c => !known(c.ru)).map(c => ({ ru: c.ru, en: c.en, why: 'COMMON ' + (c.ru.includes(' ') ? 'PHRASE' : 'WORD') }));
  return { rel, ex, common };
}
let suggShift = 0;
function pickSuggestions() {
  const { rel, ex, common } = suggestionPool();
  const out = [];
  const take = (arr, k) => { if (arr.length) { const x = arr[k % Math.min(arr.length, 6)]; if (x && !out.some(o => o.ru === x.ru)) out.push(x); } };
  take(rel, suggShift); take(ex, suggShift); take(rel, suggShift + 1);
  let i = suggShift * 2;
  while (out.length < 3 && common.length) { take(common, i++); if (i > suggShift * 2 + 8) break; }
  return out.slice(0, 3);
}
function renderSuggestions() {
  const box = $('sugg');
  const list = pickSuggestions();
  if (!list.length) { box.innerHTML = ''; return; }
  box.innerHTML = `<div class="sl"><span>SUGGESTED FOR YOU</span><button class="chipbtn sm" id="suggMore">↻ OTHERS</button></div>` +
    list.map((s, i) => `<button class="sg" data-i="${i}"><span class="sgw" lang="ru">${headHTML(s.ru)}</span><span class="sgp">${esc(phon(s.ru))}</span>${s.en ? `<span class="sge">${esc(s.en)}</span>` : ''}<span class="sgy">${esc(s.why)}</span></button>`).join('');
  box.querySelectorAll('.sg').forEach(b => b.onclick = () => {
    const s = list[+b.dataset.i];
    addRaw(plain(s.ru), (s.phrase || isPhrase(s.ru)) ? s.en : null, s.ru);
  });
  $('suggMore').onclick = () => { suggShift++; renderSuggestions(); };
}

/* =========================================================
   ENGLISH IN, RUSSIAN OUT (Wiktionary translation tables)
   ========================================================= */
function parseTranslations(html, englishOnly) {
  const doc = new DOMParser().parseFromString('<!doctype html><body>' + html + '</body>', 'text/html');
  const scope = englishOnly ? langBlocks(doc, 'English') : [doc.body];
  if (!scope) return [];
  const out = [];
  let pos = '';
  for (const n of scope) {
    if (englishOnly && headingLevel(n)) { const t = headingText(n); if (POS_RE.test(t)) pos = t.toLowerCase(); continue; }
    const tables = n.matches('table.translations') ? [n] : [...n.querySelectorAll('table.translations')];
    for (const t of tables) {
      let gloss = t.getAttribute('data-gloss') || '';
      if (!gloss) { const nf = t.closest('.NavFrame'); const nh = nf && nf.querySelector('.NavHead'); gloss = nh ? nh.textContent : ''; }
      const li = [...t.querySelectorAll('li')].find(l => /^\s*Russian\s*:/.test(l.textContent));
      if (!li) continue;
      const opts = [];
      ruTop(li).forEach(el => { const w = cleanForm(el.textContent); if (w && !opts.includes(w)) opts.push(w); });
      if (opts.length) out.push({ pos, gloss: gloss.replace(/\s+/g, ' ').trim(), opts: opts.slice(0, 6) });
    }
  }
  return out.slice(0, 8);
}
async function enTranslations(title) {
  const r = await wikiParse(title);
  if (!r) return [];
  let senses = parseTranslations(r.html, true);
  if (!senses.length && /\/translations/.test(r.html)) {
    const r2 = await wikiParse(title + '/translations');
    if (r2) senses = parseTranslations(r2.html, false);
  }
  return senses;
}
const EN_STOP = new Set(['a', 'an', 'the', 'to', 'of', 'and', 'or', 'is', 'are', 'am', 'it', 'in', 'on', 'at', 'for', 'with', 'my', 'your', 'i', 'you', 'me', 'do', 'does']);
async function enLookup(text) {
  const q = text.trim().toLowerCase().replace(/[?!.,]+$/, '');
  const senses = await enTranslations(q);
  if (senses.length) return { exact: true, senses };
  const per = [];
  if (q.includes(' ')) for (const w of q.split(/\s+/).filter(x => !EN_STOP.has(x)).slice(0, 5)) {
    const s = await enTranslations(w);
    if (s.length) per.push({ word: w, senses: s.slice(0, 3) });
  }
  return { exact: false, per };
}
async function runEnglish(text) {
  const box = $('addRes');
  box.innerHTML = '<p class="status blink">SEARCHING TRANSLATIONS…</p>';
  try {
    const r = await enLookup(text);
    const opt = (ru, en) => `<button class="opt" data-ru="${esc(ru)}" data-en="${esc(en)}"><span class="sgw" lang="ru">${headHTML(ru)}</span><span class="sgp">${esc(phon(ru))}</span></button>`;
    const block = (s, en) => `<div class="sense"><div class="fl">${esc([s.pos, s.gloss].filter(Boolean).join(' · '))}</div>${s.opts.map(o => opt(o, en)).join('')}</div>`;
    if (r.exact) box.innerHTML = `<div class="sl"><span>TAP ONE TO ADD</span></div>` + r.senses.map(s => block(s, text)).join('');
    else if (r.per.length) box.innerHTML = `<p class="status bad">NO TRANSLATION FOR THE WHOLE PHRASE. HERE ARE THE WORDS ON THEIR OWN. TO SAVE THE PHRASE, TYPE IT IN RUSSIAN.</p>` +
      r.per.map(p => `<div class="sl"><span>${esc(p.word.toUpperCase())}</span></div>` + p.senses.map(s => block(s, p.word)).join('')).join('');
    else box.innerHTML = `<p class="status bad">NOTHING FOUND ON WIKTIONARY FOR "${esc(text.toUpperCase())}". CHECK THE SPELLING OR TRY A SIMPLER WORD.</p>`;
    box.querySelectorAll('.opt').forEach(b => b.onclick = () => addRaw(plain(b.dataset.ru), isPhrase(b.dataset.ru) ? b.dataset.en : null, b.dataset.ru));
  } catch (e) {
    box.innerHTML = `<p class="status bad">${navigator.onLine ? 'LOOKUP FAILED. TRY AGAIN.' : 'YOU ARE OFFLINE. ENGLISH SEARCH NEEDS A CONNECTION.'}</p>`;
  }
}

/* =========================================================
   QUEUE
   ========================================================= */
let busy = false;
async function runQueue() {
  if (busy) return;
  busy = true;
  try {
    for (;;) {
      if (!navigator.onLine) break;
      const w = db.words.find(x => x.status === 'pending' || (x.status === 'error' && !x._tried));
      if (!w) break;
      try {
        const res = isPhrase(w.word) ? await lookupPhrase(w.word) : await lookup(w.word);
        applyLookup(w, res);
      } catch (e) {
        w.status = 'error'; w.err = String(e.message || e); w._tried = true;
      }
      save(); renderGrid(); refreshDetail(w.id);
    }
  } finally { busy = false; }
}

function applyLookup(w, res) {
  delete w.err; delete w._tried;
  if (res.status !== 'ok') {
    w.status = 'none';
    if (res.parts) { w.parts = res.parts; w.head = res.head; }
    return;
  }
  // dictionary form already logged under another tile?
  const dupe = db.words.find(x => x !== w && x.status === 'ok' && loose(x.head) === loose(res.head));
  if (dupe && res.from) {
    db.words = db.words.filter(x => x !== w);
    toast('ALREADY LOGGED · ' + plain(shownHead(dupe)).toUpperCase());
    if (openId === w.id) { openId = dupe.id; }
    return;
  }
  w.status = 'ok';
  w.dv = 2;
  w.head = res.head;
  w.entries = res.entries;
  w.src = res.src;
  w.from = res.from || null;
  w.parts = res.parts || null;
  w.updated = Date.now();
}

/* =========================================================
   VIEW HELPERS
   ========================================================= */
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function plainForm(l) {
  l = (l || 'form').toLowerCase();
  if (/imperative/.test(l)) return /plural/.test(l) ? 'command form (polite or to several people)' : 'command form (to one person)';
  return l.replace(/\s*\b(im)?perfective\b/g, '').trim();
}
const isFormOnly = e => !!(e && e.defs.length && e.defs.every(d => d.formOf));
const realFirst = ents => [...(ents || [])].sort((a, b) => isFormOnly(a) - isFormOnly(b));
const shownHead = w => w.headEdit || w.head || w.word;
const shownPhon = w => w.phonEdit || phon(shownHead(w));
const stressKnown = w => !!w.phonEdit || hasStressMark(shownHead(w)) || vowelCount(shownHead(w)) <= 1;

function meaningShort(w) {
  if (w.meaning) return w.meaning;
  const e = realFirst(w.entries)[0];
  if (!e) return phraseGloss(w);
  if (isFormOnly(e) && e.lemmaGloss) return short(e.lemmaGloss);
  const d = e.defs.find(x => !x.formOf) || e.defs[0];
  if (!d) return '';
  const s = d.t.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').replace(/^[\s,;:.]+/, '').trim();
  return s || d.t;
}
function phraseGloss(w) {
  return (w.parts || []).filter(p => p.gloss).map(p => p.gloss).join(' + ');
}
const POS_SHORT = { noun: 'N', 'proper noun': 'PN', verb: 'V', adjective: 'ADJ', adverb: 'ADV', pronoun: 'PRON', preposition: 'PREP', conjunction: 'CONJ', particle: 'PART', interjection: 'INTJ', numeral: 'NUM', phrase: 'PHR', participle: 'PTCP', determiner: 'DET', predicative: 'PRED' };
const G_SHORT = { masculine: 'M', feminine: 'F', neuter: 'NT', imperfective: 'IMPF', perfective: 'PF' };
function flagFor(w) {
  if (w.status === 'pending') return 'SCAN';
  if (w.status === 'none') return 'MANUAL';
  if (w.status === 'error') return 'RETRY';
  const e = realFirst(w.entries)[0];
  if (!e) return w.parts ? 'PHRASE' : '';
  const p = POS_SHORT[e.pos] || e.pos.slice(0, 4).toUpperCase();
  const g = (e.gender || []).map(x => G_SHORT[x]).filter(Boolean);
  return [p, ...g].join('·');
}

function headHTML(h) {
  // wrap the stressed vowel (and its accent) so it can be highlighted
  const s = h.replace(/ѐ/g, 'е' + GRAVE).replace(/ѝ/g, 'и' + GRAVE);
  let out = '', i = 0;
  const chars = [...s];
  while (i < chars.length) {
    const ch = chars[i], nx = chars[i + 1];
    if (nx === ACUTE) { out += `<span class="sv">${esc(ch)}${ACUTE}</span>`; i += 2; continue; }
    if (ch === 'ё' || ch === 'Ё') { out += `<span class="sv">${esc(ch)}</span>`; i++; continue; }
    out += esc(ch); i++;
  }
  return out;
}

const PRON = { '1st singular': 'I', '2nd singular': 'you', '3rd singular': 'he / she / it', '1st plural': 'we', '2nd plural': 'you, pl.', '3rd plural': 'they' };
function niceLabel(l) {
  let s = l;
  if (/masculine|feminine|neuter/.test(s)) s = s.replace(/ · singular\b|\bsingular · /, '');
  s = s.replace(/\b(present|past|future) tense\b/, '$1');
  for (const k in PRON) if (s.includes(k)) { s = s.replace(k, `${k} (${PRON[k]})`); break; }
  return s;
}
const G_ORDER = ['masculine', 'feminine', 'neuter', 'plural'];
const gRank = l => { const i = G_ORDER.findIndex(g => l.includes(g)); return i < 0 ? 9 : i; };
const byGender = (a, b) => gRank(a.label) - gRank(b.label);

function keyForms(e) {
  const out = [], seen = new Set();
  const add = f => { const k = f.label + '|' + f.forms.join(','); if (!seen.has(k) && f.forms.length) { seen.add(k); out.push(f); } };
  (e.extra || []).forEach(add);
  const all = e.all || [], pos = e.pos || '';
  if (/adjective|participle|pronoun|determiner|numeral/.test(pos)) {
    all.filter(f => /^nominative/.test(f.label)).sort(byGender).forEach(add);
  } else if (/verb/.test(pos)) {
    const hasPres = all.some(f => /present/.test(f.label) && /1st singular/.test(f.label));
    all.filter(f => /(1st singular|2nd singular|3rd plural)/.test(f.label) && !/participle/.test(f.label) && (hasPres ? /present/.test(f.label) : /future/.test(f.label))).forEach(add);
    all.filter(f => /past/.test(f.label) && /(masculine|feminine|neuter|plural)/.test(f.label) && !/particip|adverbial|active|passive/.test(f.label)).sort(byGender).forEach(add);
    all.filter(f => /imperative/.test(f.label) && /singular/.test(f.label)).forEach(add);
  } else if (!(e.extra || []).length) {
    all.filter(f => /nominative/.test(f.label)).forEach(add);
  }
  return out;
}

function formRows(list) {
  return list.map(f => `<div class="frow"><div class="fl">${esc(niceLabel(f.label))}</div><div class="fv">${
    f.forms.map(x => `<span class="f"><span class="ru" lang="ru">${headHTML(x)}</span><span class="ph">${phonHTML(phon(x))}</span></span>`).join('')
  }</div></div>`).join('');
}

/* =========================================================
   RENDER: GRID
   ========================================================= */
let view = 'active';
let sortMode = (() => { try { return localStorage.getItem('juruski.sort') || 'new'; } catch (e) { return 'new'; } })();
$('sortBtn').addEventListener('click', () => {
  sortMode = sortMode === 'az' ? 'new' : 'az';
  try { localStorage.setItem('juruski.sort', sortMode); } catch (e) { /* ignore */ }
  renderGrid(); toast(sortMode === 'az' ? 'SORTED A TO Z' : 'SORTED NEWEST FIRST');
});
document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => { view = t.dataset.view; renderGrid(); window.scrollTo({ top: 0 }); }));
function renderGrid() {
  const g = $('grid');
  const act = db.words.filter(w => !w.archived), arc = db.words.filter(w => w.archived);
  const words = (view === 'arch' ? arc : act).sort(sortMode === 'az'
    ? (a, b) => plain(shownHead(a)).localeCompare(plain(shownHead(b)), 'ru')
    : (a, b) => (b.archived || b.added) - (a.archived || a.added));
  $('sortBtn').textContent = sortMode === 'az' ? 'А–Я' : 'NEW';
  $('count').textContent = pad(act.length);
  $('nAct').textContent = act.length; $('nArc').textContent = arc.length;
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('on', t.dataset.view === view));
  $('e1').textContent = view === 'arch' ? 'ARCHIVE EMPTY' : 'NO WORDS LOGGED';
  $('e2').innerHTML = view === 'arch' ? 'WORDS YOU HAVE LEARNT GO HERE. OPEN A WORD AND TAP <b>ARCHIVE</b>.' : 'TAP <b>+</b> TO LOG THE FIRST WORD YOU LEARNT';
  $('empty').hidden = words.length > 0;
  g.innerHTML = words.map(w => {
    const h = shownHead(w);
    const len = isPhrase(h) ? Math.max(...plain(h).split(' ').map(x => x.length), Math.ceil(plain(h).length / 2.4)) : [...plain(h)].length;
    const mean = w.status === 'pending' ? (navigator.onLine ? 'ACQUIRING…' : 'QUEUED · OFFLINE') : w.status === 'error' ? 'NO LINK · QUEUED' : w.status === 'none' && !w.meaning ? 'NO ENTRY · TAP TO EDIT' : meaningShort(w);
    return `<button class="tile ${w.status}" data-id="${w.id}">
      <i class="diamond"></i>
      <div class="t-mid">
        <div class="t-word" lang="ru" style="--len:${Math.max(3, len)}">${headHTML(h)}</div>
        <div class="t-phon">${esc(shownPhon(w))}</div>
        <div class="t-mean">${esc(mean)}</div>
      </div>
    </button>`;
  }).join('');
}

$('grid').addEventListener('click', e => {
  const t = e.target.closest('.tile');
  if (t) openDetail(t.dataset.id);
});

/* =========================================================
   OVERLAYS + ANDROID BACK
   ========================================================= */
const stack = [];
let skipPop = false;
function openOv(el) {
  el.hidden = false;
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('open')));
  stack.push(el);
  history.pushState({ ov: stack.length }, '');
}
function closeOv(fromPop) {
  const el = stack.pop();
  if (!el) return;
  el.classList.remove('open');
  setTimeout(() => { if (!el.classList.contains('open')) el.hidden = true; }, 200);
  if (el.id === 'detOv') openId = null;
  if (!fromPop) { skipPop = true; history.back(); }
}
window.addEventListener('popstate', () => {
  if (skipPop) { skipPop = false; return; }
  if (stack.length) closeOv(true);
});
document.addEventListener('click', e => {
  if (e.target.closest('[data-close]')) closeOv(false);
});

/* =========================================================
   ADD
   ========================================================= */
$('addBtn').addEventListener('click', () => {
  $('addInput').value = ''; $('addMean').value = '';
  $('addRes').innerHTML = ''; $('addSave').textContent = 'SAVE'; $('meanWrap').hidden = false; $('sugg').hidden = false;
  setHint('TYPE RUSSIAN TO SAVE IT, OR ENGLISH TO FIND THE RUSSIAN.', false);
  renderSuggestions();
  openOv($('addOv'));
  $('addOv').querySelector('.win').scrollTop = 0;
});
$('addInput').addEventListener('input', () => {
  const v = $('addInput').value.trim();
  const lat = /[a-z]/i.test(v) && !CYR.test(v);
  $('addSave').textContent = lat ? 'FIND IN RUSSIAN' : 'SAVE';
  $('meanWrap').hidden = lat;
  $('sugg').hidden = !!v;
  if (!v) $('addRes').innerHTML = '';
});
function setHint(t, warn) { const h = $('addHint'); h.textContent = t; h.classList.toggle('warn', !!warn); }
$('addInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addWord(); } });
$('addMean').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addWord(); } });
$('addSave').addEventListener('click', addWord);

function addWord() {
  const raw = $('addInput').value.replace(/\s+/g, ' ').trim();
  if (!raw) { setHint('TYPE A WORD OR PHRASE FIRST.', true); return; }
  const cyr = CYR.test(raw), lat = /[a-z]/i.test(raw);
  if (lat && !cyr) { runEnglish(raw); return; }
  if (lat && cyr) { setHint('USE ONE LANGUAGE AT A TIME.', true); return; }
  addRaw(raw, $('addMean').value.trim() || null);
}
function addRaw(raw, meaning, stressed) {
  raw = raw.replace(/\s+/g, ' ').trim();
  const dupe = db.words.find(x => loose(x.word) === loose(raw) || loose(x.head) === loose(raw));
  if (dupe) {
    closeOv(false);
    if (dupe.archived) { view = 'arch'; renderGrid(); }
    toast((dupe.archived ? 'ALREADY IN ARCHIVE · ' : 'ALREADY LOGGED · ') + plain(shownHead(dupe)).toUpperCase());
    flashTile(dupe.id);
    return;
  }
  db.seq += 1;
  const w = { id: 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), n: db.seq, word: raw, head: stressed || '', status: 'pending', added: Date.now() };
  if (meaning) w.meaning = meaning;
  db.words.push(w);
  save();
  closeOv(false);
  view = 'active';
  renderGrid();
  buzz();
  toast('LOGGED · ' + plain(shownHead(w)).toUpperCase());
  if (!navigator.onLine) toast('OFFLINE · WILL LOOK UP WHEN ONLINE');
  runQueue();
}
function flashTile(id) {
  const t = document.querySelector(`.tile[data-id="${id}"]`);
  if (!t) return;
  t.scrollIntoView({ behavior: 'smooth', block: 'center' });
  t.classList.remove('flash'); void t.offsetWidth; t.classList.add('flash');
}

/* =========================================================
   DETAIL
   ========================================================= */
let openId = null;
function openDetail(id) {
  openId = id;
  renderDetail();
  openOv($('detOv'));
  $('det').scrollTop = 0;
}
function refreshDetail(id) { if (openId && (openId === id || !byId(openId))) renderDetail(); }

function renderDetail() {
  const w = byId(openId);
  const el = $('det');
  if (!w) { el.innerHTML = '<div class="bar"><span>NOT FOUND</span><button class="x" data-close>×</button></div>'; return; }
  const h = shownHead(w);
  const p = shownPhon(w);
  const ents = realFirst(w.entries);
  const reals = ents.filter(e => !isFormOnly(e));
  const formOnly = ents.filter(isFormOnly);
  const e0 = reals[0] || ents[0];
  const gloss = englishOf(reals);
  const chips = [];
  if (e0) chips.push(`<span class="pill inv">${esc((e0.pos || '').toUpperCase())}</span>`);
  if (e0 && e0.gender && e0.gender.length) chips.push(`<span class="pill">${esc(e0.gender.filter(g => !/animate|perfective/.test(g)).join(' · ').toUpperCase() || e0.gender[0].toUpperCase())}</span>`);
  if (w.status === 'none') chips.push('<span class="pill hot">NO DICTIONARY ENTRY</span>');

  let body = '';
  if (w.status === 'pending') body += `<p class="status blink">ACQUIRING DICTIONARY DATA…</p>`;
  if (w.status === 'error') body += `<p class="status bad">LOOKUP FAILED${w.err ? ' (' + esc(w.err) + ')' : ''}. WILL RETRY WHEN ONLINE, OR TAP REFRESH.</p>`;
  if (w.status === 'none' && !w.meaning) body += `<p class="status bad">NOTHING ON WIKTIONARY FOR THIS SPELLING. CHECK THE SPELLING, OR TAP EDIT TO ADD THE MEANING AND MARK THE STRESS.</p>`;

  // MEANING: one plain list, no grammar headings
  const defs = [];
  reals.forEach(e => e.defs.forEach(d => { if (!d.formOf && !defs.includes(d.t)) defs.push(d.t); }));
  if (w.meaning || defs.length || formOnly.length || (w.parts && phraseGloss(w))) {
    body += '<div class="hr"></div><div class="sl"><span>MEANING</span></div><ol class="defs">';
    if (w.meaning) body += `<li class="mine">${esc(w.meaning)}</li>`;
    defs.slice(0, 7).forEach(t => body += `<li>${esc(t)}</li>`);
    if (!w.meaning && !defs.length && w.parts && phraseGloss(w)) body += `<li>${esc(phraseGloss(w))}</li>`;
    body += '</ol>';
    if (!w.meaning && !defs.length && w.parts && phraseGloss(w)) body += `<p class="note">WORD-BY-WORD GUESS · ADD YOUR OWN WITH EDIT</p>`;
    const seenL = new Set();
    formOnly.forEach(e => e.defs.forEach(d => {
      if (!d.formOf || seenL.has(d.formOf.lemma) || (w.from && plain(w.from.form) !== plain(w.head))) return;
      seenL.add(d.formOf.lemma);
      body += `<p class="also">ALSO A FORM OF <span class="ru" lang="ru">${headHTML(d.formOf.lemma)}</span> <span class="aph">${esc(phon(d.formOf.lemma))}</span>${e.lemmaGloss ? ` = ${esc(short(e.lemmaGloss))}` : ''}</p>`;
    }));
  }

  // IN USE: real example sentences from the dictionary
  const ex = (w.myEx || []).map(x => ({ ...x, mine: true }));
  ents.forEach(e => e.defs.forEach(d => (d.ex || []).forEach(x => { if (x.ru && ex.length < 5 && !ex.some(y => y.ru === x.ru)) ex.push(x); })));
  if (ex.length) {
    body += '<div class="hr"></div><div class="sl"><span>IN USE</span></div><div class="forms">' +
      ex.map(x => useRow(x.mine ? 'my phrase' : '', x.ru, x.en)).join('') + '</div>';
  }

  // FORMS IN USE: short made-up phrases that show each form
  const fp = phraseForms(e0, gloss);
  if (fp.length) {
    body += `<div class="hr"></div><div class="sl"><span>${/adjective|participle/.test((e0 && e0.pos) || '') ? 'FORMS' : 'FORMS IN USE'}</span></div><div class="forms">` +
      fp.map(x => useRow(x.lab, x.ru, x.en)).join('') + '</div>';
  }

  // WORD BY WORD for phrases
  if (w.parts && w.parts.length) {
    body += '<div class="hr"></div><div class="sl"><span>WORD BY WORD</span></div><div class="forms">' + w.parts.map(p => {
      const lab = p.found === false ? 'not found' : (p.formLabel ? plainForm(p.formLabel) : '');
      const lem = p.lemma ? `${p.gloss ? ' · ' : ''}from <span class="ru" lang="ru">${headHTML(p.lemma)}</span> <span class="ph">${phonHTML(phon(p.lemma))}</span>` : '';
      const fg = (p.gloss || lem) ? `<div class="fg">${esc(p.gloss || '')}${lem}</div>` : '';
      return `<div class="frow"><div class="fl">${esc(lab)}</div><div class="fv"><span class="f"><span class="ru" lang="ru">${headHTML(p.head)}</span><span class="ph">${phonHTML(phon(p.head))}</span></span></div>${fg}</div>`;
    }).join('') + '</div>';
  }

  // the grammar tables, tucked away
  const kf = e0 ? keyForms(e0) : [];
  if (e0 && (kf.length || (e0.all && e0.all.length))) {
    body += `<details class="all"><summary>GRAMMAR TABLE</summary><div class="forms">${formRows(kf.concat((e0.all || []).filter(a => !kf.includes(a))))}</div></details>`;
  }

  const srcLink = w.src ? `<div class="hr"></div><p class="src">SOURCE · <a href="https://en.wiktionary.org/wiki/${encodeURIComponent(w.src)}#Russian" target="_blank" rel="noopener">WIKTIONARY ↗</a> · CC BY-SA 4.0</p>` : '';

  el.innerHTML = `
    <div class="dhead"><span class="pill">RU-${pad(w.n)}</span>${chips.join('')}<span class="sp"></span><button class="x" data-close aria-label="Close">×</button></div>
    <div class="dword" lang="ru">${headHTML(h)}</div>
    <div class="dphon ${stressKnown(w) ? '' : 'unk'}">${phonHTML(p, 'span')}</div>
    ${w.from ? `<p class="from">YOU ENTERED <span class="ru" lang="ru">${headHTML(w.from.form)}</span> <span style="color:var(--vio2)">${esc(phon(w.from.form))}</span>${w.from.label ? ' · ' + esc(plainForm(w.from.label).toUpperCase()) : ''}</p>` : ''}
    ${body}
    ${srcLink}
    <button class="btn ${w.archived ? 'ghost' : 'solid'} arch" id="dArc">${w.archived ? 'RESTORE TO LEARNING' : 'GOT IT · ARCHIVE'}</button>
    <div class="dact">
      <button class="btn ghost" id="dEdit">EDIT</button>
      <button class="btn ghost" id="dRef">REFRESH</button>
      <button class="btn danger" id="dDel">DELETE</button>
    </div>`;

  $('dEdit').onclick = () => openEdit(w.id);
  $('dRef').onclick = () => {
    w.status = 'pending'; delete w._tried; save(); renderGrid(); renderDetail(); runQueue();
    if (!navigator.onLine) toast('OFFLINE · QUEUED');
  };
  $('dArc').onclick = () => {
    if (w.archived) { delete w.archived; toast('BACK IN LEARNING · ' + plain(shownHead(w)).toUpperCase()); }
    else { w.archived = Date.now(); toast('ARCHIVED · ' + plain(shownHead(w)).toUpperCase()); }
    save(); buzz(); closeOv(false); renderGrid();
  };
  const del = $('dDel');
  let armed = null;
  del.onclick = () => {
    if (!armed) {
      del.classList.add('arm'); del.textContent = 'CONFIRM';
      armed = setTimeout(() => { del.classList.remove('arm'); del.textContent = 'DELETE'; armed = null; }, 3000);
      return;
    }
    clearTimeout(armed);
    db.words = db.words.filter(x => x.id !== w.id);
    save(); buzz();
    closeOv(false);
    renderGrid();
    toast('DELETED · ' + plain(shownHead(w)).toUpperCase());
  };
}

function useRow(lab, ru, en) {
  return `<div class="frow">${lab ? `<div class="fl">${esc(lab)}</div>` : ''}<div class="fv"><span class="f"><span class="ru" lang="ru">${headHTML(ru)}</span></span></div><div class="uph">${phonHTML(phon(ru))}</div>${en ? `<div class="fg">${esc(en)}</div>` : ''}</div>`;
}

/* ---------- English helpers for the made-up phrases ---------- */
function englishOf(reals) {
  for (const e of reals) for (const d of e.defs) if (!d.formOf) { const s = short(d.t); if (s) return s; }
  return '';
}
const art = s => /^(a|an|the) /i.test(s) ? s : (/^[aeiou]/i.test(s) ? 'an ' : 'a ') + s;
const IRR_PL = { man: 'men', woman: 'women', child: 'children', person: 'people', foot: 'feet', tooth: 'teeth', mouse: 'mice', life: 'lives', wife: 'wives', knife: 'knives' };
function plural(s) {
  const p = s.split(' '), w = p.pop();
  let o = IRR_PL[w] || (/(s|x|z|ch|sh)$/.test(w) ? w + 'es' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's');
  return [...p, o].join(' ');
}
const IRR_PAST = { be: 'was', go: 'went', do: 'did', make: 'made', have: 'had', say: 'said', see: 'saw', know: 'knew', think: 'thought', take: 'took', give: 'gave', get: 'got', come: 'came', eat: 'ate', drink: 'drank', sleep: 'slept', write: 'wrote', read: 'read', speak: 'spoke', tell: 'told', find: 'found', feel: 'felt', leave: 'left', buy: 'bought', bring: 'brought', sit: 'sat', stand: 'stood', run: 'ran', swim: 'swam', sing: 'sang', begin: 'began', understand: 'understood', forget: 'forgot', forgive: 'forgave', meet: 'met', pay: 'paid', send: 'sent', spend: 'spent', build: 'built', lose: 'lost', hear: 'heard', hold: 'held', keep: 'kept', let: 'let', put: 'put', cut: 'cut', set: 'set', wear: 'wore', win: 'won', become: 'became', break: 'broke', choose: 'chose', drive: 'drove', fall: 'fell', fly: 'flew', grow: 'grew', hide: 'hid', lie: 'lay', ride: 'rode', rise: 'rose', sell: 'sold', shake: 'shook', shoot: 'shot', shut: 'shut', steal: 'stole', teach: 'taught', catch: 'caught', fight: 'fought', throw: 'threw', wake: 'woke', can: 'could', mean: 'meant', lead: 'led', draw: 'drew', swear: 'swore', sleep_: 'slept' };
function pastOf(base, they) {
  const p = base.split(' '), v = p.shift();
  let o;
  if (v === 'be') o = they ? 'were' : 'was';
  else o = IRR_PAST[v] || (/e$/.test(v) ? v + 'd' : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + 'ied' : v + 'ed');
  return [o, ...p].join(' ');
}
function presOf(base, who) {
  const p = base.split(' '), v = p.shift();
  let o = v;
  if (v === 'be') o = who === 'I' ? 'am' : who === 'he' ? 'is' : 'are';
  else if (who === 'he') o = v === 'have' ? 'has' : v === 'can' ? 'can' : /(s|x|z|ch|sh|o)$/.test(v) ? v + 'es' : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + 'ies' : v + 's';
  return [o, ...p].join(' ');
}
function withPrep(prep, word) {
  const w = plain(word);
  if (prep === 'о' && /^[аоуэи]/.test(w)) return 'об';
  if (prep === 'с' && (/^[сзшж][^аеёиоуыэюя]/.test(w) || /^щ/.test(w))) return 'со';
  if (prep === 'к' && /^мн/.test(w)) return 'ко';
  return prep;
}

function phraseForms(e, en) {
  if (!e) return [];
  const all = e.all || [], pos = e.pos || '', out = [];
  const get = (...n) => { const f = all.find(x => n.every(k => x.label.includes(k))); return f && f.forms[0]; };
  const add = (ru, eng, lab = '') => { if (ru) out.push({ ru, en: eng, lab }); };
  if (/noun/.test(pos)) {
    const prop = /proper/.test(pos);
    const a = prop ? en : art(en), the = prop ? en : 'the ' + en;
    const g = c => get(c, 'singular');
    if (g('nominative')) add(`э́то ${g('nominative')}`, en && `this is ${a}`);
    if (g('accusative')) add(`я ви́жу ${g('accusative')}`, en && `I see ${the}`);
    if (g('genitive')) add(`без ${g('genitive')}`, en && `without ${a}`);
    if (g('instrumental')) add(`${withPrep('с', g('instrumental'))} ${g('instrumental')}`, en && `with ${a}`);
    if (g('prepositional')) add(`${withPrep('о', g('prepositional'))} ${g('prepositional')}`, en && `about ${the}`);
    if (g('dative')) add(`${withPrep('к', g('dative'))} ${g('dative')}`, en && `towards ${the}`);
    if (!prop && get('nominative', 'plural')) add(`э́то ${get('nominative', 'plural')}`, en && `these are ${plural(en)}`);
    if (!prop && get('genitive', 'plural')) add(`мно́го ${get('genitive', 'plural')}`, en && `a lot of ${plural(en)}`);
  } else if (/adjective|participle/.test(pos)) {
    // no invented nouns here: an adjective only sounds right with nouns that suit it
    add(get('nominative', 'masculine'), 'with a masculine word', 'masculine');
    add(get('nominative', 'feminine'), 'with a feminine word', 'feminine');
    add(get('nominative', 'neuter'), 'with a neuter word', 'neuter');
    add(get('nominative', 'plural'), 'with more than one', 'plural');
  } else if (/verb/.test(pos)) {
    const base = /^to /.test(en) ? en.slice(3).trim() : '';
    const pres = all.some(x => /present/.test(x.label) && /1st singular/.test(x.label));
    const t = pres ? 'present' : 'future';
    const E = (who, en_) => base ? en_ : '';
    const f1 = get(t, '1st singular'), f2 = get(t, '2nd singular'), f3 = get(t, '3rd singular'), f6 = get(t, '3rd plural');
    add(f1 && `я ${f1}`, E('I', pres ? `I ${presOf(base, 'I')}` : `I will ${base}`));
    add(f2 && `ты ${f2}`, E('you', pres ? `you ${presOf(base, 'you')}` : `you will ${base}`));
    add(f3 && `он ${f3}`, E('he', pres ? `he ${presOf(base, 'he')}` : `he will ${base}`));
    add(f6 && `они́ ${f6}`, E('they', pres ? `they ${presOf(base, 'they')}` : `they will ${base}`));
    const pm = get('past', 'masculine'), pf = get('past', 'feminine'), pp = all.find(x => /past/.test(x.label) && /plural/.test(x.label) && !/particip|masculine|feminine|neuter/.test(x.label));
    add(pm && `он ${pm}`, E('', `he ${pastOf(base)}`));
    add(pf && `она́ ${pf}`, E('', `she ${pastOf(base)}`));
    add(pp && `они́ ${pp.forms[0]}`, E('', `they ${pastOf(base, true)}`));
    const imp = get('imperative', 'singular');
    add(imp && `${imp}!`, E('', base.charAt(0).toUpperCase() + base.slice(1) + '!'), 'telling someone');
  }
  // partner words named in the dictionary heading
  (e.extra || []).forEach(x => {
    const f = x.forms[0];
    if (/^feminine/.test(x.label)) add(f, en && `${en} (female)`, 'female form');
    else if (/^masculine/.test(x.label)) add(f, en && `${en} (male)`, 'male form');
    else if (/^perfective/.test(x.label)) add(f, en && `${en} (once, finished)`, 'finished-action version');
    else if (/^imperfective/.test(x.label)) add(f, en && `${en} (ongoing or repeated)`, 'ongoing version');
  });
  return out;
}

/* =========================================================
   EDIT
   ========================================================= */
function openEdit(id) {
  const w = byId(id);
  if (!w) return;
  const base = plain(shownHead(w));
  const chars = [...base];
  // stressed vowel positions, one per word at most
  let sel = [];
  {
    const h = shownHead(w).replace(/ѐ/g, 'е' + GRAVE).replace(/ѝ/g, 'и' + GRAVE);
    let k = -1;
    for (const ch of h) { if (ch === ACUTE) sel.push(k); else if (ch !== GRAVE) k++; }
    chars.forEach((c, i) => { if (c === 'ё' && !sel.includes(i)) sel.push(i); });
  }
  const sel0 = [...sel].sort().join(',');
  let exList = (w.myEx || []).map(x => ({ ...x }));
  const wordOf = i => chars.slice(0, i).filter(c => c === ' ').length;
  const el = $('edit');
  const phrase = chars.includes(' ');
  const draw = () => {
    el.innerHTML = `
      <div class="bar"><span>EDIT // RU-${pad(w.n)}</span><button class="x" data-close aria-label="Close">×</button></div>
      <label class="flabel">STRESS · TAP THE STRESSED VOWEL${phrase ? ' IN EACH WORD' : ''}</label>
      <div class="stress" lang="ru"><span class="sw">${chars.map((c, i) => c === ' ' ? '</span><span class="sw">' : isV(c) ? `<button data-i="${i}" class="${sel.includes(i) ? 'on' : ''}">${esc(c)}</button>` : `<span>${esc(c)}</span>`).join('')}</span></div>
      <p class="ehint">PHONETIC NOW: <span style="color:var(--vhi)" id="ePrev"></span></p>
      <label class="flabel" for="eMean">MY MEANING (OPTIONAL, SHOWN ON THE TILE)</label>
      <textarea class="ta" id="eMean" placeholder="${esc(meaningShort({ entries: w.entries, parts: w.parts }) || 'e.g. dog')}">${esc(w.meaning || '')}</textarea>
      <label class="flabel" for="ePhon" style="margin-top:12px">PHONETIC OVERRIDE (OPTIONAL)</label>
      <input class="in" id="ePhon" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(w.phonEdit || '')}" placeholder="${esc(phon(stressedFrom(chars, sel)))}">
      <p class="ehint">CAPITALS MARK THE STRESSED SYLLABLE, E.G. sa-BA-ka</p>
      <label class="flabel" style="margin-top:12px">MY EXAMPLE PHRASES</label>
      <div class="forms" id="eExList">${exList.map((x, i) => `<div class="frow exrow"><div class="fv"><span class="ru" lang="ru">${headHTML(x.ru)}</span></div>${x.en ? `<div class="fg">${esc(x.en)}</div>` : ''}<button class="exdel" data-i="${i}" aria-label="Remove">×</button></div>`).join('')}</div>
      <input class="in" id="eExRu" lang="ru" type="text" autocomplete="off" spellcheck="false" placeholder="Russian phrase" style="margin-top:8px">
      <input class="in" id="eExEn" type="text" autocomplete="off" spellcheck="false" placeholder="English meaning" style="margin-top:8px">
      <button class="btn ghost wide" id="eExAdd" style="margin:8px 0 14px">+ ADD PHRASE</button>
      <div class="btns"><button class="btn ghost" data-close>CANCEL</button><button class="btn solid" id="eSave">SAVE</button></div>`;
    const prev = () => { $('ePrev').textContent = $('ePhon').value.trim() || phon(stressedFrom(chars, sel)); };
    prev();
    $('ePhon').oninput = prev;
    el.querySelectorAll('.stress button').forEach(b => b.onclick = () => {
      const m = $('eMean').value, ph = $('ePhon').value, xr = $('eExRu').value, xe = $('eExEn').value;
      const i = +b.dataset.i;
      if (sel.includes(i)) sel = sel.filter(x => x !== i);
      else sel = sel.filter(x => wordOf(x) !== wordOf(i)).concat(i);
      draw(); $('eMean').value = m; $('ePhon').value = ph; $('eExRu').value = xr; $('eExEn').value = xe; prev();
    });
    const keep = () => ({ m: $('eMean').value, ph: $('ePhon').value });
    const redraw = () => { const k = keep(); draw(); $('eMean').value = k.m; $('ePhon').value = k.ph; prev(); };
    const takeEx = () => {
      const ru = $('eExRu').value.replace(/\s+/g, ' ').trim(), en = $('eExEn').value.trim();
      if (ru) { exList.push({ ru, en }); $('eExRu').value = ''; $('eExEn').value = ''; return true; }
      return false;
    };
    $('eExAdd').onclick = () => { if (takeEx()) redraw(); else $('eExRu').focus(); };
    el.querySelectorAll('.exdel').forEach(b => b.onclick = () => { exList.splice(+b.dataset.i, 1); redraw(); });
    $('eSave').onclick = () => {
      if ([...sel].sort().join(',') !== sel0) w.headEdit = stressedFrom(chars, sel);
      w.meaning = $('eMean').value.trim() || null;
      if (!w.meaning) delete w.meaning;
      takeEx();
      if (exList.length) w.myEx = exList; else delete w.myEx;
      w.phonEdit = $('ePhon').value.trim() || null;
      if (!w.phonEdit) delete w.phonEdit;
      w.updated = Date.now();
      save(); renderGrid(); closeOv(false); renderDetail(); toast('SAVED');
    };
  };
  draw();
  openOv($('editOv'));
}
function stressedFrom(chars, sel) {
  return chars.map((c, k) => (sel.includes(k) && c !== 'ё') ? c + ACUTE : c).join('');
}

/* =========================================================
   SYSTEM: backup
   ========================================================= */
$('sysBtn').addEventListener('click', () => {
  $('sysBuild').textContent = `BUILD ${BUILD} · ${db.words.length} WORDS`;
  openOv($('sysOv'));
});
$('expBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(db, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  const d = new Date();
  a.href = URL.createObjectURL(blob);
  a.download = `juruski-backup-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('BACKUP EXPORTED');
});
$('impBtn').addEventListener('click', () => $('impFile').click());
$('impFile').addEventListener('change', async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (!d || !Array.isArray(d.words)) throw new Error('bad file');
    let added = 0;
    for (const w of d.words) {
      if (!w || !w.word) continue;
      if (db.words.some(x => x.id === w.id || loose(x.word) === loose(w.word))) continue;
      db.seq += 1;
      db.words.push({ ...w, n: db.seq });
      added++;
    }
    save(); renderGrid(); closeOv(false);
    toast(`IMPORTED ${added} WORD${added === 1 ? '' : 'S'}`);
  } catch (err) { toast('IMPORT FAILED · NOT A JURUSKI BACKUP'); }
});

/* =========================================================
   MISC
   ========================================================= */
let tt = null;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2200);
}
function buzz() { try { navigator.vibrate && navigator.vibrate(8); } catch (e) { /* ignore */ } }
function linkState() {
  const on = navigator.onLine;
  $('link').textContent = on ? 'ONLINE' : 'OFFLINE';
  $('link').parentElement.classList.toggle('off', !on);
}
window.addEventListener('online', () => { linkState(); db.words.forEach(w => delete w._tried); renderGrid(); runQueue(); });
window.addEventListener('offline', () => { linkState(); renderGrid(); });

$('build').textContent = BUILD;
linkState();
// one-off: fetch example sentences and related words for words saved before build 1.6
db.words.forEach(w => { if (w.status === 'ok' && (w.dv || 0) < 2) w.status = 'pending'; });
renderGrid();
runQueue();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

// exposed for testing
window.__jus = { phon, parseRussian, parseTable, keyForms };
