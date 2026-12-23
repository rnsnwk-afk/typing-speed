import { $, $$, esc, load, store, toast, icons, pickFile } from './kit.js';
import { WORDS } from './words.js';

const options = { lang: 'ru', time: 30, marks: false, unit: 'cpm', ...load('tempo', {}) };
let history = load('tempo-history', []);
let own = load('tempo-own', '');
const input = $('#type'), box = $('#words'), caret = $('#caret');
let words, typed, at, begun, timer, samples, misses, hits, over, weak = false;

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const same = (a, b) => a === b || (a === 'е' && b === 'ё') || (a === 'Е' && b === 'Ё');

function makeWords(n) {
  if (options.lang === 'own') return own.trim().split(/\s+/).slice(0, 2000);
  let pool = WORDS[options.lang];
  if (weak) {
    const keys = Object.entries(load('tempo-misses', {})).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k]) => k);
    const hard = pool.filter((w) => keys.some((k) => w.includes(k)));
    if (hard.length > 10) pool = hard;
  }
  const out = [];
  let capital = true;
  while (out.length < n) {
    let w = pick(pool);
    if (w === out.at(-1)) continue;
    if (options.marks) {
      if (capital) w = w[0].toUpperCase() + w.slice(1);
      capital = false;
      const r = Math.random();
      if (r < 0.1) { w += pick(['.', '.', '?', '!']); capital = true; } else if (r < 0.2) w += ',';
    }
    out.push(w);
  }
  return out;
}

function fresh(keepFocus = true) {
  clearInterval(timer);
  words = makeWords(options.time * 5 + 40);
  typed = [''];
  [at, begun, over] = [0, 0, false];
  samples = [];
  misses = {};
  hits = { right: 0, all: 0 };
  input.value = '';
  $('.field').classList.remove('busy');
  $('.field').hidden = $('.live').hidden = false;
  $('#result').hidden = true;
  box.innerHTML = words.map((w) => `<span>${[...w].map((c) => `<i>${esc(c)}</i>`).join('')}</span>`).join('');
  live();
  move();
  if (keepFocus) input.focus({ preventScroll: true });
}

function paintWord(i) {
  const el = box.children[i], w = words[i], t = typed[i] || '';
  el.innerHTML = [...w].map((c, k) => `<i class="${k < t.length ? (same(t[k], c) ? 'y' : 'n') : i < at ? 'n' : ''}">${esc(c)}</i>`).join('') + [...t.slice(w.length)].map((c) => `<i class="n x">${esc(c)}</i>`).join('');
}
function move() {
  const el = box.children[at], t = typed[at] || '', ch = el.children[t.length], last = el.lastElementChild;
  const x = ch ? ch.offsetLeft : last.offsetLeft + last.offsetWidth, y = el.offsetTop, line = el.offsetHeight;
  $('#move').style.transform = `translateY(${-Math.max(0, Math.round(y / line) - 1) * line}px)`;
  caret.style.transform = `translate(${x}px,${y}px)`;
}

// Верные знаки: полностью набранные без ошибок слова, пробелы после них и верное начало текущего слова
function correct() {
  let n = 0;
  typed.forEach((t, i) => {
    const w = words[i], ok = [...t].every((c, k) => same(c, w[k]));
    if (i < at) { if (ok && t.length === w.length) n += w.length + 1; } else if (ok) n += t.length;
  });
  return n;
}
const speed = (chars, ms) => (ms > 500 ? (chars / ms) * 60000 : 0);
const show = (cpm) => Math.round(options.unit === 'wpm' ? cpm / 5 : cpm);
const unit = () => (options.unit === 'wpm' ? 'слов в минуту' : 'знаков в минуту');
function live() {
  const passed = begun ? performance.now() - begun : 0;
  $('#left').textContent = options.lang === 'own' ? `${at}/${words.length}` : Math.max(0, Math.ceil(options.time - passed / 1000));
  $('#now').textContent = begun ? `${show(speed(correct(), passed))} ${unit()}` : 'Начните печатать, и время пойдёт';
}

function onInput() {
  if (over) return;
  if (!begun) {
    if (!input.value.trim()) { input.value = ''; return; }
    begun = performance.now();
    $('.field').classList.add('busy');
    timer = setInterval(() => {
      const passed = performance.now() - begun;
      if (passed >= (samples.length + 1) * 1000) samples.push(speed(correct(), passed));
      if (options.lang !== 'own' && passed >= options.time * 1000) finish(); else live();
    }, 100);
  }
  // телефонная клавиатура может прислать сразу несколько слов
  const parts = input.value.split(/\s/);
  parts.forEach((part, i) => {
    const before = typed[at] || '', w = words[at];
    const text = part.slice(0, w.length + 8);
    for (let k = before.length; k < text.length; k++) {
      hits.all++;
      if (same(text[k], w[k])) hits.right++;
      else if (w[k]) { const key = w[k].toLowerCase(); misses[key] = (misses[key] || 0) + 1; }
    }
    typed[at] = text;
    if (i < parts.length - 1 && text) {
      hits.all++;
      if (text.length >= w.length) hits.right++;
      at++;
      typed[at] = '';
      paintWord(at - 1);
    }
  });
  if (parts.length > 1) input.value = typed[at] || '';
  if (at >= words.length) { at = words.length - 1; typed.length = words.length; return finish(true); }
  paintWord(at);
  if (options.lang === 'own' && at === words.length - 1 && typed[at].length >= words[at].length) return finish(true);
  move();
}

