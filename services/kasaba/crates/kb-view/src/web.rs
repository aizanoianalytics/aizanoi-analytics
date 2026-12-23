//! Tarayıcı köprüsü: sunucudan gelen gzip açılmış Timeline JSON'ını WASM'a alır.
//! Tarayıcı salt okunurdur; yönetim komutları yalnız kimliği doğrulanmış sunucu
//! API'sine gönderilir, WASM içinde yerel olarak uygulanmaz.
use kb_run::Timeline;
use std::cell::RefCell;

/// Sunucu gövdesi için üst sınır (açılmış JSON).
pub const MAX_STATE_BYTES: usize = 32 * 1024 * 1024;

thread_local! {
    static PENDING: RefCell<Option<Timeline>> = const { RefCell::new(None) };
}

/// Aynı sürümdeki geçerli Timeline JSON'ını çözer; eksik/yarım durumu reddeder.
pub fn parse_timeline_json(bytes: &[u8]) -> Result<Timeline, String> {
    if bytes.is_empty() {
        return Err("durum gövdesi boş".to_owned());
    }
    if bytes.len() > MAX_STATE_BYTES {
        return Err(format!(
            "durum gövdesi çok büyük ({} bayt, sınır {MAX_STATE_BYTES})",
            bytes.len()
        ));
    }
    let raw: serde_json::Value =
        serde_json::from_slice(bytes).map_err(|e| format!("durum JSON çözülemedi: {e}"))?;
    let version = raw
        .get("version")
        .and_then(|v| v.as_u64())
        .map(|v| v as u32)
        .unwrap_or(0);
    if version != kb_run::VERSION {
        return Err(format!(
            "uyumsuz checkpoint sürümü: v{version} (beklenen v{})",
            kb_run::VERSION
        ));
    }
    let state: Timeline = serde_json::from_value(raw)
        .map_err(|e| format!("durum checkpoint'i çözülemedi: {e}"))?;
    if state.sim().format_version() != kb_core::SIM_FORMAT_VERSION {
        return Err(format!(
            "uyumsuz simülasyon sürümü: {} (beklenen {})",
            state.sim().format_version(),
            kb_core::SIM_FORMAT_VERSION
        ));
    }
    if state.history.is_empty() {
        return Err("checkpoint geçmişi boş".to_owned());
    }
    if state.seen.tick > state.sim().tick() {
        return Err("checkpoint 'görülen' tiki simülasyondan ileride".to_owned());
    }
    Ok(state)
}

/// Animasyon döngüsünün (`Live::poll_watch`) alacağı yeni durum.
pub fn take_pending() -> Option<Timeline> {
    PENDING.with(|slot| slot.borrow_mut().take())
}

thread_local! {
    static CONNECTED: std::cell::Cell<bool> = const { std::cell::Cell::new(false) };
    /// Son sunucu durumundaki dış dünya kasası (kuruş); bilinmiyorsa -1.
    static EXTERNAL_FUND: std::cell::Cell<f64> = const { std::cell::Cell::new(-1.0) };
}

/// Göç formu için son sunucu durumundaki dış kasa (kuruş).
pub fn note_external_fund(state: &Timeline) {
    EXTERNAL_FUND.with(|c| c.set(state.sim().external_coins() as f64));
}

/// İlk gerçek durum uygulandığında çağrılır.
pub fn mark_connected() {
    CONNECTED.with(|c| c.set(true));
}

#[cfg(target_arch = "wasm32")]
mod exports {
    use super::*;

    /// JS: `kb_state_alloc(len)` ile tam `len` baytlık sıfırlanmış WASM buffer'ı
    /// ayırır, JSON baytlarını yazar, sonra aynı `ptr` ve `len` ile
    /// `kb_state_apply` çağırır. Dönüş: geçersiz istekte null, aksi hâlde
    /// `Box<[u8]>` sahipliğinden `Box::into_raw` ile bırakılmış işaretçi.
    #[no_mangle]
    pub extern "C" fn kb_state_alloc(len: usize) -> *mut u8 {
        if len == 0 || len > MAX_STATE_BYTES {
            return std::ptr::null_mut();
        }
        let bytes = vec![0u8; len].into_boxed_slice();
        Box::into_raw(bytes) as *mut u8
    }

