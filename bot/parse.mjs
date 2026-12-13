// تحليل صفحات مدرستي وتحويلها لعناصر الدفتر (يشتغل داخل الصفحة عن طريق page.evaluate)

// يقرأ البطاقات من صفحة الواجبات أو الاختبارات الحالية
export function readCards() {
  return [...document.querySelectorAll('.dga-defualt-card')].map(card => {
    const t = card.querySelector('time[datetime]');
    const a = card.querySelector('a[id]');
    const p = card.querySelector('p');
    const cls = p && p.querySelector('span');
    const status = card.querySelector('.status-badge');
    // الرقم الفريد للواجب في نافذة الحل اللي بعد البطاقة (زر التفاصيل نفسه ممكن يتكرر بين الواجبات)
    const next = card.nextElementSibling;
    const uniq = next && /^(AnswerDiv)_(\d+)$/.exec(next.id || '');
    return {
      mid: uniq ? uniq[2] : (a ? a.id : null),
      title: (card.querySelector('h4')?.textContent || '').trim(),
      path: (p ? [...p.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ') : '').replace(/\s+/g, ' ').trim().replace(/\s*-\s*$/, ''),
      cls: cls ? cls.textContent.replace(/\s+/g, ' ').trim() : '',
      when: t ? t.getAttribute('datetime') : null,
      status: status ? status.textContent.replace(/\s+/g, ' ').trim() : ''
    };
  }).filter(c => c.mid && c.title);
}

// "12/25/2026 07:15:00" → {date:"2026-12-25", time:"07:15"}
export function parseWhen(s) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/.exec(s || '');
  if (!m) return { date: '', time: '' };
  const pad = n => String(n).padStart(2, '0');
  return { date: `${m[3]}-${pad(m[1])}-${pad(m[2])}`, time: m[4] ? `${pad(m[4])}:${m[5]}` : '' };
}

// اسم المادة من المسار: "... - مقررات العام الدراسي - الأحياء 1 - الوحدة - الدرس"
export function subjectFromPath(path) {
  const parts = (path || '').split(' - ').map(s => s.trim()).filter(Boolean);
  let i = parts.findIndex(s => s.includes('مقررات'));
  const raw = i >= 0 && parts[i + 1] ? parts[i + 1] : (parts[3] || parts[0] || 'مادة');
  const lesson = i >= 0 ? parts.slice(i + 2).join(' - ') : parts.slice(4).join(' - ');
  return { raw, name: raw.replace(/\s*\d+\s*$/, '').trim(), lesson };
}

const norm = s => (s || '')
  .replace(/[ً-ٰٟ]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .split(/\s+/).map(w => w.replace(/^ال/, '').replace(/^و/, '')).filter(w => w && w !== 'و')
  .join(' ').trim();

const HINTS = [
  [/احياء|بيولوج/, 'bio'], [/كيمياء/, 'chem'], [/رياضيات/, 'math'], [/انجليزي|english/i, 'eng'],
  [/كفايات/, 'lang'], [/رقميه|حاسب/, 'dig'], [/تفكير/, 'crit'], [/قران|تفسير|تجويد/, 'quran']
];
const COLORS = ['--c-chem', '--c-bio', '--c-math', '--c-eng', '--c-lang', '--c-dig', '--c-crit', '--c-quran', '--c-x1', '--c-x2', '--c-x3', '--c-x4'];

// يلقى المادة في قائمة مواد الدفتر، ولو ما لقاها يضيفها
export function matchSubject(name, subjects) {
  const n = norm(name);
  let s = subjects.find(x => norm(x.name) === n)
    || subjects.find(x => { const m = norm(x.name); return m && (n.includes(m) || m.includes(n)); });
  if (!s) {
    for (const [re, id] of HINTS) if (re.test(n)) { s = subjects.find(x => x.id === id); if (s) break; }
  }
  if (s) return { id: s.id, created: false };
  const used = subjects.map(x => x.c);
  const c = COLORS.find(x => !used.includes(x)) || COLORS[subjects.length % COLORS.length];
  const id = 'm' + Math.abs([...n].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7)).toString(36);
  subjects.push({ id, name, glyph: name.replace(/^ال/, '').slice(0, 1), c });
  return { id, created: true };
}

const EX_TYPES = { 'قصير': 'اختبار قصير', 'فتري': 'اختبار فتري', 'نهائي': 'اختبار نهائي', 'عملي': 'اختبار عملي', 'شفهي': 'اختبار شفهي' };

// يحوّل البطاقات لعناصر بنفس شكل الدفتر
export function toItems(cards, kind, subjects, now = Date.now()) {
  let created = false;
  const items = cards.map(c => {
    const sub = subjectFromPath(c.path);
    const m = matchSubject(sub.name, subjects);
    created = created || m.created;
    const w = parseWhen(c.when);
    const notes = [sub.lesson, 'من منصة مدرستي'].filter(Boolean).join(' · ');
    const base = { subject: m.id, title: c.title.slice(0, 140), notes: notes.slice(0, 600), done: false, doneAt: null, createdAt: now, source: 'madrasati' };
    if (kind === 'hw') return { col: 'homework', id: 'm-hw-' + c.mid, data: { ...base, kind: 'واجب', due: w.date } };
    const key = Object.keys(EX_TYPES).find(k => (c.cls || '').includes(k));
    return { col: 'exams', id: 'm-ex-' + c.mid, data: { ...base, type: key ? EX_TYPES[key] : 'اختبار قصير', date: w.date, time: w.time, score: '' } };
  });
  return { items, subjectsChanged: created };
}

// كم باقي: "باقي ١٢ يوم"
export function daysLeftText(date, today = new Date()) {
  if (!date) return '';
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(today.toLocaleString('en-US', { timeZone: 'Asia/Riyadh' }));
  const n = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / 864e5);
  if (n < 0) return 'فات موعده';
  if (n === 0) return 'اليوم';
  if (n === 1) return 'بكرة';
  if (n === 2) return 'بعد يومين';
  return `باقي ${n} ${n <= 10 ? 'أيام' : 'يوم'}`;
}
