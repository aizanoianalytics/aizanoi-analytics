/* University workbook analytics. No source records or remote document access. */
var UniversityCooperation = (() => {
  'use strict';
  const headers = ['Id', 'Başlangıç saati', 'Tamamlama saati', 'E-posta', 'Ad', 'Where are you applying from?', 'First Name', 'Last Name', 'Mobile Phone Number', 'E-mail Address', 'LinkedIn Profile URL', 'Date of Birth', 'Current City of Residence', 'University', 'If you selected "Other" / abroad / TRNC for University, please specify', 'Faculty / School', 'Department / Major', 'If you selected "Other" for Faculty or Department, please specify', 'Current Academic Status', 'Cumulative Grade Point Average (CGPA / GPA) – out of 4.00', 'Graduation Date or Expected Graduation Date', 'English Proficiency Level', 'Do you hold an English Language Certification?', 'Do you have proficiency in a second foreign language?', 'If yes, which second foreign language?', 'If yes, what is your proficiency level in that language?', 'Have you completed any internships previously?', 'Total Internship Experience', 'Please indicate the tools and systems you are proficient in', 'Which business function or area of expertise are you most passionate about?', 'Are you available to travel within Türkiye when required?', 'Are you open to relocation and assignments in different cities?', 'Have you participated in any international exchange programs?', 'Have you held any leadership positions in student clubs, associations, or community projects?', 'Please indicate your preferred career track', 'I agree to be contacted regarding current and future career opportunities within the organization.', 'I have read and understood the Personal Data Protection Notice and hereby provide my consent.'];
  const storageKey = 'recruitment.university.analytics.v1';
  const sourceStorageKey = 'recruitment.university.source.v1';
  function sourceLinks(value) {
    if (typeof value !== 'string' || !value || /[\s\\]/.test(value)) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || url.hostname !== 'igairportaero-my.sharepoint.com' || url.username || url.password || url.port) return null;
      url.searchParams.set('download', '1');
      return { open: value, download: url.href };
    } catch { return null; }
  }
  function renderSource(value, message = '') {
    const links = sourceLinks(value);
    for (const [id, key] of [['universityLiveOpen', 'open'], ['universityLiveDownload', 'download']]) {
      const link = $(id);
      link.setAttribute('aria-disabled', String(!links));
      if (links) { link.href = links[key]; link.removeAttribute('tabindex'); }
      else { link.removeAttribute('href'); link.setAttribute('tabindex', '-1'); }
    }
    $('universitySourceStatus').textContent = message || (links ? 'Kaynak bağlantısı bu tarayıcıda hazır. Dosyaya yalnızca düğmeye bastığınızda gidilir.' : value ? 'Geçersiz bağlantı. Yalnızca kurumun HTTPS SharePoint adresi kabul edilir.' : 'Kaynak düğmeleri için SharePoint bağlantısını aşağıdan kaydedin.');
  }
  function initSource() {
    let value = '';
    try { value = localStorage.getItem(sourceStorageKey) || ''; } catch { /* storage may be unavailable */ }
    $('universitySourceUrl').value = value;
    renderSource(value);
    $('universitySourceSave').addEventListener('click', () => {
      const next = $('universitySourceUrl').value.trim();
      if (next && !sourceLinks(next)) { renderSource('', 'Geçersiz bağlantı. Yalnızca kurumun HTTPS SharePoint adresi kabul edilir.'); return; }
      try {
        if (next) localStorage.setItem(sourceStorageKey, next);
        else localStorage.removeItem(sourceStorageKey);
      } catch { renderSource('', 'Bağlantı kaydedilemedi; tarayıcı depolama izinlerini kontrol edin.'); return; }
      renderSource(next);
    });
    // Never leave an old source active while an edited/invalid URL is displayed.
    $('universitySourceUrl').addEventListener('input', () => renderSource('', 'Değişikliği uygulamak için Bağlantıyı Kaydet düğmesine basın.'));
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
  // Deliberate allowlist: names, contact details, DOB, URLs and free-form notes
  // never enter the persisted analytics dataset or exports.
  const fields = { source: 5, city: 12, university: 13, faculty: 15, department: 16,
    academic: 18, english: 21, certification: 22, secondLanguage: 23, internship: 26,
    experience: 27, travel: 30, relocation: 31, exchange: 32, leadership: 33,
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
      const start = timestamp(cell(sheet, r, 1)?.v); const end = timestamp(cell(sheet, r, 2)?.v);
      const endDay = dateIso(cell(sheet, r, 2)?.v);
      const rawGpa = get(19).replace(',', '.'); const n = Number(rawGpa);
      row.gpa = rawGpa && Number.isFinite(n) && n >= 0 && n <= 4 ? n : null;
      const band = rawGpa.match(/^(\d(?:\.\d+)?)\s*[–−-]\s*(\d(?:\.\d+)?)$/);
      const validBand = band && +band[1] >= 0 && +band[2] <= 4 && +band[1] <= +band[2];
      row.gpaBand = row.gpa !== null ? String(row.gpa) : validBand ? get(19) : '';
      row.month = end !== null && (start === null || start <= end) ? endDay.slice(0, 7) : '';
      row.quality = !row.university || end === null || start === null || start > end || (rawGpa !== '' && !row.gpaBand);
      // A local ordinal rather than applicant identifiers in the analytical table.
      row.record = rows.length + 1;
      rows.push(row);
    }
    if (!rows.length) throw new Error('Sheet1 içinde geçerli Id içeren veri satırı yok.');
    return { version: 1, rows, duplicates, rejected };
  }
  function filter(rows, filters = {}) {
    const q = text(filters.q).toLocaleLowerCase('tr-TR');
    return rows.filter(r => ['university', 'academic', 'english', 'career', 'source', 'month'].every(k => !filters[k]?.length || filters[k].includes(r[k])) &&
      (!q || Object.values(r).some(v => text(v).toLocaleLowerCase('tr-TR').includes(q))));
  }
  function metrics(rows) {
    const grades = rows.filter(r => r.gpa !== null);
    return { total: rows.length, universities: new Set(rows.map(r => r.university).filter(Boolean)).size,
      gpa: grades.length ? grades.reduce((n, r) => n + r.gpa, 0) / grades.length : null,
      gpaCount: grades.length, quality: rows.filter(r => r.quality).length };
  }
  function categories(rows, field, limit = 10) {
    const counts = new Map(); rows.forEach(r => { const key = r[field] || 'Belirtilmemiş'; counts.set(key, (counts.get(key) || 0) + 1); });
    const sorted = [...counts].sort((a, b) => field === 'month' ? a[0].localeCompare(b[0]) : b[1] - a[1]);
    const tail = sorted.slice(limit);
    return tail.length ? [...sorted.slice(0, limit), ['Diğer', tail.reduce((n, [, c]) => n + c, 0)]] : sorted;
  }
  const demo = { version: 1, duplicates: 0, rejected: 0, rows: Array.from({length: 8}, (_, i) => ({
    record: i + 1, source: 'Örnek Kariyer Etkinliği', university: `Örnek Üniversite ${i % 3 + 1}`, faculty: 'Örnek Fakülte', department: 'Örnek Bölüm',
    academic: i % 2 ? 'Student' : 'Recent Graduate', english: i % 2 ? 'B2' : 'C1', career: i % 2 ? 'Operations' : 'Engineering',
    month: `2026-0${i % 3 + 1}`, gpa: null, gpaBand: i % 2 ? '3.00 – 3.49' : '3.50 – 4.00', quality: false, internship: i % 2 ? 'Yes' : 'No'
  })) };
  let dataset = demo; let live = false; let persisted = false; let page = 0;
  const $ = id => document.getElementById(id);
  function element(tag, value, className) { const el = document.createElement(tag); if (value !== undefined) el.textContent = value; if (className) el.className = className; return el; }
  function current() {
    const f = { q: $('universitySearch').value };
    document.querySelectorAll('[data-university-filter]').forEach(s => { f[s.dataset.universityFilter] = [...s.selectedOptions].map(o => o.value); });
    return filter(dataset.rows, f);
  }
  function options() {
    document.querySelectorAll('[data-university-filter]').forEach(s => {
      s.replaceChildren(); [...new Set(dataset.rows.map(r => r[s.dataset.universityFilter]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr')).forEach(v => { const o = element('option', v); o.value = v; s.append(o); });
    });
  }
  function render() {
    const rows = current(); const m = metrics(rows);
    $('universityState').textContent = live ? `Yerel Excel verisi · ${persisted ? 'bu tarayıcıya kaydedildi' : 'yalnızca bellekte; kayıt kullanılamıyor'}` : 'Sentetik demo · gerçek başvuru verisi değildir';
    $('universityCount').textContent = `${rows.length} / ${dataset.rows.length} kayıt · ${dataset.duplicates} yinelenen Id atlandı · ${dataset.rejected} geçersiz Id atlandı`;
    $('universityBadge').textContent = dataset.rows.length;
    const kpis = $('universityKpis'); kpis.replaceChildren();
    [['Başvuru', m.total], ['Üniversite', m.universities], ['GPA bilgisi / 4 (aralıklar ortalanmaz)', rows.filter(r => r.gpaBand).length], ['Veri kalitesi uyarısı', m.quality]].forEach(([label, value]) => {
      const card = element('div', undefined, 'card'); card.append(element('p', label, 'card-subtitle'), element('h3', value)); kpis.append(card);
    });
    const charts = $('universityCharts'); charts.replaceChildren();
    for (const [field, title] of [['university', 'Üniversiteler'], ['academic', 'Akademik durum'], ['english', 'İngilizce düzeyi'], ['career', 'Kariyer tercihi'], ['internship', 'Önceki staj deneyimi'], ['gpaBand', 'GPA dağılımı (bildirilen değer / aralık)'], ['source', 'Başvuru kaynağı'], ['month', 'Başvuru ayı (tamamlama tarihi)']]) {
      const card = element('article', undefined, 'card'); card.append(element('h3', title, 'card-title'));
      for (const [label, count] of categories(rows, field, field === 'month' ? Infinity : 10)) {
        const line = element('div', undefined, 'university-bar'); line.append(element('span', label), element('strong', `${count} / ${rows.length}`));
        const meter = element('meter'); meter.min = 0; meter.max = Math.max(1, rows.length); meter.value = count; meter.setAttribute('aria-label', `${label}: ${count}`); line.append(meter); card.append(line);
      }
      if (!rows.length) card.append(element('p', 'Filtrelere uygun kayıt yok.'));
      charts.append(card);
    }
    page = Math.max(0, Math.min(page, Math.ceil(rows.length / 25) - 1));
    const body = $('universityTable'); body.replaceChildren();
    rows.slice(page * 25, (page + 1) * 25).forEach(r => { const tr = element('tr'); ['record', 'university', 'department', 'academic', 'english', 'career', 'month', 'gpaBand'].forEach(k => tr.append(element('td', r[k] ?? '—'))); body.append(tr); });
    $('universityEmpty').hidden = rows.length > 0;
    $('universityPage').textContent = `${page + 1} / ${Math.max(1, Math.ceil(rows.length / 25))}`;
    $('universityPrev').disabled = page === 0; $('universityNext').disabled = (page + 1) * 25 >= rows.length;
    $('universityExport').disabled = !rows.length;
  }
  function clearFilters() { $('universitySearch').value = ''; options(); page = 0; render(); }
  function load(book) {
    const parsed = parse(book); // Validate fully before replacing the previous dataset.
    try { localStorage.setItem(storageKey, JSON.stringify(parsed)); }
    catch { throw new Error('Üniversite verisi kaydedilemedi; depolama izni / alanını kontrol edin. Önceki veri korunuyor.'); }
    dataset = parsed; live = true; persisted = true; clearFilters(); return parsed.rows.length;
  }
  function init() {
    initSource();
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved?.version === 1 && Array.isArray(saved.rows) && saved.rows.length && saved.rows.length <= 100000 && saved.rows.every(r => typeof r.university === 'string' && (r.gpa === null || typeof r.gpa === 'number'))) { dataset = saved; live = true; persisted = true; }
    } catch { /* corrupt local storage must not stop other dashboards */ }
    options(); render();
    document.querySelectorAll('[data-university-filter]').forEach(s => s.addEventListener('change', () => { page = 0; render(); }));
    $('universitySearch').addEventListener('input', () => { page = 0; render(); });
    $('universityClear').addEventListener('click', clearFilters);
    $('universityReset').addEventListener('click', () => {
      if (!confirm('Yalnızca Üniversite İş Birliği yerel verisi silinsin mi?')) return;
      try { localStorage.removeItem(storageKey); } catch { $('universityImportResult').textContent = 'Yerel kayıt silinemedi; tarayıcı depolama izinlerini kontrol edin.'; return; }
      dataset = demo; live = false; persisted = false; clearFilters();
    });
    $('universityPrev').addEventListener('click', () => { page--; render(); });
    $('universityNext').addEventListener('click', () => { page++; render(); });
    $('universityExport').addEventListener('click', () => {
      const keys = ['record', ...Object.keys(fields), 'month', 'gpaBand'];
      const matrix = [keys, ...current().map(r => keys.map(k => r[k] ?? ''))];
      const book = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet(matrix), 'University Analytics');
      XLSX.writeFile(book, 'University-Analytics.xlsx');
    });
  }
  async function portableTemplate(template) {
    if (!template.includes('<script src="university.js"></script>')) return template;
    const responses = await Promise.all(['university.js', 'university.css'].map(path => fetch(new URL(path, document.baseURI))));
    if (responses.some(r => !r.ok)) throw new Error('Üniversite taşınabilir dosyaları okunamadı.');
    const [script, css] = await Promise.all(responses.map(r => r.text()));
    const safeScript = script.replace(/<\/script/gi, '<\\/script');
    return template.replace('<link rel="stylesheet" href="university.css">', () => `<style>${css}</style>`)
      .replace('<script src="university.js"></script>', () => `<script>${safeScript}</script>`);
  }
  return { headers, matches, parse, dateIso, filter, metrics, categories, init, load, storageKey, sourceStorageKey, sourceLinks, portableTemplate };
})();