    /// JS'nin `kb_state_alloc` dönüşünü aynı `len` ile devrettiği nokta.
    /// Sahiplik Rust'a geçer: allocation, JSON kabul edilse de reddedilse de
    /// tam olarak bir kez geri alınıp bırakılır. Dönüş: 0 kabul, 1 hata.
    ///
    /// # Safety
    /// `ptr`, aynı `len` ile `kb_state_alloc` tarafından döndürülmüş ve henüz
    /// serbest bırakılmamış bir allocation olmalıdır. `len` `MAX_STATE_BYTES`'i
    /// aşmamalıdır; geçersiz çağrıda allocation geri alınamaz ve 1 döner.
    #[no_mangle]
    pub extern "C" fn kb_state_apply(ptr: *mut u8, len: usize) -> i32 {
        if ptr.is_null() || len == 0 || len > MAX_STATE_BYTES {
            return 1;
        }
        // `kb_state_alloc` ile aynı uzunluk: Box<[u8]> düzeni birebir aynıdır.
        // `bytes` bu işlevin her dönüş yolunda bir kez düşer; sızıntı yoktur.
        let raw = std::ptr::slice_from_raw_parts_mut(ptr, len);
        let bytes = unsafe { Box::from_raw(raw) };
        match parse_timeline_json(&bytes[..]) {
            Ok(state) => {
                note_external_fund(&state);
                PENDING.with(|slot| *slot.borrow_mut() = Some(state));
                0
            }
            Err(_) => 1,
        }
    }

    /// JS: göç formunun para üst sınırı (kuruş); durum gelmediyse -1.
    #[no_mangle]
    pub extern "C" fn kb_external_fund() -> f64 {
        EXTERNAL_FUND.with(std::cell::Cell::get)
    }

    /// JS arayüz kapısı: ilk gerçek durum uygulandı mı?
    #[no_mangle]
    pub extern "C" fn kb_view_connected() -> i32 {
        i32::from(CONNECTED.with(std::cell::Cell::get))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn valid_state_json() -> serde_json::Value {
        let timeline = Timeline::new(7);
        serde_json::to_value(&timeline).unwrap()
    }

    #[test]
    fn timeline_json_roundtrip_accepted() {
        let raw = serde_json::to_vec(&valid_state_json()).unwrap();
        let parsed = parse_timeline_json(&raw).expect("geçerli checkpoint");
        assert_eq!(parsed.sim().tick(), 0);
        assert_eq!(parsed.sim().format_version(), kb_core::SIM_FORMAT_VERSION);
    }

    #[test]
    fn timeline_json_rejects_version_mismatch_and_garbage() {
        let mut raw = valid_state_json();
        raw["version"] = serde_json::json!(1);
        let bytes = serde_json::to_vec(&raw).unwrap();
        let err = parse_timeline_json(&bytes).err().expect("sürüm uyuşmazlığı reddedilmeli");
        assert!(err.contains("sürüm"), "{err}");
        assert!(parse_timeline_json(b"").is_err());
        assert!(parse_timeline_json(br#"{"version":5}"#).is_err());
        assert!(parse_timeline_json(&vec![b'x'; MAX_STATE_BYTES + 1]).is_err());
    }

    #[test]
    fn admin_json_accepts_auto_weather_and_random_genome() {
        // Yönetim komutları sunucuda çözülür; sözleşme kb-core'daki tiptir.
        use kb_core::AdminCommand;
        let parse = |b: &[u8]| -> Result<AdminCommand, String> {
            let c: AdminCommand = serde_json::from_slice(b).map_err(|e| e.to_string())?;
            c.validate()?;
            Ok(c)
        };
        let weather =
            parse(br#"{"kind":"weather","weather":null,"temperature":12,"days":3}"#).unwrap();
        assert!(matches!(weather, AdminCommand::Weather { weather: None, .. }));
        let immigrate = parse(
            r#"{"kind":"immigrate","household_name":"Kaya","wealth_cents":1200,"members":[{"name":"Ayşe Kaya","age":28,"sex":"Female","genome":null}]}"#
                .as_bytes(),
        )
        .unwrap();
        assert!(matches!(immigrate, AdminCommand::Immigrate { .. }));
        assert!(parse(br#"{"kind":"weather","weather":"Clear","temperature":99,"days":0}"#).is_err());
    }
}
