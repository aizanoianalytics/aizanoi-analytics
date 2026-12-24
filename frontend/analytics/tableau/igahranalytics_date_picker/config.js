/* IGA HR Analytics — Date Picker (configuration dialog).
 *
 * This dialog is the ONLY place that persists Tableau settings
 * (settings.set + saveAsync). It discovers worksheets of the CURRENT
 * dashboard from existing filter metadata only (getFiltersAsync +
 * filter.getFieldAsync), offers opt-in per-sheet DATE/DATETIME caption
 * mapping, and stores non-sensitive configuration under one versioned key.
 * Outside Tableau it runs against an honest labeled mock and previews the
 * exact payload instead of saving.
 */
import { discoverWorksheets } from './core/discovery.js';
import {
  parseSettings,
  serializeSettings,
  defaultSettings,
  resolveWorksheet,
  SCHEMA_VERSION,
} from './core/settings.js';
import { connect } from './core/host.js';

const SETTINGS_KEY = 'igahranalytics_date_picker';

const STRINGS = {
  'tr-TR': {
    title: 'Uzantı yapılandırması',
    sheets: 'Çalışma sayfaları',
    hint: 'Yalnızca bu panodaki sayfalar listelenir. Her sayfa için kullanmak istediğiniz tarih alanını seçin; seçilmeyen sayfalara dokunulmaz.',
    save: 'Kaydet', cancel: 'Vazgeç', lang: 'Dil',
    resetLine: 'Temizle düğmesinden etkilensin',
    ready: 'Hazır', missingField: 'Uygun tarih filtresi yok', stale: 'Bu alan artık yok',
    metadataFailed: 'Filtre alanı türü okunamadı',
    saveFailed: 'Kaydedilemedi: Tableau ayarları yazmadı. Çalışma kitabını düzenleme yetkinizi denetleyip yeniden deneyin.',
    fieldNeeded: (names) => `Tarih alanı seçilmedi: ${names}. Bir alan seçin ya da sayfanın işaretini kaldırın.`,
    chooseField: 'Tarih alanı seçin', notSelected: 'Seçilmedi', dateField: 'tarih alanı',
    lost: (names) => `Kayıtlı eşleştirmesi bu panoda bulunamayan sayfalar: ${names}. Kaydederseniz bu eşleştirmeler silinir.`,
    saved: 'Kaydedildi. Bu pencereyi kapatabilirsiniz.', savedPreview: 'Kaydedilecek ayarlar',
    slow: 'Tableau henüz yanıt vermedi; bağlantı bekleniyor…', connecting: 'Bağlanıyor…',
    handshakeFailed: 'Tableau bağlantısı kurulamadı. Pencereyi kapatıp yeniden açın.',
    mockNote: 'Deneme kipi: örnek pano. Kaydet, Tableau’ya yazmaz; yalnızca kaydedilecek ayarları aşağıda gösterir.',
    noSheets: 'Bu panoda çalışma sayfası bulunamadı.',
    privacy: 'Yalnızca sayfa ve alan adları saklanır. Satırlar okunmaz, hiçbir yere veri gönderilmez.',
  },
  'en-US': {
    title: 'Extension configuration',
    sheets: 'Worksheets',
    hint: 'Only sheets on this dashboard are listed. Pick the date field to use per sheet; unselected sheets are never touched.',
    save: 'Save', cancel: 'Cancel', lang: 'Language',
    resetLine: 'Affected by Reset',
    ready: 'Ready', missingField: 'No compatible date filter', stale: 'This field no longer exists',
    metadataFailed: 'Could not read filter field type',
    saveFailed: 'Not saved: Tableau did not write the settings. Check that you may edit this workbook and try again.',
    fieldNeeded: (names) => `No date field chosen: ${names}. Choose a field or untick the worksheet.`,
    chooseField: 'Choose a date field', notSelected: 'Not selected', dateField: 'date field',
    lost: (names) => `Saved mappings whose worksheet is not on this dashboard: ${names}. Saving removes them.`,
    saved: 'Saved. You can close this window.', savedPreview: 'Settings to be saved',
    slow: 'Tableau has not answered yet; still waiting…', connecting: 'Connecting…',
    handshakeFailed: 'Could not connect to Tableau. Close this window and open it again.',
    mockNote: 'Demo mode: an example dashboard. Save writes nothing to Tableau; it shows below what would be saved.',
    noSheets: 'No worksheets found on this dashboard.',
    privacy: 'Only worksheet and field names are stored. It never reads rows and sends nothing anywhere.',
  },
};

