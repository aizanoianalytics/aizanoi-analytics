// Admin paneli: akla gelecek her ayar. Değişiklikler anında simülasyona işler.
import { KATEGORILER, ROLLER, KONUM_TURLERI, varsayilanAyarlar } from '../engine/config.js';
import { HAVA_AD, tarihEkle } from '../engine/takvim.js';
import { Simulasyon } from '../engine/sim.js';
import { sayiAl } from '../engine/rng.js';

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const al = (o, yol) => yol.split('.').reduce((a, k) => a?.[k], o);
const koy = (o, yol, v) => { const p = yol.split('.'); const son = p.pop(); const h = p.reduce((a, k) => (a[k] ??= {}), o); h[son] = v; };

function alan(app, yol, ad, tur = 'number', opts = {}) {
  const v = al(app.sim.ayar, yol);
  const id = 'ad-' + yol.replace(/\./g, '-');
  if (tur === 'range') {
    const goster = opts.bicim ? opts.bicim(v) : v;
    return `<label>${ad} <span class="deger" id="${id}-d">${goster}</span><input type="range" data-yol="${yol}" data-tur="range" min="${opts.min}" max="${opts.max}" step="${opts.step}" value="${v}" id="${id}"></label>`;
  }
  if (tur === 'checkbox') return `<label class="satir" style="flex-direction:row;align-items:center"><input type="checkbox" data-yol="${yol}" data-tur="checkbox" ${v ? 'checked' : ''}> ${ad}</label>`;
  if (tur === 'select') return `<label>${ad}<select data-yol="${yol}" data-tur="select">${opts.secenek.map(([k, a]) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${a}</option>`).join('')}</select></label>`;
  return `<label>${ad}<input type="${tur}" data-yol="${yol}" data-tur="${tur}" value="${v ?? ''}" ${tur === 'number' ? `min="${opts.min ?? 0}" step="${opts.step ?? 'any'}"${opts.max != null ? ` max="${opts.max}"` : ''}` : ''}></label>`;
}

// Yazılan sayıyı alanın kendi sınırlarına çeker; boş ya da geçersizse eski değeri geri yazar (boş alan 0 sayılmaz).
export function alanSayisi(inp, eski) {
  const sinir = (x, yok) => (x === '' || x == null ? yok : Number(x));
  const v = sayiAl(inp.value, Number(eski) || 0, sinir(inp.getAttribute('min'), -Infinity), sinir(inp.getAttribute('max'), Infinity));
  if (String(v) !== inp.value) inp.value = v;
  return v;
}

const BICIM = {};
function bolum(baslik, aciklama, ic, acik = false) {
  return `<details class="admin-bolum" ${acik ? 'open' : ''}><summary>${baslik}<small>${aciklama}</small></summary><div class="ic">${ic}</div></details>`;
}

export function adminKur(el, app) {
  const s = app.sim, b = app.bicim, A = s.ayar, d = s.d;
  const p = A.para;
  const yuzde = (v) => '%' + Math.round(v * 100);
  const carp = (v) => '×' + Number(v).toFixed(2);
  const paraB = (v) => p + Number(v).toLocaleString('tr-TR');
  Object.assign(BICIM, {
    'marka.fiyat_konumu': carp, 'marka.kalite': yuzde, 'insan_kaynaklari.piyasa_ucret_carpani': carp, 'insan_kaynaklari.prim_havuzu_orani': yuzde, 'insan_kaynaklari.ise_alim_butcesi': carp,
    'sadakat.uye_yakalama': yuzde, 'sadakat.indirim': yuzde, 'online.iade_orani': yuzde, 'indirim.sezon_sonu_oran': yuzde, 'ekonomi.guven_endeksi': carp, 'musteri.donusum_tabani': yuzde,
    'musteri.yardim_istegi': yuzde, 'musteri.yardim_etkisi': yuzde, 'sim.yamyamlik_lambda': (v) => Number(v).toFixed(1), 'insan_kaynaklari.yillik_zam': yuzde, 'insan_kaynaklari.ucret_bandi_tavan': carp, 'bordro.sgk_isveren_orani': yuzde, 'bordro.yan_hak_orani': yuzde, 'operasyon.pos_orani': yuzde, 'ekonomi.temettu_orani': yuzde,
    ...Object.fromEntries(Object.keys(A.pazarlama).map((k) => ['pazarlama.' + k, paraB])), ...Object.fromEntries(KATEGORILER.map((k) => ['fiyat.' + k.id, carp])),
  });
  A.fiyat ??= Object.fromEntries(KATEGORILER.map((k) => [k.id, 1]));
  const acikMag = d.magazalar.filter((m) => m.durum !== 'kapali');
  const bosYerler = d.sehir.yerler.filter((y) => !d.magazalar.some((m) => m.yer === y.id && m.durum !== 'kapali'));
  const hedefYer = app.adminHedefYer && bosYerler.some((y) => y.id === app.adminHedefYer) ? app.adminHedefYer : bosYerler[0]?.id;

  el.innerHTML = `
  <div class="kart" style="margin-bottom:12px"><h3>Yönetim merkezi <span class="sag soluk">Her değişiklik anında işler · Deney Lab ile önce sınayabilirsiniz</span></h3>
    <div class="satir"><button class="btn" id="a-kaydet">💾 Kaydet</button><button class="btn" id="a-yukle">📂 Yükle</button><button class="btn" id="a-indir">⬇ Kaydı dosyaya indir</button>
    <label class="btn" style="cursor:pointer">⬆ Dosyadan yükle<input type="file" id="a-dosya" accept=".json" hidden></label><button class="btn" id="a-csv">⬇ Aylık rapor CSV</button><button class="btn" id="a-csv-g">⬇ Günlük mağaza CSV</button>
    <button class="btn tehlike" id="a-sifirla">↺ Yeni oyun</button> Dünya adı (aynı ad, aynı dünya): <input id="a-tohum" aria-label="Dünya adı" value="${A.tohum}" style="width:130px">
    İleri sar: <input id="a-ileri-n" type="number" value="90" style="width:70px"> gün <button class="btn" id="a-ileri">⏩</button></div></div>

  ${bolum('🏬 Yeni mağaza aç', `${acikMag.length}/${A.sim.max_magaza} mağaza · kasa ${b.para(d.marka.kasa)}`, `
    <div class="izgara g2"><div class="form">
      <label class="tam">Konum<select id="y-yer">${bosYerler.map((y) => `<option value="${y.id}" ${y.id === hedefYer ? 'selected' : ''}>${y.ad} — ${KONUM_TURLERI[y.tur].ad}, ${s.ilce(y.ilce).ad} · ${s.yerTrafik(y)} kişi/gün geçer · ${p}${y.kira_m2}/m²</option>`).join('')}</select></label>
      <label>Büyüklük (m²)<select id="y-m2"></select></label>
      <label>Deneme kabini<input id="y-kabin" type="number" value="4" min="1" max="6"></label>
      <label>Kasa<input id="y-kasa" type="number" value="2" min="1" max="4"></label>
      <label>Vitrin/dekorasyon kalitesi<input id="y-vm" type="range" min="0.3" max="0.95" step="0.05" value="0.65"></label>
      <label>Tam zamanlı satış danışmanı<input id="y-sd" type="number" value="4" min="1" max="12"></label>
      <label>Yarı zamanlı satış danışmanı<input id="y-pt" type="number" value="1" min="0" max="6"></label>
      <label>Kurulum süresi (gün)<input id="y-kurulum" type="number" value="60" min="20" max="180"></label>
      <label>Açılış kampanyası (${p})<input id="y-kampanya" type="number" value="3000" step="500"></label>
    </div><div><div id="y-ozet" class="kart ic-kart"></div><button class="btn ana" id="y-ac" style="margin-top:10px">🎉 Kira sözleşmesini imzala ve kurulumu başlat</button>
    <p class="ipucu">Yeni mağaza açılışta olgun talebin ~%60'ıyla başlar (müşteri mağazayı tanıyıp alışkanlık edinir, çeşit yerele ayarlanır) ve ~14 ayda olgunlaşır; yakındaki mağazalarımızdan çalınan pay (yamyamlık) ve hâlo etkisi kendiliğinden ortaya çıkar. Literatür: yamyamlık ort. %13, ilk yıl olgun satışın 0,65–0,85'i (küçük zincir).</p></div></div>`, true)}

  ${bolum('🏪 Mevcut mağazalar', 'kabin, kasa, vitrin, kadro normu, hedef, kapatma', acikMag.map((m) => `
    <div class="kart ic-kart" style="margin-bottom:10px"><h3>${m.ad} <span class="etiket">${m.durum === 'acik' ? 'açık' : 'kurulumda'}</span> <span class="sag soluk">${m.m2} m² · kira ${b.para(m.kiraAylik)}/ay · vitrin %${Math.round((m.vitrin ?? m.vm) * 100)} · dekor %${Math.round((m.dekor ?? m.vm) * 100)}${m.isler?.length ? ` · ${m.isler.length} bekleyen iş` : ''}</span></h3>
      <div class="form form-4">
        <label>Deneme kabini (+£1.800/adet)<input type="number" min="1" max="6" value="${m.kabin}" data-m="${m.id}" data-alan="kabin"></label>
        <label>Kasa (+£2.500/adet)<input type="number" min="1" max="4" value="${m.kasaSayisi}" data-m="${m.id}" data-alan="kasaSayisi"></label>
        <label>Norm kadro: tam zamanlı satış danışmanı<input type="number" min="0" max="15" value="${m.norm.SD}" data-m="${m.id}" data-norm="SD"></label>
        <label>Norm kadro: yarı zamanlı satış danışmanı<input type="number" min="0" max="10" value="${m.norm.PT}" data-m="${m.id}" data-norm="PT"></label>
        <label>Norm: kasiyer<input type="number" min="0" max="5" value="${m.norm.KS || 0}" data-m="${m.id}" data-norm="KS"></label>
        <label>Aylık hedef büyümesi<input type="number" step="0.01" value="${m.hedefBuyume}" data-m="${m.id}" data-alan="hedefBuyume"></label>
        <label>Kira (${p}/ay, yeniden müzakere)<input type="number" min="0" step="100" value="${m.kiraAylik}" data-m="${m.id}" data-alan="kiraAylik"></label>
        <label>&nbsp;<div class="satir"><button class="btn kucuk" data-vm="${m.id}" title="Mobilya, aydınlatma, boya: dekor +25 puan. Vitrin değişimi personel işidir.">Mağaza yenileme · dekor (${b.para(m.m2 * 45)})</button><button class="btn kucuk" data-norm-doldur="${m.id}">Normu doldur (ilan aç)</button><button class="btn kucuk" data-sayim="${m.id}">Sayım yap</button><button class="btn kucuk tehlike" data-kapat="${m.id}">Kapat</button></div></label>
      </div></div>`).join('') + `<div class="satir">Müdür takası: <select id="t-a">${acikMag.map((m) => `<option value="${m.id}">${m.ad}</option>`).join('')}</select> ⇄ <select id="t-b">${acikMag.map((m, i) => `<option value="${m.id}" ${i === 1 ? 'selected' : ''}>${m.ad}</option>`).join('')}</select><button class="btn" id="t-yap">Müdürleri değiştir</button></div>`)}

  ${bolum('👔 Marka & fiyat', 'fiyat konumu, kategori fiyatları, kalite, merkez giderleri', `<div class="form">
    ${alan(app, 'marka.ad', 'Marka adı', 'text')}
    ${alan(app, 'marka.fiyat_konumu', 'Genel fiyat konumu (tüm ürünler)', 'range', { min: 0.6, max: 1.6, step: 0.02, bicim: carp })}
    ${alan(app, 'marka.kalite', 'Ürün kalitesi (maliyet ↑, memnuniyet ↑, esneklik ↓)', 'range', { min: 0.2, max: 1, step: 0.05, bicim: yuzde })}
    ${alan(app, 'marka.merkez_gider_aylik', `Merkez ofis gideri (${p}/ay)`)}
    ${alan(app, 'marka.depo_maliyet_adet', `Lojistik maliyeti (${p}/adet)`, 'number', { step: 0.05 })}
    ${alan(app, 'marka.kredi_limiti', `Kredi limiti (${p})`)}
    ${alan(app, 'marka.faiz_yillik', 'Yıllık faiz (eksi kasada)', 'number', { step: 0.01 })}

    ${alan(app, 'ekonomi.temettu_aktif', 'Fazla nakdi ortaklara temettü olarak dağıt (çeyreklik)', 'checkbox')}
    ${alan(app, 'ekonomi.temettu_hedef_kasa', `Elde tutulacak hedef kasa (${p})`, 'number', { step: 50000 })}
    ${alan(app, 'ekonomi.temettu_orani', 'Hedefi aşan nakdin dağıtılan payı', 'range', { min: 0, max: 1, step: 0.05, bicim: yuzde })}
    <label>Toplam dağıtılan temettü<b class="deger">${b.para(d.marka.temettuToplam || 0)}</b></label>
    ${KATEGORILER.map((k) => alan(app, 'fiyat.' + k.id, `${k.ad} fiyat çarpanı (liste ${p}${k.fiyat})`, 'range', { min: 0.5, max: 1.8, step: 0.05, bicim: carp })).join('')}
  </div>`)}

  ${bolum('📣 Pazarlama, sadakat, online', 'kanal bütçeleri, üyelik programı, e-ticaret', `<div class="form">
    ${[['sosyal', 'Sosyal medya'], ['acik_hava', 'Açık hava (billboard)'], ['influencer', 'Influencer'], ['crm', 'CRM / e-posta'], ['yerel_etkinlik', 'Yerel etkinlik'], ['online_reklam', 'Online reklam']].map(([k, ad]) => alan(app, 'pazarlama.' + k, `${ad} — aylık bütçe`, 'range', { min: 0, max: 15000, step: 100, bicim: paraB })).join('')}
    ${alan(app, 'sadakat.aktif', 'Sadakat programı açık', 'checkbox')}
    ${alan(app, 'sadakat.uye_yakalama', 'Kasada üye yapma oranı', 'range', { min: 0, max: 0.6, step: 0.01, bicim: yuzde })}
    ${alan(app, 'sadakat.indirim', 'Üye indirimi', 'range', { min: 0, max: 0.2, step: 0.01, bicim: yuzde })}
    ${alan(app, 'sadakat.tekrar_ziyaret_carpani', 'Üye tekrar ziyaret çarpanı', 'number', { step: 0.05 })}
    ${alan(app, 'online.aktif', 'Online mağaza açık', 'checkbox')}
    ${alan(app, 'online.iade_orani', 'Online iade oranı', 'range', { min: 0, max: 0.5, step: 0.01, bicim: yuzde })}
    ${alan(app, 'online.kargo_maliyet', `Kargo maliyeti (${p}/sipariş)`, 'number', { step: 0.1 })}
    ${alan(app, 'online.magazaya_iade_payi', 'İadelerin mağazaya getirilme payı (trafik yaratır)', 'number', { step: 0.05 })}
  </div>`)}

  ${bolum('🏷 Kampanyalar & indirim', `${A.indirim.kampanyalar.length} planlı kampanya`, `
    <div class="form">${alan(app, 'indirim.sezon_sonu', 'Otomatik sezon sonu indirimi', 'checkbox')}${alan(app, 'indirim.sezon_sonu_oran', 'Sezon sonu indirim oranı', 'range', { min: 0.1, max: 0.6, step: 0.05, bicim: yuzde })}${alan(app, 'indirim.sezon_sonu_gun', 'Sezon sonu süresi (gün)')}</div>
    <h3 style="margin-top:14px">Yeni kampanya</h3><div class="form form-4">
      <label>Ad<input id="k-ad" value="Hafta sonu fırsatı"></label><label>Başlangıç<input id="k-bas" type="date" value="${tarihEkle(d.tarih, 1)}"></label><label>Bitiş<input id="k-bit" type="date" value="${tarihEkle(d.tarih, 4)}"></label><label>İndirim oranı<input id="k-oran" type="number" step="0.05" value="0.2"></label>
      <label class="tam">Kategoriler (boş = hepsi)<div class="satir">${KATEGORILER.map((k) => `<label class="satir" style="flex-direction:row"><input type="checkbox" class="k-kat" value="${k.id}"> ${k.ad}</label>`).join('')}</div></label>
      <label class="tam">Mağazalar (boş = hepsi)<div class="satir">${acikMag.map((m) => `<label class="satir" style="flex-direction:row"><input type="checkbox" class="k-mag" value="${m.id}"> ${m.ad}</label>`).join('')}</div></label>
    </div><button class="btn ana" id="k-ekle">Kampanyayı planla</button>
    <div id="k-liste" style="margin-top:10px">${A.indirim.kampanyalar.map((k, i) => `<div class="satir">📣 <b>${esc(k.ad)}</b> ${esc(k.baslangic)} → ${esc(k.bitis)} · %${Math.round(k.oran * 100)} · ${k.kategoriler.length ? esc(k.kategoriler.join(', ')) : 'tüm ürünler'} · ${k.magazalar.length ? esc(k.magazalar.join(', ')) : 'tüm mağazalar'} <button class="btn kucuk tehlike" data-ksil="${i}">sil</button></div>`).join('') || '<p class="soluk">Planlı kampanya yok.</p>'}</div>`)}

  ${bolum('📦 Satın alma & stok', 'otomatik yenileme, kapsama, tedarik, sayım, manuel sipariş', `<div class="form">
    ${alan(app, 'satin_alma.politika', 'Stok politikası', 'select', { secenek: [['otomatik', 'Otomatik (tahmine göre)'], ['manuel', 'Manuel (yalnız koleksiyon + elle)']] })}
    ${alan(app, 'satin_alma.kapsama_gun_hedef', 'Mağaza stok hedefi (gün)')}
    ${alan(app, 'satin_alma.depo_kapsama_gun', 'Depo güvenlik kapsaması (gün)')}
    ${alan(app, 'satin_alma.tedarik_suresi_gun', 'Tedarikçi teslim süresi (gün)')}
    ${alan(app, 'satin_alma.sevk_suresi_gun', 'Depo → mağaza sevk süresi (gün)')}
    ${alan(app, 'satin_alma.sayim_araligi_gun', 'Döngüsel sayım aralığı (gün)')}
    </div><h3 style="margin-top:14px">Manuel işlem</h3><div class="satir">Kategori <select id="s-kat">${KATEGORILER.map((k) => `<option value="${k.id}">${k.ad}</option>`).join('')}</select> Adet <input id="s-adet" type="number" value="500" style="width:90px">
    <button class="btn" id="s-siparis">Tedarikçiden sipariş ver</button> veya mağazaya sevk et: <select id="s-mag">${acikMag.map((m) => `<option value="${m.id}">${m.ad}</option>`).join('')}</select><button class="btn" id="s-sevk">Sevk et</button></div>`)}

  ${bolum('🧑‍💼 İnsan kaynakları & vardiya', 'ücret, prim, işe alım, eğitim, terfi, saatler', `<div class="form">
    ${alan(app, 'insan_kaynaklari.piyasa_ucret_carpani', 'Piyasa ücret seviyesi (yeni alımlar)', 'range', { min: 0.7, max: 1.5, step: 0.05, bicim: carp })}
    <label>&nbsp;<button class="btn" id="ik-zam">Tüm kadroya %10 zam yap</button></label>
    ${alan(app, 'insan_kaynaklari.prim_sistemi', 'Prim sistemi', 'select', { secenek: [['hedef', 'Hedef tutunca havuz'], ['ciro_payi', 'Ciro payı (her ay)'], ['yok', 'Prim yok']] })}
    ${alan(app, 'insan_kaynaklari.prim_havuzu_orani', 'Prim havuzu (ciro oranı)', 'range', { min: 0, max: 0.06, step: 0.005, bicim: yuzde })}
    ${alan(app, 'insan_kaynaklari.ise_alim_butcesi', 'İşe alım bütçesi (süre ↓, aday kalitesi ↑)', 'range', { min: 0.5, max: 2.5, step: 0.1, bicim: carp })}
    ${alan(app, 'insan_kaynaklari.fazla_mesai_carpani', 'Fazla mesai ücret çarpanı', 'number', { step: 0.1 })}
    ${alan(app, 'insan_kaynaklari.yillik_zam', 'Yıllık kıdem zammı (performansla ±%1,5)', 'range', { min: 0, max: 0.08, step: 0.005, bicim: yuzde })}
    ${alan(app, 'insan_kaynaklari.ucret_bandi_tavan', 'Ücret bandı tavanı (rol tabanının katı)', 'range', { min: 1, max: 2, step: 0.05, bicim: carp })}
    ${alan(app, 'insan_kaynaklari.egitim_programi', 'Aylık akademi programı', 'checkbox')}
    ${alan(app, 'insan_kaynaklari.performans_cikarma', 'Düşük performansı otomatik çıkar', 'checkbox')}
    ${alan(app, 'insan_kaynaklari.ic_terfi', 'Boşalan yönetici yerine iç terfi', 'checkbox')}
    ${alan(app, 'vardiya.politika', 'Vardiya planlama', 'select', { secenek: [['trafik', 'Trafiğe göre (tepe saat ağırlıklı)'], ['esit', 'Eşit (sabah/akşam yarı yarıya)']] })}
    ${alan(app, 'vardiya.acilis', 'Açılış saati (6–20)', 'number', { min: 6, max: 20, step: 1 })}
    ${alan(app, 'vardiya.kapanis', 'Kapanış saati (en geç 24)', 'number', { min: 7, max: 24, step: 1 })}
  </div><h3 style="margin-top:14px">Açık pozisyonlar ve adaylar (elle işe al)</h3><div id="ik-poz"></div>`)}

  ${bolum('🧾 Bordro & iş hukuku', 'brüt/net, SGK işveren payı, yan haklar, deneme süresi, işe alım maliyeti', `<div class="form">
    ${alan(app, 'bordro.brut_net_orani', 'Brüt / net oranı (2026 asgari: 33.030 / 28.075,5)', 'number', { step: 0.005 })}
    ${alan(app, 'bordro.sgk_isveren_orani', 'SGK işveren payı (teşvik sonrası)', 'range', { min: 0.15, max: 0.25, step: 0.0025, bicim: yuzde })}
    ${alan(app, 'bordro.yan_hak_orani', 'Yan haklar / net ücret (yemek, yol)', 'range', { min: 0, max: 0.6, step: 0.01, bicim: yuzde })}
    ${alan(app, 'insan_kaynaklari.deneme_suresi_gun', 'Deneme süresi (gün, yasal üst sınır 60)', 'number')}
    ${alan(app, 'insan_kaynaklari.ise_alim_ilan', `İşe alım ilan & mülakat (${p}/kişi)`, 'number', { step: 5 })}
    ${alan(app, 'insan_kaynaklari.kiyafet', `Çalışma kıyafeti (${p}/kişi)`, 'number', { step: 5 })}
    ${alan(app, 'insan_kaynaklari.oryantasyon_gun', 'Oryantasyon (gün, sahada sayılmaz)', 'number')}
  </div><p class="ipucu">Kıdem tazminatı: ≥1 yıl çalışana her yıl için 30 günlük giydirilmiş brüt (işveren feshi, emeklilik, askerlik, kadın çalışanın evlilikten sonraki 1 yıl içinde ayrılması). İhbar: 2/4/6/8 hafta. Kullanılmamış yıllık izin her çıkışta ödenir. Yıllık izin 14/20/26 gün (4857 md.17, 53, 59; 1475 md.14).</p>`)}

  ${bolum('🛠 Mağaza operasyonu', 'vitrin döngüsü, malzeme, raf kapasitesi, POS, ambalaj, ortak alan, enerji', `<div class="form">
    ${alan(app, 'operasyon.vitrin_degisim_gun', 'Vitrin değişim döngüsü (gün; sektör 14–42)', 'number')}
    ${alan(app, 'operasyon.vitrin_malzeme', `Vitrin malzemesi (${p}/değişim + m² × 0,4)`, 'number', { step: 5 })}
    ${alan(app, 'operasyon.koleksiyon_malzeme', `Koleksiyon geçişi malzemesi (${p})`, 'number', { step: 10 })}
    ${alan(app, 'operasyon.mesaiyle_tamamla_gun', 'Bitmeyen işi fazla mesaiyle tamamla (gün sonra)', 'number')}
    ${alan(app, 'operasyon.raf_kapasite_m2', 'Raf kapasitesi (adet/m²; fazlası arka depoda)', 'number', { step: 0.5 })}
    ${alan(app, 'operasyon.rafa_dizme_dk', 'Rafa dizme (dk/adet)', 'number', { step: 0.1 })}
    ${alan(app, 'operasyon.pos_orani', 'POS komisyonu (ciro oranı)', 'range', { min: 0, max: 0.03, step: 0.001, bicim: yuzde })}
    ${alan(app, 'operasyon.ambalaj_islem', `Poşet/ambalaj (${p}/işlem)`, 'number', { step: 0.02 })}
    ${alan(app, 'operasyon.enerji_m2', `Enerji (${p}/m²/ay)`, 'number', { step: 0.1 })}
    ${alan(app, 'operasyon.ortak_alan_m2.avm', `AVM ortak alan gideri (${p}/m²/ay)`, 'number', { step: 0.1 })}
    ${alan(app, 'operasyon.ortak_alan_m2.cadde', `Cadde ortak gider (${p}/m²/ay)`, 'number', { step: 0.1 })}
    ${alan(app, 'operasyon.ortak_alan_m2.outlet', `Outlet ortak alan (${p}/m²/ay)`, 'number', { step: 0.1 })}
  </div><p class="ipucu">Vitrin kendiliğinden yenilenmez: döngü dolunca mağazaya iş açılır, boştaki personel yapar; kaliteyi görsel becerisi belirler. Kalabalık ve kısa kadroda iş gecikir, ürün arka depoda kalır. [Ton 2009; MSOM 2020]</p>`)}

  ${bolum('🎚 Senaryo (stres testi)', 'zorlu pazar, durgunluk, belirsiz konumlar', `<div class="satir">
    <button class="btn" data-senaryo="zorlu">Zorlu pazar</button><button class="btn" data-senaryo="durgunluk">18 ay durgunluk</button><button class="btn" data-senaryo="belirsiz">Belirsiz konumlar (±%40)</button></div>
    <p class="ipucu">Varsayılan dünya gerçek perakende verilerine göre ayarlıdır: zincir yılda mağazalarının yalnız ~%0,5'ini kapatıyor, kalıcı zarar nadir. Senaryolar bunu sınamak içindir. <b>Zorlu pazar</b>: kira +%25, ücret +%10, enerji +%40, ortak alan +%30, iki güçlü hızlı moda rakibi. İkişer yıllık üç denemede mağaza katkı marjı %24 → %12, mağaza-ayların %14'ü zararda. <b>Belirsiz konumlar</b>: yeni yerin gerçek talebi açılış tahmininden ±%40 sapar. Uygulanan senaryo geri alınmaz; önce Kaydet ya da Deney Lab'da deneyin.</p>`)}

  ${bolum('🌦 Pazar & çevre', 'hava, ekonomi, rakipler, yeni konumlar', `<div class="form">
    <label>Havayı zorla<select id="c-hava"><option value="">Doğal (mevsime göre)</option>${Object.entries(HAVA_AD).map(([k, a]) => `<option value="${k}" ${A.hava.zorla === k ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
    <label>Zorlanan sıcaklık (°C)<input id="c-sicak" type="number" value="${A.hava.sicaklik ?? 15}"></label>
    ${alan(app, 'ekonomi.guven_endeksi', 'Tüketici güven endeksi (taban)', 'range', { min: 0.6, max: 1.4, step: 0.02, bicim: carp })}
    ${alan(app, 'sim.dinamik_dunya', 'Yaşayan dünya: ekonomi döngüsü, rakip açılış/kapanışı, semtlerin yükselişi/düşüşü, 5 yılda bir kira yenileme', 'checkbox')}
    <label>Etkin güven endeksi<b class="deger">${s.eko().toFixed(2)}${d.ekonomi?.resesyon > 0 ? ` · durgunluk (${d.ekonomi.resesyon} ay kaldı)` : ''}</b></label>
  </div>
  <h3 style="margin-top:14px">Konumların durumu <span class="soluk">(dinamik dünyada semtler yükselir ve düşer)</span></h3><div>${d.sehir.yerler.map((y) => { const c = s.ayar.sim.dinamik_dunya === false ? 1 : (y.canlilik ?? 1); return `<div class="satir">${c < 0.8 ? '📉' : c > 1.2 ? '📈' : '▫️'} <b>${esc(y.ad)}</b> · taban ${y.gecen} → bugün <b>${s.yerTrafik(y)}</b> kişi/gün <span class="${c < 1 ? 'az' : 'art'}">(${c >= 1 ? '+' : ''}${Math.round((c - 1) * 100)}%)</span> · ${esc(s.ilce(y.ilce).ad)} talebi ×${(s.ilce(y.ilce).talep ?? 1).toFixed(2)}${d.magazalar.some((m) => m.yer === y.id && m.durum !== 'kapali') ? ' · <span class="etiket">mağazamız</span>' : ''}</div>`; }).join('')}</div>
  <h3 style="margin-top:14px">Rakipler</h3><div>${d.rakipler.map((r) => `<div class="satir">${r.aktif ? '🟢' : '⚫'} <b>${esc(r.ad)}</b> · ${esc(s.yer(r.yer)?.ad)} · çekim ×${r.cekim} · fiyat ×${r.fiyat} ${r.aktif ? `<button class="btn kucuk tehlike" data-rsil="${esc(r.id)}">kapat</button>` : ''}</div>`).join('')}</div>
  <div class="satir" style="margin-top:8px">Yeni rakip: <input id="r-ad" value="Yeni Moda E" style="width:120px"> konum <select id="r-yer">${d.sehir.yerler.map((y) => `<option value="${y.id}">${y.ad}</option>`).join('')}</select> çekim <input id="r-cekim" type="number" step="0.1" value="1.0" style="width:60px"> fiyat <input id="r-fiyat" type="number" step="0.05" value="0.85" style="width:60px"><button class="btn" id="r-ekle">Rakip aç</button></div>
  <h3 style="margin-top:14px">Yeni aday konum ekle</h3><div class="satir">Ad <input id="l-ad" value="Yeni AVM" style="width:120px"> İlçe <select id="l-ilce">${d.sehir.ilceler.map((i) => `<option value="${i.id}">${i.ad}</option>`).join('')}</select> Tür <select id="l-tur"><option value="avm">AVM</option><option value="cadde">Cadde</option><option value="outlet">Outlet</option></select> Geçen/gün <input id="l-gecen" type="number" value="2400" style="width:80px"> Kira/m² <input id="l-kira" type="number" value="16" style="width:60px"><button class="btn" id="l-ekle">Konumu ekle</button></div>`)}

  ${bolum('🧠 Müşteri davranışı & model (uzman)', 'dönüşüm, yardım, sabır, esneklik, mesafe', `<div class="form">
    ${alan(app, 'musteri.donusum_tabani', 'Taban dönüşüm oranı', 'range', { min: 0.05, max: 0.35, step: 0.01, bicim: yuzde })}
    ${alan(app, 'musteri.yardim_istegi', 'Yardım isteyen müşteri payı', 'range', { min: 0.1, max: 0.8, step: 0.02, bicim: yuzde })}
    ${alan(app, 'musteri.yardim_etkisi', 'Yardımın dönüşüme etkisi', 'range', { min: 0, max: 1.2, step: 0.05, bicim: yuzde })}
    ${alan(app, 'musteri.sabir_kasa_dk', 'Kasa kuyruğu sabrı (dk)')}
    ${alan(app, 'musteri.fiyat_esnekligi', 'Fiyat esnekliği (literatür −1,5…−3,0)', 'number', { step: 0.1, min: -10, max: 0 })}
    ${alan(app, 'musteri.upt_taban', 'Sepet büyüklüğü tabanı (adet)', 'number', { step: 0.05 })}
    ${alan(app, 'sim.yamyamlik_lambda', 'Mesafenin etkisi (yüksek = yakındaki mağaza seçilir)', 'range', { min: 1, max: 3, step: 0.1, bicim: (v) => Number(v).toFixed(1) })}
    ${alan(app, 'sim.dis_secenek', 'Dış seçenek ağırlığı (düşük = mağazalar birbirinden daha çok çalar)', 'range', { min: 4, max: 30, step: 1 })}
    ${alan(app, 'sim.konum_belirsizligi', 'Yeni konum talep belirsizliği (1 SD; 0 = tahmin kusursuz)', 'range', { min: 0, max: 0.5, step: 0.02, bicim: yuzde })}
    ${alan(app, 'sim.rampa_ay', 'Yeni mağaza olgunlaşma süresi (ay; açılışta talep %60, ~bu sürede olgunlaşır)', 'number', { step: 1, min: 1 })}
    ${alan(app, 'sim.yerel_sok', 'Aylık yerel talep şoku (1 SD; AVM etkinliği, yol çalışması vb.)', 'range', { min: 0, max: 0.3, step: 0.01, bicim: yuzde })}
    ${alan(app, 'sim.hedefli_katsayi', 'Hedefli ziyaret katsayısı (marka için gelen müşteri; yüksek = yamyamlık ↑)', 'number', { step: 0.0001 })}
    ${alan(app, 'sim.giris_katsayi', 'Vitrinden giriş katsayısı (yoldan geçenin içeri girme tabanı)', 'number', { step: 0.0005 })}
    ${alan(app, 'sim.max_magaza', 'Azami mağaza sayısı', 'number', { min: 1, max: 50, step: 1 })}
  </div><p class="ipucu">Varsayılan değerler toplu perakende istatistiklerinden ve akademik çalışmalardan gelir. Değiştirirseniz sonuçlar gerçeğe uzaklaşabilir; farkı Deney Lab'da görün.</p>`)}
  `;

  // ---- bağlamalar ----
  el.querySelectorAll('[data-yol]').forEach((inp) => {
    const ev = inp.dataset.tur === 'range' ? 'input' : 'change';
    inp.addEventListener(ev, () => {
      const yol = inp.dataset.yol; let v;
      if (inp.dataset.tur === 'checkbox') v = inp.checked; else if (inp.dataset.tur === 'number' || inp.dataset.tur === 'range') v = alanSayisi(inp, al(s.ayar, yol)); else v = inp.value;
      koy(s.ayar, yol, v);
      const dd = el.querySelector('#ad-' + yol.replace(/\./g, '-') + '-d'); if (dd) dd.textContent = BICIM[yol] ? BICIM[yol](v) : v;
      if (ev === 'change') app.bildir(`Ayar güncellendi: ${inp.closest('label').firstChild.textContent.trim()}`);
    });
  });
  const $ = (q) => el.querySelector(q);
  $('#a-kaydet').onclick = () => app.kaydet();
  $('#a-yukle').onclick = () => app.yukle();
  $('#a-indir').onclick = () => app.dosyaIndir(`magaza-studio-${d.tarih}.json`, s.kaydet());
  $('#a-dosya').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const sYuk = Simulasyon.yukle(await f.text());
      if (!sYuk.d?.magazalar || !sYuk.d?.ayar) throw new Error('Kayıt dosyası eksik ya da bozuk');
      app.sim = sYuk;
      app.sonKronikSeq = sYuk.d.kronikSeq || sYuk.d.kronik.length;
      if (!sYuk.magaza(app.seciliMagaza)) app.seciliMagaza = sYuk.aktifMagazalar()[0]?.id || sYuk.d.magazalar[0]?.id || 'M1';
      app.sekmeAc('admin', true);
      app.bildir('Dosyadan yüklendi.');
    } catch (err) {
      app.bildir('⚠ Kayıt dosyası okunamadı: ' + (err?.message || 'bozuk JSON'));
    } finally { e.target.value = ''; }
  };
  $('#a-csv').onclick = () => {
    const sat = ['ay,magaza,ciro,hedef,hgo,kar,giren,donusum,atv,upt,personel,ayrilan,nps,kira_orani,personel_orani'];
    for (const m of d.magazalar) for (const a of m.aylik) sat.push([a.ay, m.ad, Math.round(a.ciro), a.hedef, a.hgo.toFixed(3), Math.round(a.kar), a.giren, a.donusum.toFixed(4), a.atv.toFixed(2), a.upt.toFixed(2), a.personelSayisi, a.ayrilan, a.nps ?? '', a.kiraOrani.toFixed(3), a.personelOrani.toFixed(3)].join(','));
    app.dosyaIndir('aylik_rapor.csv', '﻿' + sat.join('\n'), 'text/csv');
  };
  $('#a-csv-g').onclick = () => {
    const kol = ['tarih', 'gecen', 'giren', 'islem', 'adet', 'ciro', 'donusum', 'atv', 'upt', 'yardimOrani', 'kayipStok', 'kayipKuyruk', 'ortBekleme', 'nps', 'personelSaat', 'splh', 'hava'];
    const sat = ['magaza,' + kol.join(',')];
    for (const m of d.magazalar) for (const g of m.gunluk) sat.push(m.ad + ',' + kol.map((k) => (typeof g[k] === 'number' ? +g[k].toFixed(4) : g[k] ?? '')).join(','));
    app.dosyaIndir('gunluk_magaza.csv', '﻿' + sat.join('\n'), 'text/csv');
  };
  $('#a-sifirla').onclick = () => { if (!confirm('Yeni oyun başlatılsın mı? Kaydedilmemiş ilerleme kaybolur.')) return; const a = varsayilanAyarlar(); a.tohum = $('#a-tohum').value || a.tohum; app.yeniSim({ ayarlar: a }); app.sekmeAc('admin', true); };
  $('#a-ileri').onclick = () => app.hizliIleri(Math.round(sayiAl($('#a-ileri-n').value, 30, 1, 3650)));

  // Yeni mağaza
  const yerSec = () => s.yer($('#y-yer')?.value);
  const m2Doldur = () => { const y = yerSec(); if (!y) return; $('#y-m2').innerHTML = y.m2.map((v, i) => `<option value="${v}" ${i === 1 ? 'selected' : ''}>${v} m²</option>`).join(''); ozet(); };
  const ozet = () => {
    const y = yerSec(); if (!y) { $('#y-ozet').innerHTML = '<p class="soluk">Boş konum yok. Pazar & çevre bölümünden yeni konum ekleyebilirsiniz.</p>'; return; }
    const m2 = Number($('#y-m2').value), vm = Number($('#y-vm').value), sd = Number($('#y-sd').value), pt = Number($('#y-pt').value);
    const capex = m2 * 210 * (0.6 + vm * 0.8), kira = m2 * y.kira_m2, dep = kira * 3;
    const ucret = ROLLER.MM.ucret + ROLLER.MY.ucret + sd * ROLLER.SD.ucret + pt * ROLLER.SD.ucret * 0.55;
    const bd = s.ayar.bordro || {}; const isverene = ucret * ((bd.brut_net_orani ?? 1.176) * (1 + (bd.sgk_isveren_orani ?? 0.2175)) + (bd.yan_hak_orani ?? 0.39)); // net → brüt + SGK + yan hak
    const yakin = d.magazalar.filter((m) => m.durum === 'acik').map((m) => ({ m, km: Math.hypot(s.yer(m.yer).x - y.x, s.yer(m.yer).y - y.y) * 0.18 })).sort((a, c) => a.km - c.km)[0];
    const rakip = d.rakipler.filter((r) => r.aktif && r.yer === y.id);
    $('#y-ozet').innerHTML = `<h3>Yatırım özeti</h3><dl class="kisi-kart"><dt>Dekorasyon & kurulum</dt><dd>${b.para(capex)}</dd><dt>Depozito (3 ay kira)</dt><dd>${b.para(dep)}</dd><dt>Açılış kampanyası</dt><dd>${b.para(Number($('#y-kampanya').value))}</dd><dt><b>Toplam nakit çıkışı</b></dt><dd><b>${b.para(capex + dep + Number($('#y-kampanya').value))}</b></dd>
      <dt>Aylık kira</dt><dd>${b.para(kira)}</dd><dt>Aylık personel (işverene)</dt><dd>${b.para(isverene)} <span class="soluk">net ${b.para(ucret)}</span></dd><dt>Günlük geçen trafik</dt><dd>${s.yerTrafik(y)} kişi${y.semtDurum === "dusus" ? " <span class=\"etiket kirmizi\">gözden düşüyor</span>" : y.semtDurum === "yukselis" ? " <span class=\"etiket\">yükselişte</span>" : ""}</dd><dt>İlçe nüfusu / gelir</dt><dd>${s.ilce(y.ilce).nufus.toLocaleString('tr-TR')} · ×${s.ilce(y.ilce).gelir}</dd>
      <dt>İlçede bilinirlik</dt><dd>%${Math.round(d.marka.bilinirlik[y.ilce] * 100)}</dd><dt>En yakın mağazamız</dt><dd>${yakin ? `${yakin.m.ad} (${yakin.km.toFixed(1).replace('.', ',')} km) ${yakin.km < 3 ? '<span class="etiket kirmizi">yamyamlık riski</span>' : ''}` : '—'}</dd><dt>Aynı yerde rakip</dt><dd>${rakip.length ? rakip.map((r) => r.ad).join(', ') : 'yok'}</dd>
      <dt>Tahmin belirsizliği</dt><dd class="soluk">gerçek talep ±%${Math.round((s.ayar.sim.konum_belirsizligi ?? 0.22) * 100)} sapabilir; 6 ay sonra belli olur</dd><dt>Kasa sonrası</dt><dd class="${d.marka.kasa - capex - dep < 0 ? 'az' : ''}">${b.para(d.marka.kasa - capex - dep - Number($('#y-kampanya').value))}</dd></dl>`;
  };
  if ($('#y-yer')) { $('#y-yer').onchange = m2Doldur; ['#y-m2', '#y-vm', '#y-sd', '#y-pt', '#y-kampanya'].forEach((q) => $(q).addEventListener('input', ozet)); m2Doldur(); }
  $('#y-ac').onclick = () => {
    const r = s.yeniMagazaAc({ yer: $('#y-yer').value, m2: Number($('#y-m2').value), kabin: Number($('#y-kabin').value), kasa: Number($('#y-kasa').value), vm: Number($('#y-vm').value), sd: Number($('#y-sd').value), pt: Number($('#y-pt').value), kurulumGun: Number($('#y-kurulum').value), acilisKampanyasi: Number($('#y-kampanya').value) });
    if (r.hata) app.bildir('⚠ ' + r.hata); else { app.bildir('Sözleşme imzalandı! Kurulum başladı.'); app.adminHedefYer = null; app.sekmeAc('admin', true); }
  };
  // Mevcut mağazalar
  el.querySelectorAll('[data-alan]').forEach((inp) => inp.onchange = () => { const r = s.magazaGuncelle(inp.dataset.m, { [inp.dataset.alan]: inp.value }); inp.value = s.magaza(inp.dataset.m)[inp.dataset.alan]; app.bildir(r.maliyet ? `Güncellendi (yatırım ${b.para(r.maliyet)}).` : 'Güncellendi.'); });
  el.querySelectorAll('[data-norm]').forEach((inp) => inp.onchange = () => { s.magazaGuncelle(inp.dataset.m, { norm: { [inp.dataset.norm]: inp.value } }); inp.value = s.magaza(inp.dataset.m).norm[inp.dataset.norm]; app.bildir('Norm güncellendi. "Normu doldur" ile ilan açın.'); });
  el.querySelectorAll('[data-vm]').forEach((bt) => bt.onclick = () => { s.magazaGuncelle(bt.dataset.vm, { vmYenile: true }); app.bildir('Mağaza yenilendi (dekor).'); app.sekmeAc('admin', true); });
  el.querySelectorAll('[data-norm-doldur]').forEach((bt) => bt.onclick = () => { const r = s.normDoldur(bt.dataset.normDoldur); app.bildir(`${r.acilan} pozisyon açıldı.`); app.sekmeAc('admin', true); });
  el.querySelectorAll('[data-sayim]').forEach((bt) => bt.onclick = () => { s.sayimYap(bt.dataset.sayim); app.bildir('Sayım gün sonunda yapılacak.'); });
  el.querySelectorAll('[data-kapat]').forEach((bt) => bt.onclick = () => { if (!confirm('Mağaza kapatılsın mı? Kira cezası (6 ay) ödenir. Personel yalnız diğer mağazalardaki açık pozisyonlara geçer; kalanlar kıdem + ihbar + izin ücretiyle çıkar.')) return; const r = s.magazaKapat(bt.dataset.kapat); app.bildir(r.hata || 'Mağaza kapatıldı.'); app.sekmeAc('admin', true); });
  el.querySelectorAll('[data-senaryo]').forEach((bt) => bt.onclick = () => { if (!confirm(bt.textContent + ' senaryosu uygulansın mı? Geri alınmaz.')) return; const r = s.senaryoUygula(bt.dataset.senaryo); app.bildir(r.hata || 'Senaryo uygulandı: ' + bt.textContent); app.sekmeAc('admin', true); });
  if ($('#t-yap')) $('#t-yap').onclick = () => { const r = s.mudurTakas($('#t-a').value, $('#t-b').value); app.bildir(r.hata || 'Müdürler takas edildi.'); };
  // Kampanya
  $('#k-ekle').onclick = () => {
    const r = s.kampanyaEkle({ ad: $('#k-ad').value, baslangic: $('#k-bas').value, bitis: $('#k-bit').value, oran: Number($('#k-oran').value), kategoriler: [...el.querySelectorAll('.k-kat:checked')].map((x) => x.value), magazalar: [...el.querySelectorAll('.k-mag:checked')].map((x) => x.value) });
    if (r.hata) { app.bildir('⚠ ' + r.hata); return; }
    app.bildir('Kampanya planlandı.'); app.sekmeAc('admin', true);
  };
  el.querySelectorAll('[data-ksil]').forEach((bt) => bt.onclick = () => { s.kampanyaSil(Number(bt.dataset.ksil)); app.sekmeAc('admin', true); });
  // Stok
  $('#s-siparis').onclick = () => { const r = s.manuelSiparis($('#s-kat').value, Number($('#s-adet').value)); app.bildir(r.hata || 'Sipariş verildi.'); };
  $('#s-sevk').onclick = () => { const r = s.manuelSevk($('#s-mag').value, $('#s-kat').value, Number($('#s-adet').value)); app.bildir(r.hata || `${r.adet} adet sevk edildi.`); };
  // İK
  $('#ik-zam').onclick = () => { for (const k of Object.values(d.kisiler)) s.ucretDegistir(k.id, k.ucret * 1.1); app.bildir('Tüm kadroya %10 zam yapıldı.'); };
  const pozCiz = () => {
    $('#ik-poz').innerHTML = d.acikPozisyonlar.length ? d.acikPozisyonlar.map((pz) => {
      const ad = s.adayListesi(pz.magaza, pz.rol, pz.pt);
      return `<div class="kart ic-kart" style="margin-bottom:8px"><b>${esc(s.magaza(pz.magaza)?.ad)}</b> · ${ROLLER[pz.rol].ad} (${pz.pt ? 'yarı zamanlı' : 'tam zamanlı'}) · ${d.gun - pz.acilis} gündür açık · otomatik dolum ${Math.max(0, pz.dolum - d.gun)} gün sonra
        <table style="margin-top:6px"><tr><th>Aday</th><th>Yaş</th><th>Deneyim</th><th>Satış</th><th>Liderlik</th><th>Disiplin</th><th>Ücret beklentisi</th><th></th></tr>${ad.map((a) => `<tr><td>${a.ad}</td><td>${a.yas}</td><td>${Math.round(a.rolGun / 30)} ay</td><td>${Math.round(a.satis * 100)}</td><td>${Math.round(a.liderlik * 100)}</td><td>${Math.round(a.disiplin * 100)}</td><td>${b.para(a.ucret)}</td><td><button class="btn kucuk ana" data-al="${pz.magaza}|${pz.rol}|${pz.pt}|${a.id}">İşe al</button></td></tr>`).join('')}</table></div>`;
    }).join('') : '<p class="soluk">Açık pozisyon yok. Mevcut mağazalar bölümünde normu artırıp "Normu doldur" diyebilirsiniz.</p>';
    el.querySelectorAll('[data-al]').forEach((bt) => bt.onclick = () => { const [m, r, pt, id] = bt.dataset.al.split('|'); const x = s.adayIseAl(m, r, pt === 'true', id); app.bildir(x.hata || 'İşe alındı!'); pozCiz(); });
  };
  pozCiz();
  // Çevre
  $('#c-hava').onchange = (e) => { A.hava.zorla = e.target.value || null; A.hava.sicaklik = sayiAl($('#c-sicak').value, 15, -30, 50); app.bildir('Hava ayarı ertesi gün geçerli.'); };
  $('#c-sicak').onchange = (e) => { A.hava.sicaklik = sayiAl(e.target.value, 15, -30, 50); e.target.value = A.hava.sicaklik; };
  el.querySelectorAll('[data-rsil]').forEach((bt) => bt.onclick = () => { s.rakipKaldir(bt.dataset.rsil); app.sekmeAc('admin', true); });
  $('#r-ekle').onclick = () => { s.rakipEkle({ yer: $('#r-yer').value, ad: $('#r-ad').value, cekim: $('#r-cekim').value, fiyat: $('#r-fiyat').value }); app.bildir('Rakip açıldı.'); app.sekmeAc('admin', true); };
  $('#l-ekle').onclick = () => { s.yerEkle({ ad: $('#l-ad').value, ilce: $('#l-ilce').value, tur: $('#l-tur').value, gecen: $('#l-gecen').value, kira_m2: $('#l-kira').value }); app.bildir('Konum eklendi.'); app.sekmeAc('admin', true); };
}
