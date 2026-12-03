/* Adapted from the owner-supplied university reference. Synthetic base; imports remain browser-local.
 * Reference HTML SHA-256: 53713fcc40d47822e7d0e5beede884a293d4e67a49bd73003d398fa2d73b1c2b.
 * Only first-party UI/model code is adapted; Recruitment's existing trusted XLSX bundle is unchanged.
 */
var UniversityCooperation = (() => {
  'use strict';
  const headers = ['Id', 'Başlangıç saati', 'Tamamlama saati', 'E-posta', 'Ad', 'Where are you applying from?', 'First Name', 'Last Name', 'Mobile Phone Number', 'E-mail Address', 'LinkedIn Profile URL', 'Date of Birth', 'Current City of Residence', 'University', 'If you selected "Other" / abroad / TRNC for University, please specify', 'Faculty / School', 'Department / Major', 'If you selected "Other" for Faculty or Department, please specify', 'Current Academic Status', 'Cumulative Grade Point Average (CGPA / GPA) – out of 4.00', 'Graduation Date or Expected Graduation Date', 'English Proficiency Level', 'Do you hold an English Language Certification?', 'Do you have proficiency in a second foreign language?', 'If yes, which second foreign language?', 'If yes, what is your proficiency level in that language?', 'Have you completed any internships previously?', 'Total Internship Experience', 'Please indicate the tools and systems you are proficient in', 'Which business function or area of expertise are you most passionate about?', 'Are you available to travel within Türkiye when required?', 'Are you open to relocation and assignments in different cities?', 'Have you participated in any international exchange programs?', 'Have you held any leadership positions in student clubs, associations, or community projects?', 'Please indicate your preferred career track', 'I agree to be contacted regarding current and future career opportunities within the organization.', 'I have read and understood the Personal Data Protection Notice and hereby provide my consent.'];
  const storageKey = 'recruitment.university.analytics.v1';
  // Owner-authorized fixed source. Never fetched until an explicit link click.
  const sourceUrl = 'https://igairportaero-my.sharepoint.com/:x:/g/personal/eda_kartal_igairport_aero/IQDDb-V3-VWGSJENDiUuE7PpAXJUIUEYcfDrPxpZv-leGEU?e=FJz5vj';
  function sourceLinks(value) {
    if (typeof value !== 'string' || !value || /[\s\\]/.test(value)) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.hostname !== 'igairportaero-my.sharepoint.com' || url.username || url.password || url.port) return null;
      url.searchParams.set('download', '1');
      return { open: value, download: url.href };
    } catch { return null; }
  }
  function initSource() {
    const links = sourceLinks(sourceUrl);
    $('universityLiveOpen').href = links.open;
    $('universityLiveDownload').href = links.download;
  }
  const text = value => String(value ?? '').trim();
  const col = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  const cell = (sheet, r, c) => sheet['!data'] ? sheet['!data'][r]?.[c] : sheet[`${col(c)}${r + 1}`];
  function matches(book) {
    const s = book.Sheets?.Sheet1;
    return !!s && headers.every((h, c) => text(cell(s, 0, c)?.v) === h);
  }
  function dateIso(value) {
    if (Object.prototype.toString.call(value) === '[object Date]' && !Number.isNaN(value.valueOf())) {
      return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
    }
    let t = text(value);
    if (typeof value === 'number' || /^\d{5}(?:\.\d+)?$/.test(t)) {
      const n = Number(value);
      if (!(n > 20000 && n < 100000)) return '';
      return new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000).toISOString().slice(0, 10);
    }
    const local = t.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:\s.*)?$/);
    if (local) t = `${local[3]}-${local[2].padStart(2, '0')}-${local[1].padStart(2, '0')}`;
    const m = t.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/);
    if (!m) return '';
    const iso = `${m[1]}-${m[2]}-${m[3]}`;
    const d = new Date(`${iso}T00:00:00Z`);
    return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === iso ? iso : '';
  }
  function timestamp(value) {
    const iso = dateIso(value);
    if (!iso) return null;
    if (Object.prototype.toString.call(value) === '[object Date]') {
      return Date.UTC(value.getFullYear(), value.getMonth(), value.getDate(), value.getHours(), value.getMinutes(), value.getSeconds(), value.getMilliseconds());
    }
    if (typeof value === 'number' || /^\d{5}(?:\.\d+)?$/.test(text(value))) return Date.UTC(1899, 11, 30) + Number(value) * 86400000;
    const t = text(value); const time = t.match(/[T\s](\d{1,2}):(\d{2})(?::(\d{2})(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})?$/);
    if (!time) return /[T\s]/.test(t) ? null : Date.parse(`${iso}T00:00:00Z`);
    if (+time[1] > 23 || +time[2] > 59 || +(time[3] || 0) > 59) return null;
    const n = Date.parse(`${iso}T${time[1].padStart(2, '0')}:${time[2]}:${time[3] || '00'}${time[4] || ''}${time[5] || 'Z'}`);
    return Number.isNaN(n) ? null : n;
  }
  // Aday kartları için kişisel alanlar da okunur; yalnızca bu tarayıcıda saklanır, hiçbir yere gönderilmez.
  const fields = { firstName: 6, lastName: 7, phone: 8, email: 9, linkedin: 10, source: 5, city: 12, university: 13, faculty: 15, department: 16,
    academic: 18, english: 21, certification: 22, secondLanguage: 23, secondLangName: 24, secondLangLevel: 25, internship: 26,
    experience: 27, tools: 28, func: 29, travel: 30, relocation: 31, exchange: 32, leadership: 33,
    career: 34, contactConsent: 35, privacyConsent: 36 };
  function parse(book) {
    if (!matches(book)) throw new Error('Sheet1 başlık şeması beklenen 37 sütunla eşleşmiyor.');
    const sheet = book.Sheets.Sheet1;
    const indices = sheet['!data'] ? sheet['!data'].map((_, i) => i).filter(i => i > 0) :
      [...new Set(Object.keys(sheet).filter(k => /^[A-Z]+[1-9]\d*$/.test(k)).map(k => Number(k.match(/\d+$/)[0]) - 1).filter(i => i > 0))].sort((a, b) => a - b);
    const seen = new Set(); const rows = []; let duplicates = 0; let rejected = 0;
    for (const r of indices) {
      const get = c => text(cell(sheet, r, c)?.v);
      if (!Array.from({length: 37}, (_, c) => get(c)).some(Boolean)) continue;
      const id = get(0);
      if (!/^\d+$/.test(id)) { rejected++; continue; }
      if (seen.has(id)) { duplicates++; continue; }
      seen.add(id);
      const row = Object.fromEntries(Object.entries(fields).map(([key, c]) => [key, get(c).slice(0, 500)]));
      if (get(14) && /other|abroad|trnc/i.test(row.university)) row.university = get(14).slice(0, 500);
      if (get(17) && /other/i.test(row.department)) row.department = get(17).slice(0, 500);
      row.formId = id;
      row.name = [row.firstName, row.lastName].filter(Boolean).join(' ') || get(4) || `Aday #${id}`;
      if (!row.email) row.email = get(3).slice(0, 200);
      row.linkedin = profileUrl(row.linkedin);
      row.dob = dateIso(cell(sheet, r, 11)?.v) || get(11).slice(0, 20);
      row.certs = certList(row.certification);
      row.tools = row.tools.split(/[;\n]/).map(s => s.trim()).filter(Boolean).slice(0, 30);
      const gradRaw = cell(sheet, r, 20)?.v; const gradIso = dateIso(gradRaw);
      row.grad = gradIso ? gradIso.slice(0, 4) : ((text(gradRaw).match(/\b(?:19|20)\d{2}\b/) || [''])[0]);
      const start = timestamp(cell(sheet, r, 1)?.v); const end = timestamp(cell(sheet, r, 2)?.v);
      const endDay = dateIso(cell(sheet, r, 2)?.v);
      const rawGpa = get(19).replace(',', '.'); const n = Number(rawGpa);
      row.gpa = rawGpa && Number.isFinite(n) && n >= 0 && n <= 4 ? n : null;
      const band = rawGpa.match(/^(\d(?:\.\d+)?)\s*[–−-]\s*(\d(?:\.\d+)?)$/);
      const validBand = band && +band[1] >= 0 && +band[2] <= 4 && +band[1] <= +band[2];
      row.gpaBand = row.gpa !== null ? String(row.gpa) : validBand ? get(19) : '';
      row.month = end !== null && (start === null || start <= end) ? endDay.slice(0, 7) : '';
      row.completedDate = row.month ? endDay : '';
      row.quality = !row.university || end === null || start === null || start > end || (rawGpa !== '' && !row.gpaBand);
      // A local ordinal rather than applicant identifiers in the analytical table.
      row.record = rows.length + 1;
      rows.push(row);
    }
    if (!rows.length) throw new Error('Sheet1 içinde geçerli Id içeren veri satırı yok.');
    return { version: 3, rows, duplicates, rejected };
  }

  // ---------- Yardımcılar ----------
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const yes = v => /^(yes|evet|true|1)\b/i.test(text(v));
  const NO_RE = /^(no|hayır|hayir|yok|none|n\/a|-)\.?$/i;
  // "Do you hold an English Language Certification?" — çoklu seçim ve açık uçlu cevaplar: "No" dışındaki her cevap belge sahibi sayılır.
  function certList(v) {
    const raw = text(v); if (!raw || NO_RE.test(raw)) return [];
    const seen = new Set(); const out = [];
    raw.split(/[;\n]/).map(x => x.trim()).filter(x => x && !NO_RE.test(x)).forEach(x => {
      const label = x.length <= 32 && !/hazırlan|alacağ|planl|girece|girdim|sınavına/i.test(x) ? x : 'Diğer (açıklama)';
      const key = label.toLocaleLowerCase('tr-TR'); if (!seen.has(key)) { seen.add(key); out.push(label); }
    });
    return out.length ? out : ['Diğer (açıklama)'];
  }
  const hasCert = r => (r.certs || certList(r.certification)).length > 0;
  const yesOf = (r, k) => k === 'certification' ? hasCert(r) : yes(r[k]);
  const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const monthLong = m => m ? `${MONTHS[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}` : 'Belirtilmemiş';
  const monthShort = m => m ? MONTHS[+m.slice(5, 7) - 1].slice(0, 3) : '—';
  const CODES = { 'galatasaray': 'GSÜ', 'boğaziçi': 'BOÜN', 'bogazici': 'BOÜN', 'istanbul teknik': 'İTÜ', 'i̇stanbul teknik': 'İTÜ', 'yıldız teknik': 'YTÜ', 'orta doğu teknik': 'ODTÜ', 'odtü': 'ODTÜ', 'metu': 'ODTÜ' };
  function uniCode(name) {
    const low = text(name).toLocaleLowerCase('tr-TR');
    for (const [k, v] of Object.entries(CODES)) if (low.includes(k)) return v;
    const words = text(name).replace(/\b(Üniversitesi|University|Universitesi|of)\b/gi, '').trim().split(/\s+/).filter(Boolean);
    return (words.slice(0, 3).map(w => w[0]).join('') || '?').toLocaleUpperCase('tr-TR');
  }
  function gpaBucket(r) {
    const bucket = n => n >= 3.5 ? '3.50–4.00' : n >= 3 ? '3.00–3.49' : n >= 2.5 ? '2.50–2.99' : '2.50 altı';
    if (Number.isFinite(r.gpa) && r.gpa >= 0 && r.gpa <= 4) return bucket(r.gpa);
    const m = text(r.gpaBand).replace(/,/g, '.').match(/^(\d(?:\.\d+)?)\s*[–−-]\s*(\d(?:\.\d+)?)$/);
    return m && +m[1] >= 0 && +m[2] <= 4 && +m[1] <= +m[2] && bucket(+m[1]) === bucket(+m[2]) ? bucket(+m[1]) : '';
  }
  function profileUrl(value) {
    try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; } catch { return ''; }
  }
  function restore(saved) {
    if (![1, 2, 3].includes(saved?.version) || !Array.isArray(saved.rows) || !saved.rows.length || saved.rows.length > 100000 ||
      !saved.rows.every(r => r && typeof r.university === 'string' && (r.gpa === null || Number.isFinite(r.gpa)))) return null;
    return {...saved, needsReimport: saved.version < 3, rows: saved.rows.map((r, i) => ({...r,
      record: Number.isSafeInteger(r.record) && r.record > 0 ? r.record : i + 1,
      name: text(r.name), email: text(r.email), phone: text(r.phone), linkedin: profileUrl(r.linkedin),
      certs: certList(r.certification), tools: Array.isArray(r.tools) ? r.tools.map(text) : [], grad: text(r.grad), func: text(r.func)
    }))};
  }
  function cefrRank(label) { const m = text(label).toUpperCase().match(/\b([ABC][12])\b/); return m ? ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].indexOf(m[1]) : 99; }
  function smooth(xy) {
    if (!xy.length) return '';
    let d = `M${xy[0][0].toFixed(1)},${xy[0][1].toFixed(1)}`;
    for (let i = 0; i < xy.length - 1; i++) {
      const p0 = xy[i - 1] || xy[i], p1 = xy[i], p2 = xy[i + 1], p3 = xy[i + 2] || p2;
      d += ` C${(p1[0] + (p2[0] - p0[0]) / 6).toFixed(1)},${(p1[1] + (p2[1] - p0[1]) / 6).toFixed(1)} ${(p2[0] - (p3[0] - p1[0]) / 6).toFixed(1)},${(p2[1] - (p3[1] - p1[1]) / 6).toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
    }
    return d;
  }
  const PUR = 'var(--s1)', GRN = 'var(--s3)', ORG = 'var(--s2)', COR = 'var(--s8)', LAV = 'var(--s7)', BLU = 'var(--s4)', PNK = 'var(--s5)';
  const BR = p => `color-mix(in srgb, var(--t-brand) ${p}%, var(--t-surface))`;
  const PAL = [PUR, ORG, GRN, COR, LAV, BLU, PNK];
  const AVA = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--s7)'];
  const YES = [['internship', 'Staj deneyimi var'], ['certification', 'İngilizce sertifikası'], ['secondLanguage', 'İkinci yabancı dil'], ['travel', 'Seyahate açık'],
    ['relocation', 'Taşınmaya açık'], ['exchange', 'Değişim programı'], ['leadership', 'Liderlik deneyimi'], ['contactConsent', 'İletişim onayı']];
  const GROUPS = [['source', 'Başvuru kaynağı'], ['month', 'Dönem'], ['university', 'Üniversite'], ['academic', 'Akademik durum'], ['english', 'İngilizce seviyesi'], ['career', 'Kariyer yolu'], ['certs', 'İngilizce sertifikası'], ['func', 'İlgi duyulan iş alanı']];

  // ---------- Durum ----------
  const demoMonth = i => String(i < 12 ? i + 1 : (i * i + Math.floor(i / 5)) % 12 + 1).padStart(2, '0');
  const demo = { version: 3, duplicates: 0, rejected: 0, rows: Array.from({length: 72}, (_, i) => ({
    record: i + 1, formId: String(i + 1), name: `DEMO Aday ${String(i + 1).padStart(3, '0')}`,
    firstName: 'DEMO', lastName: `Aday ${i + 1}`, email: `demo-${i + 1}@example.invalid`, phone: '', linkedin: '', dob: '',
    source: ['Demo Kariyer Günü', 'Demo Üniversite Portalı', 'Demo Etkinlik'][i % 3],
    university: `Demo Üniversite ${i < 30 ? 1 : i % 6 + 1}`, faculty: `Demo Fakülte ${i % 3 + 1}`, department: ['Demo Mühendislik', 'Demo İşletme', 'Demo İletişim', 'Demo Veri Bilimi'][i % 4],
    academic: ['Student', 'Recent Graduate', 'Graduate Student'][i % 3], english: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'][i % 6],
    career: ['Engineering', 'Operations', 'Corporate', 'Digital'][i % 4], city: ['Demo Şehir A', 'Demo Şehir B', 'Demo Şehir C', 'Demo Şehir D'][i % 4],
    month: `2026-${demoMonth(i)}`, completedDate: `2026-${demoMonth(i)}-${String(i % 20 + 1).padStart(2, '0')}`,
    gpa: i % 3 ? null : 2 + (i % 9) / 4, gpaBand: i % 3 ? ['3.50–4.00', '3.00–3.49', '2.50–2.99', '2.00–2.49'][i % 4] : String(2 + (i % 9) / 4), grad: String(2025 + i % 4), quality: false,
    internship: i % 2 ? 'Yes' : 'No', experience: `${i % 5} months`, certification: i % 3 ? 'No' : 'IELTS; TOEFL', certs: i % 3 ? [] : ['IELTS', 'TOEFL'],
    secondLanguage: i % 2 ? 'Yes' : 'No', secondLangName: i % 2 ? 'German' : '', secondLangLevel: i % 2 ? 'B1' : '',
    tools: i % 2 ? ['Microsoft Excel', 'Python', 'Power BI'] : ['Microsoft Excel', 'SQL'], func: ['Demo Teknoloji', 'Demo Operasyon', 'Demo Finans', 'Demo İnsan Kaynakları'][i % 4],
    travel: i % 4 ? 'Yes' : 'No', relocation: i % 3 ? 'Yes' : 'No', exchange: i % 5 ? 'No' : 'Yes', leadership: i % 3 ? 'No' : 'Yes',
    contactConsent: i % 5 ? 'Yes' : 'No', privacyConsent: 'Yes'
  })) };
  let dataset = demo; let live = false; let persisted = false;
  let applied = {}; // { field: [values], yes: [keys] }
  const isOn = (k, v) => (applied[k] || []).includes(v);
  function filter(rows, filters = {}) {
    const q = text(filters.q).toLocaleLowerCase('tr-TR');
    return rows.filter(r => Object.keys(filters).every(k => !Array.isArray(filters[k]) ||
      (k === 'yes' ? filters[k].every(y => yesOf(r, y)) : Array.isArray(r[k]) ? r[k].some(x => filters[k].includes(x)) : filters[k].includes(r[k] || 'Belirtilmemiş'))) &&
      (!filters.from || (r.completedDate && r.completedDate >= filters.from)) && (!filters.to || (r.completedDate && r.completedDate <= filters.to)) &&
      (!q || Object.values(r).some(v => text(v).toLocaleLowerCase('tr-TR').includes(q))));
  }
  function metrics(rows) {
    const grades = rows.filter(r => r.gpa !== null && r.gpa !== undefined);
    return { total: rows.length, universities: new Set(rows.map(r => r.university).filter(Boolean)).size,
      gpa: grades.length ? grades.reduce((n, r) => n + r.gpa, 0) / grades.length : null, gpaCount: grades.length, quality: rows.filter(r => r.quality).length };
  }
  function countBy(rows, key) { const m = new Map(); rows.forEach(r => { const v = key(r); if (v) m.set(v, (m.get(v) || 0) + 1); }); return m; }
  function categories(rows, field, limit = 10) {
    const counts = countBy(rows, r => r[field] || 'Belirtilmemiş');
    const sorted = [...counts].sort((a, b) => field === 'month' ? a[0].localeCompare(b[0]) : b[1] - a[1]);
    const tail = sorted.slice(limit);
    return tail.length ? [...sorted.slice(0, limit), ['Diğer', tail.reduce((n, [, c]) => n + c, 0)]] : sorted;
  }
  function toggle(k, v) { listLimit = 25; const cur = applied[k] || []; applied = { ...applied, [k]: cur.includes(v) ? cur.filter(x => x !== v) : [...cur, v] }; if (!applied[k].length) delete applied[k]; render(); const match = [...$('universityPanel').querySelectorAll('[data-uc-k]')].find(b => b.dataset.ucK === k && b.dataset.ucV === v); match?.focus({preventScroll:true}); }
  function current() { return filter(dataset.rows, applied); }
  function distinct(field) {
    const c = new Map(); dataset.rows.forEach(r => { const vs = Array.isArray(r[field]) ? r[field] : [r[field]]; vs.forEach(v => { if (v) c.set(v, (c.get(v) || 0) + 1); }); });
    const v = [...c.keys()];
    if (field === 'month') return v.sort();
    if (field === 'english') return v.sort((a, b) => cefrRank(a) - cefrRank(b) || c.get(b) - c.get(a));
    return v.sort((a, b) => c.get(b) - c.get(a) || a.localeCompare(b, 'tr'));
  }
  const GROUP_LABEL = Object.fromEntries([...GROUPS, ['yes', 'Kriter']]);
  function filterBar(N) {
    const pills = []; Object.keys(applied).forEach(k => (applied[k] || []).forEach(v => {
      const label = k === 'yes' ? (YES.find(y => y[0] === v) || [v, v])[1] : `${GROUP_LABEL[k] || k}: ${k === 'month' ? monthLong(v) : v}`;
      pills.push(`<button type="button" class="uc-fpill" data-uc-k="${esc(k)}" data-uc-v="${esc(v)}" aria-label="${esc(label)} filtresini kaldır">${esc(label)}<span aria-hidden="true">×</span></button>`); }));
    const total = dataset.rows.length;
    if (!pills.length) return `<div class="uc-fbar" role="status"><span class="uc-fstate"><i class="uc-fdot"></i><b>Filtre yok</b> · tüm veriler gösteriliyor (${total} aday)</span></div>`;
    return `<div class="uc-fbar is-on" role="status"><span class="uc-fstate"><i class="uc-fdot"></i><b>Filtreli görünüm</b> · ${pills.length} filtre · ${N} / ${total} aday</span><span class="uc-fpills">${pills.join('')}</span><button type="button" class="uc-fclear" data-uc-clear>Tüm filtreleri kaldır</button></div>`;
  }
  const chipLabel = (k, v) => k === 'month' ? monthLong(v) : k === 'university' ? uniCode(v) : v;
  const chip = (k, v, label, title) => `<button type="button" class="uc-chip${isOn(k, v) ? ' is-on' : ''}" data-uc-k="${esc(k)}" data-uc-v="${esc(v)}" aria-pressed="${isOn(k, v)}"${title ? ` title="${esc(title)}"` : ''}>${esc(label)}</button>`;

  // ---------- Çizim ----------
  function renderNav(N) {
    const fc = Object.values(applied).reduce((n, a) => n + a.length, 0);
    $('universityQuick').innerHTML = YES.map(([k, label]) => chip('yes', k, label)).join('');
    $('universityFilterFields').innerHTML = GROUPS.map(([k, label]) => {
      const vals = distinct(k); if (!vals.length) return '';
      return `<hr><h6>${esc(label)}</h6><div class="uc-chips">${vals.map(v => chip(k, v, chipLabel(k, v), v)).join('')}</div>`;
    }).join('');
    $('universityCountBig').innerHTML = `${N}<span> / ${dataset.rows.length}</span>`;
    $('universityNavCount').textContent = N;
    $('universityClear').textContent = fc ? `Filtreleri temizle (${fc})` : 'Tüm veriler gösteriliyor';
    $('universityCount').textContent = fc ? `${fc} filtre seçili · ${N} başvuru gösteriliyor` : 'İGA Öğrenci İş Birliği formu cevapları tek ekranda';
    return fc;
  }
  function card(cls, inner) { return `<article class="uc-card ${cls}">${inner}</article>`; }
  function render() {
    const rows = current(); const N = rows.length; const all = dataset.rows;
    const pct = (n, d = N) => d ? Math.round(n * 100 / d) : 0;
    renderNav(N);
    if ($('universityBadge')) $('universityBadge').textContent = all.length;
    const state = $('universityState');
    state.textContent = live ? `Form verisi · ${all.length} kayıt${persisted ? '' : ' · yalnızca bellekte'}` : 'Sentetik demo · gerçek başvuru verisi değildir';
    state.classList.toggle('is-loaded', live);
    $('universityExport').disabled = !N;
    const host = $('universityBody');
    $('universityLoaded').hidden = !all.length;
    $('universityMigration').hidden = !dataset.needsReimport;
    if (!all.length) {
      state.textContent = 'Dosya yüklenmedi'; $('universityCount').textContent = 'İGA Öğrenci İş Birliği formu cevapları tek ekranda';
      host.innerHTML = `<article class="uc-card uc-empty-state"><span class="uc-empty-ic" aria-hidden="true"><svg class="ip-ic" viewBox="0 0 24 24"><path d="M22 10L12 5 2 10l10 5 10-5z"></path><path d="M6 12v5c3 3 9 3 12 0v-5"></path></svg></span>
        <h3>Üniversite iş birliği dosyası henüz yüklenmedi</h3>
        <p>Microsoft Forms’tan indirdiğin “İGA Öğrenci İş Birliği” Excel dosyasını (Sheet1 · 37 sütun) yükle. Veriler yalnızca bu tarayıcıda işlenir, hiçbir yere gönderilmez.</p>
        <div class="uc-empty-act"><button type="button" class="uc-btn" data-go-view="import">Excel Yükleme Merkezi</button></div></article>`;
      return;
    }
    if (!N) { host.innerHTML = filterBar(0) + card('uc-box', '<h3>Filtrelere uygun başvuru yok</h3><p class="uc-empty">Soldaki filtreleri temizleyin veya farklı bir seçim yapın.</p>'); return; }

    // KPI + kıvrımlar
    const months = distinct('month').filter(Boolean).slice(-12);
    const mc = countBy(rows, r => r.month);
    const spark = pred => { const c = countBy(rows.filter(pred), r => r.month); const v = months.slice(-6).map(m => c.get(m) || 0); if (v.length < 2) return ''; const mx = Math.max(1, ...v); return `<span class="uc-mbars" aria-hidden="true">${v.map((n, i) => `<i style="height:${Math.max(10, Math.round(n * 100 / mx))}%;${i === v.length - 1 ? '' : 'opacity:.45'}"></i>`).join('')}</span>`; };
    const yesN = k => rows.filter(r => yesOf(r, k)).length;
    const lastM = months[months.length - 1], prevM = months[months.length - 2];
    const dl = (mc.get(lastM) || 0) - (mc.get(prevM) || 0);
    const kpi = (icon, color, soft, label, value, note, pred) => card(`uc-kpi" style="--c:${color}`, `<span class="uc-circ" aria-hidden="true">${icon}</span><div><div class="lb">${label}</div><strong>${value}</strong><div class="tr">${note}</div></div>${spark(pred)}`);
    const kpis = `<section class="uc-kpis" aria-label="Ana göstergeler">
      ${kpi('↗', 'var(--s3)', 'rgba(255,255,255,.16)', 'Toplam başvuru', N, prevM ? `${dl >= 0 ? '↑' : '↓'} ${Math.abs(dl)} başvuru · önceki aya göre` : 'form yanıtı', () => true)}
      ${kpi('◎', 'var(--s1)', 'rgba(255,255,255,.16)', 'Üniversite', new Set(rows.map(r => r.university).filter(Boolean)).size, 'başvuru gelen kurum', () => true)}
      ${kpi('★', 'var(--s2)', 'rgba(255,255,255,.16)', 'Staj deneyimi var', '%' + pct(yesN('internship')), `${yesN('internship')} aday`, r => yes(r.internship))}
      ${kpi('✓', 'var(--s6)', 'rgba(255,255,255,.16)', 'İletişim onayı', '%' + pct(yesN('contactConsent')), `${yesN('contactConsent')} aday ile iletişime geçilebilir`, r => yes(r.contactConsent))}
    </section>`;

    // Başvuru akışı
    const vals = months.map(m => mc.get(m) || 0); const vMax = Math.max(1, ...vals); const peakI = vals.indexOf(Math.max(...vals));
    const xs = i => months.length > 1 ? i * 600 / (months.length - 1) : 300;
    const xy = vals.map((v, i) => [xs(i), 190 - v / vMax * 165]);
    const line = smooth(xy); const anyM = (applied.month || []).length;
    const flow = months.length ? `${card('uc-flow', `<div class="uc-flow-top"><h3>Başvuru akışı</h3><span>Zirve: ${esc(monthLong(months[peakI]))} · ${vals[peakI]} başvuru</span><span>Son 12 dönem · ${vals.reduce((a, b) => a + b, 0)} / ${N} tarihli başvuru · noktaya tıkla</span></div>
      <div class="uc-flow-body"><div class="uc-line"><div class="uc-line-grid" aria-hidden="true"><span></span><span></span><span></span><span></span></div>
      <div class="uc-line-plot"><svg viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="ucArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--t-brand);stop-opacity:.3"/><stop offset="1" style="stop-color:var(--t-brand);stop-opacity:0"/></linearGradient></defs>
      ${months.length > 1 ? `<path d="${line} L600,200 L0,200 Z" fill="url(#ucArea)"/><path d="${line}" fill="none" style="stroke:var(--t-brand)" stroke-width="3.5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>` : ''}</svg>
      ${months.map((m, i) => { const hl = anyM ? isOn('month', m) : i === peakI; return `<button type="button" class="uc-pt${hl ? ' is-hl' : ''}" data-uc-k="month" data-uc-v="${esc(m)}" aria-pressed="${isOn('month', m)}" aria-label="${esc(monthLong(m))}: ${vals[i]} başvuru" style="left:${xs(i) / 6}%;top:${xy[i][1] / 2}%"><i></i><span class="uc-tip"><b>${vals[i]}</b><em>başvuru</em></span></button>`; }).join('')}
      </div><div class="uc-xl">${months.map((m, i) => `<span class="${isOn('month', m) ? 'is-on' : ''}" style="left:${xs(i) / 6}%">${esc(monthShort(m))}</span>`).join('')}</div></div></div>`)}` : '';
    const style = 'style="flex:1.7 1 480px"';
    const uc = [...countBy(rows, r => r.university)].sort((a, b) => b[1] - a[1]).slice(0, 5);
    const tops = card('uc-box', `<div class="uc-bh"><div><h3>En çok başvuru gelen üniversiteler</h3><small>İlk 5 · ${uc.reduce((n, [, c]) => n + c, 0)} / ${N} başvuru</small><small>Satıra tıkla, filtrele</small></div></div><div class="uc-rank">${uc.map(([u, n], i) => {
      const t = [...countBy(rows.filter(r => r.university === u), r => r.career)].sort((a, b) => b[1] - a[1])[0];
      return `<button type="button" class="${isOn('university', u) ? 'is-on' : ''}" data-uc-k="university" data-uc-v="${esc(u)}" aria-pressed="${isOn('university', u)}"><span class="uc-av" style="--c:${AVA[i % 7]}">${esc(uniCode(u))}</span><span class="nm"><b>${esc(u)}</b><span>${n} başvuru${t ? ' · en çok ' + esc(t[0]) : ''}</span></span><span class="pc">%${pct(n)}</span></button>`; }).join('')}</div>`);
    const row1 = `<div class="uc-row"><div ${style}>${flow}</div><div style="flex:1 1 320px">${tops}</div></div>`;

    // Akademik durum (halka) + kariyer yolu (sütun)
    const acV = [...new Set(all.map(r => r.academic || 'Belirtilmemiş'))]; const acc = countBy(rows, r => r.academic || 'Belirtilmemiş'); const AC = [PUR, ORG, GRN, COR, LAV, BLU];
    let a0 = 0; const parts = []; const gap = 1.2;
    acV.forEach((v, i) => { const sh = (acc.get(v) || 0) * 100 / N; if (!sh) return; const b = a0 + sh; parts.push(`${AC[i % 6]} ${(a0 + gap / 2).toFixed(2)}% ${(b - gap / 2).toFixed(2)}%`, `var(--t-surface) ${(b - gap / 2).toFixed(2)}% ${b.toFixed(2)}%`); a0 = b; });
    const donut = card('uc-box', `<h3>Akademik durum</h3><small>Current Academic Status</small><div class="uc-donut-wrap" style="margin-top:1rem"><div class="uc-donut" role="img" aria-label="Akademik durum dağılımı" style="background:conic-gradient(var(--t-surface) 0 ${gap / 2}%,${parts.join(',')})"><span><b>${N}</b><em>başvuru</em></span></div>
      <div class="uc-leg">${acV.map((v, i) => `<button type="button" class="${isOn('academic', v) ? 'is-on' : ''}" data-uc-k="academic" data-uc-v="${esc(v)}" aria-pressed="${isOn('academic', v)}"><span class="sw" style="background:${AC[i % 6]}"></span><span class="t">${esc(v)}</span><span class="p">%${pct(acc.get(v) || 0)}</span></button>`).join('')}</div></div>`);
    const cV = distinct('career').slice(0, 9); const cc = countBy(rows, r => r.career); const cMax = Math.max(1, ...cV.map(v => cc.get(v) || 0)); const anyC = (applied.career || []).length;
    const careers = card('uc-box', `<div class="uc-bh"><div><h3>Tercih edilen kariyer yolu</h3><small>İlk 9 · ${cV.reduce((n, v) => n + (cc.get(v) || 0), 0)} / ${N} başvuru</small><small>Preferred Career Track</small></div><small>Sütuna tıkla, filtrele</small></div>
      <div class="uc-cols">${cV.map(v => { const n = cc.get(v) || 0; const hl = anyC ? isOn('career', v) : n === cMax && n > 0; const h = Math.max(4, Math.round(n * 86 / cMax));
        return `<button type="button" class="uc-col${hl ? ' is-hl' : ''}" data-uc-k="career" data-uc-v="${esc(v)}" aria-pressed="${isOn('career', v)}" aria-label="${esc(v)}: ${n}"><span class="uc-tip2" style="bottom:calc(${h}% + 8px)">%${pct(n)}</span><i style="height:${h}%"></i></button>`; }).join('')}</div>
      <div class="uc-cl">${cV.map(v => `<span>${esc(v)}</span>`).join('')}</div>`);
    const row2 = `<div class="uc-row"><div style="flex:1 1 360px">${donut}</div><div style="flex:1.3 1 420px">${careers}</div></div>`;

    // İngilizce + GPA + mezuniyet
    const eV = distinct('english'); const ec = countBy(rows, r => r.english); const eMax = Math.max(1, ...eV.map(v => ec.get(v) || 0)); const ET = [BR(22), BR(36), BR(50), BR(66), BR(82), 'var(--t-brand)'];
    const english = card('uc-box', `<h3>İngilizce seviyesi</h3><small>English Proficiency Level</small><div class="uc-bars" style="margin-top:1rem">${eV.map((v, i) => { const n = ec.get(v) || 0;
      return `<button type="button" data-uc-k="english" data-uc-v="${esc(v)}" aria-pressed="${isOn('english', v)}"><span class="h"><span>${esc(v)}</span><b>%${pct(n)}</b></span><span class="uc-trk"><i style="width:${Math.round(n * 100 / eMax)}%;background:${isOn('english', v) ? 'var(--s2)' : ET[Math.min(ET.length - 1, Math.round(i * (ET.length - 1) / Math.max(1, eV.length - 1)))]}"></i></span></button>`; }).join('')}</div>`);
    const GB = ['3.50–4.00', '3.00–3.49', '2.50–2.99', '2.50 altı']; const GC = ['var(--t-brand)', BR(62), BR(32), 'var(--t-line)'];
    const gb = countBy(rows, gpaBucket); const gN = GB.reduce((n, b) => n + (gb.get(b) || 0), 0);
    let g0 = 0; const gParts = GB.map((b, i) => { const d = gN ? (gb.get(b) || 0) * 180 / gN : 0; const s = `${GC[i]} ${g0.toFixed(1)}deg ${(g0 + d).toFixed(1)}deg`; g0 += d; return s; });
    const g3 = pct((gb.get(GB[0]) || 0) + (gb.get(GB[1]) || 0), gN);
    const gpa = card('uc-box', `<h3>GPA dağılımı</h3><small>CGPA / 4.00 · ${gN} sınıflandırılabilir / ${N} yanıt · kesişen aralıklar sınıflandırılmaz</small>${gN ? `<div class="uc-gauge" role="img" aria-label="GPA 3.00 ve üzeri %${g3}"><i style="background:conic-gradient(from -90deg,${gParts.join(',')},transparent ${g0.toFixed(1)}deg 360deg)"></i><s></s><span><b>%${g3}</b><em>3.00 ve üzeri</em></span></div>
      <div class="uc-gleg">${GB.map((b, i) => `<span><i style="background:${GC[i]}"></i><em>${b}</em><b>%${pct(gb.get(b) || 0, gN)}</b></span>`).join('')}</div>` : '<p class="uc-empty">GPA yanıtı yok.</p>'}`);
    const grV = distinct('grad').filter(Boolean).sort(); const grc = countBy(rows, r => r.grad); const grMax = Math.max(1, ...grV.map(v => grc.get(v) || 0)); const SOFT = ['#e9e6fb', '#fff3e0', '#e6f5e7', '#fde8e6', '#ede9fe', '#e3eefd', '#fbe9f3'];
    const grad = card('uc-box', `<h3>Mezuniyet yılı</h3><small>Graduation / Expected Graduation</small>${grV.length ? `<div class="uc-lolli">${grV.slice(-8).map((v, i) => { const n = grc.get(v) || 0;
      return `<div><b>${n}</b><i style="--c:${PAL[i % 7]}"></i><s style="height:${Math.max(4, Math.round(n * 70 / grMax))}%;background:${PAL[i % 7]}"></s><em>${esc(v)}</em></div>`; }).join('')}</div>` : '<p class="uc-empty">Bu alan önceki yüklemede saklanmadı; dosyayı yeniden yükleyin.</p>'}`);
    const cc2 = new Map(); rows.forEach(r => (r.certs || []).forEach(c => cc2.set(c, (cc2.get(c) || 0) + 1)));
    const cl2 = [...cc2].sort((a, b) => (a[0] === 'Diğer (açıklama)') - (b[0] === 'Diğer (açıklama)') || b[1] - a[1]).slice(0, 8); const cMax2 = Math.max(1, ...cl2.map(x => x[1]));
    const withCert = rows.filter(hasCert).length;
    const certs = card('uc-box', `<h3>İngilizce sertifikaları</h3><small>İlk 8 belge · çoklu yanıt · ${withCert} aday belge sahibi (%${pct(withCert)}) · tıkla, filtrele</small>${cl2.length ? `<div class="uc-func">${cl2.map(([v, n], i) =>
      `<button type="button" class="${isOn('certs', v) ? 'is-on' : ''}" data-uc-k="certs" data-uc-v="${esc(v)}" aria-pressed="${isOn('certs', v)}"><span class="uc-func-rk" style="--c:${PAL[i % 7]}">${i + 1}</span><span class="uc-func-b"><span class="uc-func-h"><span class="uc-func-n">${esc(v)}</span><span class="uc-func-v"><b>${n}</b> aday</span></span><span class="uc-trk"><i style="width:${Math.round(n * 100 / cMax2)}%;background:${i === 0 ? 'var(--t-brand)' : PAL[i % 7]}"></i></span></span></button>`).join('')}</div>` : '<p class="uc-empty">Belge belirten aday yok.</p>'}`);
    const row3 = `<div class="uc-grid3">${english}${certs}${gpa}${grad}</div>`;

    // Evet oranları
    const rings = card('uc-box', `<div class="uc-bh"><div><h3>Aday profili · “Evet” oranları</h3><small>Evet/Hayır sorularının özeti · halkaya tıkla, filtrele</small></div></div><div class="uc-rings">${YES.filter(([k]) => k !== 'internship' && k !== 'contactConsent').map(([k, label], i) => { const p = pct(yesN(k));
      return `<button type="button" class="${isOn('yes', k) ? 'is-on' : ''}" data-uc-k="yes" data-uc-v="${k}" aria-pressed="${isOn('yes', k)}"><span class="uc-ring" role="img" aria-label="${esc(label)} %${p}" style="background:conic-gradient(${PAL[i % 7]} 0 ${p}%,var(--t-line-2) ${p}% 100%)"><span>%${p}</span></span><em>${esc(label)}</em></button>`; }).join('')}</div>`);

    // Araçlar + iş alanı + şehir
    const tc = new Map(); rows.forEach(r => (Array.isArray(r.tools) ? r.tools : []).forEach(t => tc.set(t, (tc.get(t) || 0) + 1)));
    const tl = [...tc].sort((a, b) => b[1] - a[1]).slice(0, 8); const tMax = Math.max(1, ...tl.map(x => x[1]));
    const tools = card('uc-box', `<h3>Araç ve sistemler</h3><small>Çoklu seçim · ilk 8 araç · adayların yetkin olduğu araçlar</small>${tl.length ? `<div class="uc-hbar">${tl.map(([t, n], i) => `<div><span class="l">${esc(t.replace(/^Microsoft /, 'MS '))}</span><span class="uc-trk"><i style="width:${Math.round(n * 100 / tMax)}%;background:${i === 0 ? 'var(--t-brand)' : i < 3 ? BR(62) : BR(34)}"></i></span><b>%${pct(n)}</b></div>`).join('')}</div>` : '<p class="uc-empty">Bu alan önceki yüklemede saklanmadı; dosyayı yeniden yükleyin.</p>'}`);
    const bc = [...countBy(rows, r => r.func)].sort((a, b) => b[1] - a[1]).slice(0, 8); const bMax = Math.max(1, ...bc.map(x => x[1]));
    const func = card('uc-box', `<h3>En çok ilgi duyulan iş alanı</h3><small>İlk 8 iş alanı · ${bc.reduce((n, [, c]) => n + c, 0)} / ${N} başvuru · çubuğa tıkla, filtrele</small>${bc.length ? `<div class="uc-func">${bc.map(([v, n], i) =>
      `<button type="button" class="${isOn('func', v) ? 'is-on' : ''}" data-uc-k="func" data-uc-v="${esc(v)}" aria-pressed="${isOn('func', v)}"><span class="uc-func-rk" style="--c:${PAL[i % 7]}">${i + 1}</span><span class="uc-func-b"><span class="uc-func-h"><span class="uc-func-n">${esc(v)}</span><span class="uc-func-v"><b>%${pct(n)}</b> · ${n} aday</span></span><span class="uc-trk"><i style="width:${Math.round(n * 100 / bMax)}%;background:${i === 0 ? 'var(--t-brand)' : PAL[i % 7]}"></i></span></span></button>`).join('')}</div>` : '<p class="uc-empty">Bu alan önceki yüklemede saklanmadı; dosyayı yeniden yükleyin.</p>'}`);
    const ci = [...countBy(rows, r => r.city)].sort((a, b) => b[1] - a[1]).slice(0, 9); const ciMax = Math.max(1, ...ci.map(x => x[1]));
    const city = card('uc-box', `<h3>İkamet şehri</h3><small>İlk 9 şehir · ${ci.reduce((n, [, c]) => n + c, 0)} / ${N} başvuru</small><div class="uc-bub">${ci.map(([v, n]) => { const r = n / ciMax; const size = Math.round(54 + Math.sqrt(r) * 86);
      return `<span title="${esc(v)}: ${n}" style="width:${size}px;height:${size}px;--p:${Math.round(14 + r * 44)}%"><em>${esc(v)}</em><b>${n}</b></span>`; }).join('')}</div>`);
    const row5 = `<div class="uc-row"><div style="flex:1 1 320px">${tools}</div><div style="flex:1.2 1 380px">${func}</div><div style="flex:1 1 300px">${city}</div></div>`;

    // Kaynaklar
    const sV = distinct('source').slice(0, 6); const sc = countBy(rows, r => r.source); const SC = [PUR, BLU, ORG, GRN, COR, LAV];
    const src = `<section class="uc-src" aria-label="Başvuru kaynakları"><div><h3>Başvuru kaynağı</h3><p>İlk 6 kaynak · ${sV.reduce((n, v) => n + (sc.get(v) || 0), 0)} / ${N} başvuru · karta tıkla, filtrele</p></div>${sV.map((v, i) =>
      `<button type="button" data-uc-k="source" data-uc-v="${esc(v)}" aria-pressed="${isOn('source', v)}" style="border-color:${isOn('source', v) ? SC[i] : 'transparent'}"><i style="--c:${SC[i]}">${esc(uniCode(v).slice(0, 3))}</i><em>${esc(v)}</em><b>%${pct(sc.get(v) || 0)}</b></button>`).join('')}</section>`;

    const cand = `<section class="uc-card uc-cand" aria-labelledby="ucCandTitle"><div class="uc-cand-head"><div><h3 id="ucCandTitle">Başvuran adaylar</h3><small id="ucCandCount"></small></div>
      <div class="uc-cand-tools"><label class="uc-search"><svg class="ip-ic ip-ic-sm" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.5-3.5"></path></svg><input type="search" id="ucCandQ" placeholder="Ad, e-posta, üniversite, bölüm ara…" aria-label="Aday ara" value="${esc(listQ)}"></label>
      <label class="uc-sort"><span>Sırala</span><select id="ucCandSort" aria-label="Sıralama">${SORTS.map(([k, l]) => `<option value="${k}"${k === listSort ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div></div>
      <div class="uc-table-wrap"><table class="uc-table"><thead><tr><th>Aday</th><th>Üniversite · bölüm</th><th>Akademik durum</th><th>GPA</th><th>İngilizce</th><th>Kariyer yolu</th><th>Staj</th><th>Başvuru</th><th><span class="uc-sr">Detay</span></th></tr></thead><tbody id="ucCandRows"></tbody></table></div>
      <div class="uc-more" id="ucCandMore"></div></section>`;
    host.innerHTML = `<div class="uc-main">${filterBar(N)}${kpis}${row1}${row2}${row3}${rings}${row5}${src}${cand}</div>`;
    renderList();
  }
  // ---------- Aday listesi ----------
  let listQ = ''; let listSort = 'date'; let listLimit = 25;
  const SORTS = [['date', 'Başvuru tarihi (yeni → eski)'], ['name', 'Ad (A → Z)'], ['gpa', 'GPA (yüksek → düşük)'], ['university', 'Üniversite (A → Z)']];
  const trDate = iso => iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : (iso || '—');
  const initials = n => text(n).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toLocaleUpperCase('tr-TR') || '?';
  const gpaText = r => r.gpa !== null && r.gpa !== undefined ? r.gpa.toFixed(2).replace('.', ',') : (r.gpaBand || '—');
  const yn = v => text(v) ? (yes(v) ? '<span class="uc-yn is-y">Evet</span>' : '<span class="uc-yn is-n">Hayır</span>') : '<span class="uc-yn">—</span>';
  function listRows() {
    const q = listQ.toLocaleLowerCase('tr-TR');
    const rows = current().filter(r => !q || [r.name, r.email, r.university, r.department, r.faculty, r.city, r.phone, r.certification].some(v => text(v).toLocaleLowerCase('tr-TR').includes(q)));
    const cmp = { date: (a, b) => text(b.completedDate).localeCompare(text(a.completedDate)) || b.record - a.record, name: (a, b) => text(a.name).localeCompare(text(b.name), 'tr'),
      gpa: (a, b) => (b.gpa ?? -1) - (a.gpa ?? -1), university: (a, b) => text(a.university).localeCompare(text(b.university), 'tr') || text(a.name).localeCompare(text(b.name), 'tr') }[listSort];
    return rows.sort(cmp);
  }
  function renderList() {
    const body = $('ucCandRows'); if (!body) return;
    const rows = listRows(); const shown = rows.slice(0, listLimit);
    $('universityExport').disabled = !rows.length;
    $('ucCandCount').textContent = `${rows.length} aday${listQ ? ' · aramaya uyan' : ''} · seçili filtrelere göre`;
    body.innerHTML = shown.length ? shown.map((r, i) => `<tr data-uc-cand="${r.record}" tabindex="0" aria-label="${esc(r.name || 'Ad bilgisi saklanmadı')} detayını aç">
      <td><span class="uc-person"><span class="uc-ini" style="--c:${AVA[r.record % 7]}">${esc(initials(r.name || '?'))}</span><span><b>${esc(r.name || 'Ad bilgisi saklanmadı')}</b><em>${esc(r.email || r.city || '')}</em></span></span></td>
      <td><b class="uc-t1">${esc(r.university || '—')}</b><em class="uc-t2">${esc(r.department || r.faculty || '')}</em></td>
      <td>${esc(r.academic || '—')}</td><td class="uc-num">${esc(gpaText(r))}</td><td>${esc(r.english || '—')}</td><td>${r.career ? `<span class="uc-tag">${esc(r.career)}</span>` : '—'}</td><td>${yn(r.internship)}</td><td class="uc-num">${esc(trDate(r.completedDate))}</td>
      <td><button type="button" class="uc-open" data-uc-cand="${r.record}" aria-label="${esc(r.name || 'Ad bilgisi saklanmadı')} detayını aç">Detay ›</button></td></tr>`).join('')
      : '<tr><td colspan="9" class="uc-empty">Aramaya uyan aday yok.</td></tr>';
    $('ucCandMore').innerHTML = rows.length > listLimit ? `<button type="button" class="uc-btn uc-btn-w" id="ucCandMoreBtn">${Math.min(25, rows.length - listLimit)} aday daha göster · ${rows.length - listLimit} kaldı</button>` : '';
  }
  function detail(rec) {
    const r = dataset.rows.find(x => x.record === rec); if (!r) return;
    const line = (k, v, html) => `<div class="uc-dl"><dt>${k}</dt><dd>${html || esc(text(v) || '—')}</dd></div>`;
    const grp = (title, items) => `<section class="uc-dgrp"><h4>${title}</h4><dl>${items.join('')}</dl></section>`;
    const ov = document.createElement('div'); ov.className = 'uc-modal'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', (r.name || 'Ad bilgisi saklanmadı') + ' aday detayı');
    ov.innerHTML = `<div class="uc-modal-card"><header class="uc-modal-head" style="--c:${AVA[r.record % 7]}"><span class="uc-ini uc-ini-lg">${esc(initials(r.name || '?'))}</span><div><h3>${esc(r.name || 'Ad bilgisi saklanmadı')}</h3><p>${esc([r.university, r.department].filter(Boolean).join(' · ') || '—')}</p></div><button type="button" class="uc-x" aria-label="Kapat">×</button></header>
      <div class="uc-modal-body">
      ${grp('İletişim', [line('E-posta', r.email, r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : ''), line('Telefon', r.phone, r.phone ? `<a href="tel:${esc(r.phone.replace(/[^\d+]/g, ''))}">${esc(r.phone)}</a>` : ''), line('LinkedIn', r.linkedin, r.linkedin ? `<a href="${esc(r.linkedin)}" target="_blank" rel="noopener noreferrer">Profili aç ↗</a>` : ''), line('Şehir', r.city), line('Doğum tarihi', trDate(r.dob))])}
      ${grp('Eğitim', [line('Üniversite', r.university), line('Fakülte', r.faculty), line('Bölüm', r.department), line('Akademik durum', r.academic), line('GPA', gpaText(r)), line('Mezuniyet', r.grad)])}
      ${grp('Dil', [line('İngilizce', r.english), line('İngilizce sertifikası', '', (r.certs || []).length ? r.certs.map(c => `<span class="uc-tag">${esc(c)}</span>`).join(' ') + (r.certs.includes('Diğer (açıklama)') ? `<em class="uc-t2">“${esc(r.certification)}”</em>` : '') : '<span class="uc-yn is-n">Hayır</span>'), line('İkinci yabancı dil', '', yn(r.secondLanguage) + (r.secondLangName ? ` ${esc(r.secondLangName)}${r.secondLangLevel ? ' · ' + esc(r.secondLangLevel) : ''}` : ''))])}
      ${grp('Deneyim', [line('Staj deneyimi', '', yn(r.internship)), line('Toplam staj süresi', r.experience), line('Araç ve sistemler', '', (r.tools || []).length ? r.tools.map(t => `<span class="uc-tag">${esc(t)}</span>`).join(' ') : '—'), line('Liderlik deneyimi', '', yn(r.leadership)), line('Değişim programı', '', yn(r.exchange))])}
      ${grp('Tercihler', [line('Kariyer yolu', r.career), line('İlgi duyulan iş alanı', r.func), line('Seyahate açık', '', yn(r.travel)), line('Taşınmaya açık', '', yn(r.relocation))])}
      ${grp('Başvuru ve onaylar', [line('Başvuru kaynağı', r.source), line('Başvuru tarihi', trDate(r.completedDate)), line('Form Id', r.formId || r.record), line('İletişim onayı', '', yn(r.contactConsent)), line('KVKK onayı', '', yn(r.privacyConsent))])}
      </div></div>`;
    const prev = document.activeElement;
    const panel = $('universityPanel');
    const background = [...document.body.children].filter(el => !el.contains(panel));
    background.push(...panel.children);
    const inertBefore = background.map(el => [el, el.inert]);
    background.forEach(el => { el.inert = true; });
    const close = () => { ov.remove(); inertBefore.forEach(([el, inert]) => { el.inert = inert; }); if (prev?.isConnected) prev.focus(); };
    const handleKey = e => {
      if (e.key === 'Escape') { e.stopPropagation(); close(); }
      if (e.key === 'Tab') {
        const focusable = [...ov.querySelectorAll('button,a[href],input,select,[tabindex="0"]')];
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    ov.addEventListener('keydown', handleKey);
    ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('.uc-x')) close(); });
    panel.appendChild(ov); ov.querySelector('.uc-x').focus();
  }
  function clearFilters() { applied = {}; listQ = ''; listLimit = 25; render(); }
  function load(book) {
    const parsed = parse(book); // Validate fully before replacing the previous dataset.
    try { localStorage.setItem(storageKey, JSON.stringify(parsed)); }
    catch { throw new Error('Üniversite verisi kaydedilemedi; depolama izni / alanını kontrol edin. Önceki veri korunuyor.'); }
    dataset = parsed; live = true; persisted = true; clearFilters(); return parsed.rows.length;
  }
  function init() {
    initSource();
    const layout = matchMedia('(min-width: 901px)');
    const syncFilterLayout = () => { $('universityFilterFold').open = layout.matches; };
    syncFilterLayout();
    layout.addEventListener('change', syncFilterLayout);
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      const restored = restore(saved);
      if (restored) { dataset = restored; live = true; persisted = true; }
    } catch { /* corrupt local storage must not stop other dashboards */ }
    render();
    $('universityPanel').addEventListener('click', e => {
      if (e.target.closest('.uc-modal')) return;
      if (e.target.id === 'ucCandMoreBtn') { listLimit += 25; renderList(); return; }
      if (e.target.closest('[data-uc-clear]')) { clearFilters(); return; }
      const c = e.target.closest('[data-uc-cand]'); if (c) { detail(Number(c.dataset.ucCand)); return; }
      const b = e.target.closest('[data-uc-k]'); if (b) { toggle(b.dataset.ucK, b.dataset.ucV); }
    });
    $('universityPanel').addEventListener('input', e => { if (e.target.id === 'ucCandQ') { listQ = e.target.value; listLimit = 25; renderList(); } });
    $('universityPanel').addEventListener('keydown', e => { const c = e.target.closest && e.target.closest('tr[data-uc-cand]'); if (c && e.target === c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); detail(Number(c.dataset.ucCand)); } });
    $('universityPanel').addEventListener('change', async e => {
      if (e.target.id === 'ucCandSort') { listSort = e.target.value; renderList(); return; }

    });
    $('universityClear').addEventListener('click', clearFilters);
    $('universityReset').addEventListener('click', () => {
      if (!confirm('Yalnızca Üniversite İş Birliği yerel verisi silinsin mi?')) return;
      try { localStorage.removeItem(storageKey); } catch { $('universityImportResult').textContent = 'Yerel kayıt silinemedi; tarayıcı depolama izinlerini kontrol edin.'; return; }
      dataset = demo; live = false; persisted = false; $('universityImportResult').textContent = ''; clearFilters();
    });
    $('universityExport').addEventListener('click', () => {
      const keys = ['formId', 'name', ...Object.keys(fields), 'certs', 'dob', 'grad', 'completedDate', 'gpaBand'];
      const matrix = [keys, ...listRows().map(r => keys.map(k => Array.isArray(r[k]) ? r[k].join('; ') : (r[k] ?? '')))];
      const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(matrix), 'University Analytics');
      XLSX.writeFile(book, 'University-Analytics.xlsx');
    });
  }
  async function portableTemplate(template) {
    if (!template.includes('<script src="university.js"><\/script>')) return template;
    const responses = await Promise.all(['university.js', 'university.css'].map(path => fetch(new URL(path, document.baseURI))));
    if (responses.some(r => !r.ok)) throw new Error('Üniversite taşınabilir dosyaları okunamadı.');
    const [script, css] = await Promise.all(responses.map(r => r.text()));
    const safeScript = script.replace(/<\/script/gi, '<\\/script');
    return template.replace('<link rel="stylesheet" href="university.css">', () => `<style>${css}</style>`)
      .replace('<script src="university.js"><\/script>', () => `<script>${safeScript}<\/script>`);
  }
  return { headers, matches, parse, dateIso, filter, metrics, categories, init, load, storageKey, sourceUrl, sourceLinks, portableTemplate, demo, restore, profileUrl, gpaBucket };
})();