const els = {
  title: document.getElementById('dlg-title'),
  mode: document.getElementById('dlg-mode'),
  mockNote: document.getElementById('dlg-mocknote'),
  error: document.getElementById('dlg-error'),
  langH: document.getElementById('dlg-lang-h'),
  tr: document.getElementById('dlg-tr'),
  en: document.getElementById('dlg-en'),
  sheetsH: document.getElementById('dlg-sheets-h'),
  sheetsHint: document.getElementById('dlg-sheets-hint'),
  list: document.getElementById('mapping-list'),
  save: document.getElementById('save-btn'),
  cancel: document.getElementById('cancel-btn'),
  savedH: document.getElementById('dlg-saved-h'),
  saved: document.getElementById('dlg-saved'),
  privacy: document.getElementById('dlg-privacy'),
};

const state = {
  locale: 'tr-TR',
  mode: 'boot',
  tableauApi: null,
  discovery: [],
  settings: defaultSettings(),
  rows: new Map(),
  lost: [],
};

function t() {
  return STRINGS[state.locale] || STRINGS['tr-TR'];
}

function sdkPresent() {
  return typeof tableau !== 'undefined' && tableau && tableau.extensions &&
    typeof tableau.extensions.initializeDialogAsync === 'function';
}

function renderStatic() {
  const s = t();
  document.documentElement.lang = state.locale === 'en-US' ? 'en' : 'tr';
  els.title.textContent = s.title;
  els.langH.textContent = s.lang;
  els.sheetsH.textContent = s.sheets;
  els.sheetsHint.textContent = s.hint;
  els.save.textContent = s.save;
  els.cancel.textContent = s.cancel;
  els.savedH.textContent = s.savedPreview;
  els.privacy.textContent = s.privacy;
  els.save.disabled = !['tableau', 'mock'].includes(state.mode);
  els.tr.setAttribute('aria-pressed', String(state.locale !== 'en-US'));
  els.en.setAttribute('aria-pressed', String(state.locale === 'en-US'));
  els.mockNote.hidden = state.mode !== 'mock';
  els.mockNote.textContent = state.mode === 'mock' ? s.mockNote : '';
  renderList();
}

function healthFor(row, discovered) {
  if (discovered && discovered.fields.length === 0) {
    const d = discovered.diagnostics || {};
    const counts = Number.isInteger(d.filterCount)
      ? ` · ${d.inspectedCount || 0}/${d.filterCount}` : '';
    const types = Array.isArray(d.observedTypes) && d.observedTypes.length
      ? ` · ${[...new Set(d.observedTypes)].join(', ')}` : '';
    if (discovered.error || (d.filterCount > 0 && d.inspectedCount === 0)) {
      return { key: 'missing', text: `${t().metadataFailed}${counts}${types}` };
    }
    return { key: 'missing', text: `${t().missingField}${counts}${types}` };
  }
  if (!row.enabled) return { key: 'off', text: t().notSelected };
  if (!row.caption) return { key: 'missing', text: t().chooseField };
  if (discovered && !discovered.fields.some((f) => f.caption === row.caption)) {
    return { key: 'stale', text: t().stale };
  }
  return { key: 'ready', text: t().ready };
}