function finish(done) {
  over = true;
  clearInterval(timer);
  const ms = performance.now() - begun;
  if (done) at = words.length; // последнее слово засчитано
  const chars = correct() - (done ? 1 : 0), cpm = speed(chars, ms), accuracy = hits.all ? Math.round((hits.right / hits.all) * 100) : 0;
  samples.push(cpm);
  input.blur();
  const all = load('tempo-misses', {});
  for (const k in misses) all[k] = (all[k] || 0) + misses[k];
  store('tempo-misses', all);
  const key = options.lang + (options.lang === 'own' ? '' : options.time), before = Math.max(0, ...history.filter((h) => h.key === key).map((h) => h.cpm));
  const counts = chars > 0 && accuracy >= 50;
  if (counts) { history.unshift({ at: Date.now(), cpm: Math.round(cpm), accuracy, key, lang: options.lang, time: Math.round(ms / 1000) }); history = history.slice(0, 200); store('tempo-history', history); }
  $('.field').hidden = $('.live').hidden = true;
  $('#result').hidden = false;
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length || 1, even = Math.max(0, Math.round(100 - (Math.sqrt(samples.reduce((n, v) => n + (v - mean) ** 2, 0) / samples.length) / mean) * 100));
  $('.score').innerHTML = `<div><b>${show(cpm)}</b><span>${unit()}${!counts ? '. Слишком много ошибок, в историю не попало' : before && cpm > before ? `. Новый рекорд, было ${show(before)}` : before ? `. Рекорд ${show(before)}` : ''}</span></div><div><b>${accuracy}%</b><span>точность</span></div><div><b>${even}%</b><span>ровность темпа</span></div><div><b>${Math.round(ms / 1000)} с</b><span>время</span></div>`;
  const hard = Object.entries(misses).sort((a, b) => b[1] - a[1]).slice(0, 6);
  $('.hard').innerHTML = hard.length ? 'Чаще всего ошибались в буквах ' + hard.map(([k]) => `<kbd>${esc(k)}</kbd>`).join('') : 'Ни одной ошибки в буквах';
  $('#train').hidden = options.lang === 'own' || !hard.length;
  chart();
  past();
  $('#again').focus({ preventScroll: true });
  $('#result').scrollIntoView({ block: 'nearest' });
}

function chart() {
  const svg = $('#chart'), w = svg.clientWidth, h = 170;
  if (!w || samples.length < 2) { svg.innerHTML = ''; return; }
  const values = samples.map(show), top = Math.max(...values) * 1.15 || 1, x = (i) => 38 + (i / (values.length - 1)) * (w - 46), y = (v) => h - 24 - (v / top) * (h - 40);
  const mid = Math.round(top / 2 / 10) * 10 || 1;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.innerHTML = [0, mid].map((v) => `<path d="M38 ${y(v)}H${w}" stroke="#0f0f0f" stroke-opacity=".25"/><text x="0" y="${y(v) + 4}">${v}</text>`).join('') + `<path d="M${values.map((v, i) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L')}" fill="none" stroke="#0f0f0f" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(values.length - 1)}" cy="${y(values.at(-1))}" r="6" fill="#0f0f0f"/><text x="38" y="${h - 2}">начало</text><text x="${w}" y="${h - 2}" text-anchor="end">конец</text>`;
}
const ro = new ResizeObserver(() => { if (over) chart(); else if (words) move(); });
ro.observe(document.body);

const LANG = { ru: 'Русский', en: 'English', own: 'Свой текст' };
function past() {
  $('.past').hidden = !history.length;
  $('.past tbody').innerHTML = history.slice(0, 8).map((h) => `<tr><td>${show(h.cpm)}</td><td>${h.accuracy}%</td><td>${LANG[h.lang]}, ${h.time} с</td><td>${new Date(h.at).toLocaleDateString('ru', { day: 'numeric', month: 'short' })}</td></tr>`).join('');
}
function buttons() {
  $$('[data-set]').forEach((b) => b.setAttribute('aria-pressed', String(options[b.dataset.set]) === b.dataset.value));
  $('#times').hidden = options.lang === 'own';
  $('#marks').hidden = options.lang === 'own';
  $('#marks').setAttribute('aria-pressed', options.marks);
}

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-set]');
  if (!b) return;
  const { set, value } = b.dataset;
  if (value === 'own') { $('#ownText').value = own; return $('#own').showModal(); }
  options[set] = set === 'time' ? Number(value) : value;
  weak = false;
  store('tempo', options);
  buttons();
  past();
  if (set === 'unit' && over) return toast('Единицы сменятся в следующем результате');
  if (set !== 'unit') fresh(); else live();
});
$('#marks').onclick = () => { options.marks = !options.marks; store('tempo', options); buttons(); fresh(); };
$('#ownSave').onclick = () => {
  const text = $('#ownText').value.trim();
  if (text.split(/\s+/).length < 5) return toast('Нужно хотя бы пять слов');
  own = text;
  options.lang = 'own';
  store('tempo-own', own);
  store('tempo', options);
  $('#own').close();
  buttons();
  fresh();
};
$('#ownFile').onclick = async () => { const [f] = await pickFile('.txt,.md,text/plain'); if (f) $('#ownText').value = (await f.text()).slice(0, 20000); };
$('#again').onclick = $('#restart').onclick = () => { weak = false; fresh(); };
$('#train').onclick = () => { weak = true; fresh(); toast('Подобрал слова с вашими трудными буквами'); };
input.addEventListener('input', onInput);
input.addEventListener('keydown', (e) => {
  if (e.key === 'Tab' && !e.shiftKey && begun) { e.preventDefault(); fresh(); }
  if (/^(Arrow|Home|End)/.test(e.key)) e.preventDefault();
});
input.addEventListener('paste', (e) => e.preventDefault());
input.addEventListener('select', () => input.setSelectionRange(input.value.length, input.value.length));
icons();
buttons();
fresh(matchMedia('(hover:hover)').matches);
past();
document.fonts?.ready.then(() => { if (!over) move(); });
