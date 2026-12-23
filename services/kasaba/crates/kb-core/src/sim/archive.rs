//! Yıllık yapılandırılmış kronik arşivi (09): bellek içi sıcak kuyruk kısa,
//! kalıcı arşiv yıl başına JSONL dosyaları olarak dışarı yazılır.
//!
//! Sözleşme (üst katman uygular): dosya adı `chronicle-<yıl>.jsonl`, satır
//! başına bir `ChronicleEvent` JSON nesnesi, yüklemede bozuk satır atlanır ve
//! `event_id` sırasına dizilir. Çekirdek yalnız gruplama ve sayımı bilir;
//! JSON/dosya işi testlerde kanıtlanır, gerçek yazmayı üst katman yapar.

use std::collections::BTreeMap;

use crate::chronicle::ChronicleEvent;

/// Yıllık arşiv dosyası adı: `chronicle-<yıl>.jsonl`.
pub fn year_filename(year: u32) -> String {
    format!("chronicle-{year}.jsonl")
}

/// Olayları yıla göre gruplar (yıllık dosya yazarı için girdi).
pub fn split_years<'a>(events: &'a [ChronicleEvent]) -> BTreeMap<u32, Vec<&'a ChronicleEvent>> {
    let mut map: BTreeMap<u32, Vec<&ChronicleEvent>> = BTreeMap::new();
    for e in events {
        let year = (e.entry.day / u64::from(crate::DAYS_PER_YEAR) + 1) as u32;
        map.entry(year).or_default().push(e);
    }
    map
}

/// Yıl başına olay sayımı (arşiv kapsamı bildirimi için).
pub fn count_years(events: &[ChronicleEvent]) -> BTreeMap<u32, usize> {
    split_years(events).into_iter().map(|(y, rows)| (y, rows.len())).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::chronicle::{ChronicleEntry, EventKind};

    fn mk(id: u64, day: u64, reason: &str) -> ChronicleEvent {
        ChronicleEvent {
            entry: ChronicleEntry {
                day,
                text: format!("Yaz, 1. yıl: tapu devri {id}."),
                actors: vec![1],
                reason: Some(reason.to_owned()),
            },
            event_id: Some(id),
            kind: EventKind::Title,
            structured: true,
            lineage_ids: vec![7],
            house_id: None,
            plot_id: None,
            decision: None,
            milestone: true,
        }
    }

    #[test]
    fn audit_archive_roundtrip_and_broken_tail() {
        let rows: Vec<ChronicleEvent> =
            (1..=10u64).map(|n| mk(n, n, &format!("gerekçe {n}"))).collect();
        // Aynı metin farklı gerekçe: kimlik korunur, kayıp yok.
        let mut all = rows.clone();
        all.push(mk(11, 5, "birinci"));
        all.push(mk(12, 5, "ikinci"));
        let dir = std::env::temp_dir().join("kb_archive_audit");
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let mut total = 0;
        for (year, group) in split_years(&all) {
            let mut body = String::new();
            for e in group {
                body.push_str(&serde_json::to_string(e).unwrap());
                body.push('\n');
            }
            std::fs::write(dir.join(year_filename(year)), &body).unwrap();
            total += body.lines().count();
        }
        assert_eq!(total, 12);
        // Son satırı boz.
        let f = dir.join(year_filename(1));
        let mut body = std::fs::read_to_string(&f).unwrap();
        body.push_str("{bozuk satır\n");
        std::fs::write(&f, &body).unwrap();
        // Bozuk son satırdan dönüş: atla, kimlik sırasına diz.
        let mut back = Vec::new();
        let mut skipped = 0;
        let mut bytes = 0u64;
        let mut files: Vec<_> = std::fs::read_dir(&dir)
            .unwrap()
            .filter_map(|e| e.ok())
            .map(|e| e.path())
            .filter(|p| p.extension().is_some_and(|x| x == "jsonl"))
            .collect();
        files.sort();
        for path in files {
            let text = std::fs::read_to_string(&path).unwrap();
            bytes += text.len() as u64;
            for line in text.lines() {
                if line.trim().is_empty() {
                    continue;
                }
                match serde_json::from_str::<ChronicleEvent>(line) {
                    Ok(e) => back.push(e),
                    Err(_) => skipped += 1,
                }
            }
        }
        back.sort_by_key(|e: &ChronicleEvent| e.event_id.unwrap_or(u64::MAX));
        assert!(bytes > 0, "dosya boyutu ölçülmeli");
        assert_eq!(skipped, 1, "bozuk son satır tek sayılmalı");
        assert_eq!(back.len(), 12);
        assert!(back.iter().any(|e| e.entry.reason.as_deref() == Some("birinci")));
        assert!(back.iter().any(|e| e.entry.reason.as_deref() == Some("ikinci")));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