function renderList() {
  const s = t();
  // The rows are redrawn after every change; keep the keyboard where it was.
  const active = els.list.contains(document.activeElement) ? document.activeElement : null;
  const focused = active && { sheet: active.closest('.mapping-row').dataset.sheet, control: active.dataset.control };
  els.list.innerHTML = '';
  if (state.mode === 'boot') return;
  if (state.lost.length) {
    const lost = document.createElement('li');
    lost.className = 'dp-mocknote';
    lost.textContent = s.lost(state.lost.join(', '));
    els.list.appendChild(lost);
  }
  if (state.discovery.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'dp-hint';
    empty.textContent = s.noSheets;
    els.list.appendChild(empty);
    return;
  }
  for (const sheet of state.discovery) {
    const row = state.rows.get(sheet.id) || { enabled: false, caption: '', resetEnabled: true };
    const item = document.createElement('li');
    item.className = 'dp-sheet mapping-row';
    item.dataset.sheet = sheet.id;

    const top = document.createElement('div');
    top.className = 'dp-sheet-row';
    const choice = document.createElement('label');
    choice.className = 'dp-check';
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.dataset.control = 'enabled';
    check.checked = row.enabled;
    check.addEventListener('change', () => {
      row.enabled = check.checked;
      if (row.enabled && !row.caption && sheet.fields.length === 1) row.caption = sheet.fields[0].caption;
      state.rows.set(sheet.id, row);
      renderList();
    });
    const name = document.createElement('span');
    name.className = 'dp-sheet-name';
    name.textContent = sheet.name;
    const health = healthFor(row, sheet);
    const badge = document.createElement('span');
    badge.className = 'dp-health';
    badge.dataset.health = health.key;
    badge.textContent = health.text;
    choice.append(check, name);
    top.append(choice, badge);

    const pickRow = document.createElement('div');
    pickRow.className = 'dp-sheet-row';
    pickRow.style.marginTop = '8px';
    const select = document.createElement('select');
    select.dataset.control = 'field';
    select.setAttribute('aria-label', `${sheet.name}: ${s.dateField}`);
    select.disabled = !row.enabled;
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = '—';
    select.appendChild(placeholder);
    const known = new Set(sheet.fields.map((f) => f.caption));
    for (const field of sheet.fields) {
      const option = document.createElement('option');
      option.value = field.caption;
      option.textContent = `${field.caption} (${field.dataType})`;
      select.appendChild(option);
    }
    if (row.caption && !known.has(row.caption)) {
      const stale = document.createElement('option');
      stale.value = row.caption;
      stale.textContent = `${row.caption} (${s.stale})`;
      select.appendChild(stale);
    }
    select.value = row.caption || '';
    select.addEventListener('change', () => {
      row.caption = select.value;
      const picked = sheet.fields.find((f) => f.caption === select.value);
      row.fieldType = picked ? picked.dataType : row.fieldType;
      state.rows.set(sheet.id, row);
      renderList();
    });
    pickRow.appendChild(select);

    const resetLine = document.createElement('label');
    resetLine.className = 'dp-resetline';
    const resetCheck = document.createElement('input');
    resetCheck.type = 'checkbox';
    resetCheck.dataset.control = 'reset';
    resetCheck.checked = row.resetEnabled !== false;
    resetCheck.disabled = !row.enabled;
    resetCheck.addEventListener('change', () => {
      row.resetEnabled = resetCheck.checked;
      state.rows.set(sheet.id, row);
    });
    resetLine.append(resetCheck, document.createTextNode(s.resetLine));

    item.append(top, pickRow, resetLine);
    els.list.appendChild(item);
    if (focused && focused.sheet === sheet.id) {
      item.querySelector(`[data-control="${focused.control}"]`)?.focus();
    }
  }
}

function collectSettings() {
  const targets = [];
  for (const sheet of state.discovery) {
    const row = state.rows.get(sheet.id);
    if (!row || !row.enabled || !row.caption) continue;
    const picked = sheet.fields.find((f) => f.caption === row.caption);
    targets.push({
      worksheetId: sheet.id,
      worksheetName: sheet.name,
      fieldCaption: row.caption,
      fieldType: picked ? picked.dataType : (row.fieldType || 'DATE'),
      enabled: true,
      resetEnabled: row.resetEnabled !== false,
    });
  }
  return { version: SCHEMA_VERSION, locale: state.locale, targets };
}

function showError(text) {
  if (!text) {
    els.error.hidden = true;
    els.error.textContent = '';
    return;
  }
  els.error.hidden = false;
  els.error.textContent = text;
}

async function onSave() {
  const incomplete = state.discovery.filter((sheet) => {
    const row = state.rows.get(sheet.id);
    // A field that has left the sheet cannot be filtered. When Tableau gave no field list, the saved name stands.
    const gone = sheet.fields.length > 0 && !sheet.fields.some((field) => field.caption === row?.caption);
    return row && row.enabled && (!row.caption || gone);
  });
  if (incomplete.length) {
    showError(t().fieldNeeded(incomplete.map((sheet) => sheet.name).join(', ')));
    return;
  }
  showError('');
  const payload = collectSettings();
  const text = serializeSettings(payload);
  if (state.mode !== 'tableau') {
    els.savedH.hidden = false;
    els.saved.hidden = false;
    els.saved.textContent = text;
    return;
  }
  try {
    state.tableauApi.extensions.settings.set(SETTINGS_KEY, text);
    await state.tableauApi.extensions.settings.saveAsync();
  } catch {
    showError(t().saveFailed);
    return;
  }
  try {
    await state.tableauApi.extensions.ui.closeDialog('saved');
  } catch {
    els.mode.textContent = t().saved; // saved, but Tableau kept the window open
  }
}

async function onCancel() {
  if (state.mode !== 'tableau') {
    window.history.back();
    return;
  }
  try {
    await state.tableauApi.extensions.ui.closeDialog('cancelled');
  } catch {
    window.history.back();
  }
}

function seedRows() {
  state.rows.clear();
  // Same rule as Apply: id first, then a unique name. Looking up by id alone
  // hid working mappings after a workbook copy, and Save then deleted them.
  const bySheet = new Map();
  state.lost = [];
  for (const target of state.settings.targets) {
    const sheet = resolveWorksheet(target, state.discovery);
    if (sheet) bySheet.set(sheet.id, target);
    else state.lost.push(target.worksheetName);
  }
  for (const sheet of state.discovery) {
    const existing = bySheet.get(sheet.id);
    if (existing) {
      state.rows.set(sheet.id, {
        enabled: existing.enabled !== false,
        caption: existing.fieldCaption || '',
        fieldType: existing.fieldType || 'DATE',
        resetEnabled: existing.resetEnabled !== false,
      });
    } else {
      state.rows.set(sheet.id, { enabled: false, caption: '', fieldType: 'DATE', resetEnabled: true });
    }
  }
}

function mockDiscovery() {
  return [
    { id: 'mock-headcount', name: 'Headcount (demo)', fields: [{ caption: 'processing_time', dataType: 'DATETIME' }] },
    { id: 'mock-turnover', name: 'Turnover (demo)', fields: [{ caption: 'exit_date', dataType: 'DATE' }] },
    { id: 'mock-recruiting', name: 'Recruiting (demo)', fields: [{ caption: 'duzeltilmis_max_date', dataType: 'DATE' }] },
  ];
}

async function bootTableau() {
  // The init handshake already ran in boot(): the real SDK populates
  // dashboardContent only there, so it must NOT be probed before init
  // (probing it pre-init is what stranded the dialog in mock mode).
  state.tableauApi = tableau;
  els.mode.textContent = 'Tableau Desktop';
  const dashboard = tableau.extensions.dashboardContent &&
    tableau.extensions.dashboardContent.dashboard;
  if (!dashboard || !Array.isArray(dashboard.worksheets)) {
    showError(t().handshakeFailed);
    return;
  }
  try {
    state.settings = parseSettings(tableau.extensions.settings.get(SETTINGS_KEY));
    if (state.settings.locale) state.locale = state.settings.locale;
  } catch {
    state.settings = parseSettings('');
  }
  state.discovery = await discoverWorksheets(dashboard.worksheets);
  state.mode = 'tableau';
  seedRows();
  renderStatic();
}

function bootMock() {
  state.mode = 'mock';
  els.mode.textContent = 'Deneme kipi · Demo mode';
  state.discovery = mockDiscovery();
  state.settings = parseSettings(JSON.stringify({
    version: 1,
    locale: state.locale,
    targets: [
      { worksheetId: 'mock-headcount', worksheetName: 'Headcount (demo)', fieldCaption: 'processing_time', fieldType: 'DATETIME', enabled: true, resetEnabled: true },
    ],
  }));
  seedRows();
  renderStatic();
}

els.save.addEventListener('click', onSave);
els.cancel.addEventListener('click', onCancel);
els.tr.addEventListener('click', () => { state.locale = 'tr-TR'; renderStatic(); });
els.en.addEventListener('click', () => { state.locale = 'en-US'; renderStatic(); });

if (sdkPresent()) {
  // A dialog page must use initializeDialogAsync (official docs). The real
  // SDK leaves dashboardContent undefined until that handshake resolves.
  renderStatic();
  els.mode.textContent = t().connecting;
  void connect({
    handshake: () => tableau.extensions.initializeDialogAsync(),
    win: window,
    onConnected: bootTableau,
    onStandalone: bootMock,
    onSlow: () => { els.mode.textContent = t().slow; },
    onError: () => showError(t().handshakeFailed),
  });
} else {
  bootMock();
}

// Test hook: read-only state probe for the browser suite.
window.__datePickerConfig = {
  getState: () => ({
    mode: state.mode,
    rows: [...state.rows.entries()].map(([id, row]) => ({ id, ...row })),
    payload: serializeSettings(collectSettings()),
  }),
};
