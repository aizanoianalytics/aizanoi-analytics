//! Bileşik anahtarlı `BTreeMap`'leri JSON'a sıralı `[anahtar, değer]` dizisi
//! olarak yazar (JSON nesnesi yalnız metin anahtar taşır). Okurken eski nesne
//! biçimini de kabul eder. BTree sırası korunduğu için belirlenimcidir.

use serde::{Deserialize, Deserializer, Serialize, Serializer};
use std::collections::BTreeMap;

pub fn serialize<S, K, V>(map: &BTreeMap<K, V>, serializer: S) -> Result<S::Ok, S::Error>
where
    S: Serializer,
    K: Serialize,
    V: Serialize,
{
    serializer.collect_seq(map.iter())
}

pub fn deserialize<'de, D, K, V>(deserializer: D) -> Result<BTreeMap<K, V>, D::Error>
where
    D: Deserializer<'de>,
    K: Deserialize<'de> + Ord,
    V: Deserialize<'de>,
{
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Compat<K: Ord, V> {
        Pairs(Vec<(K, V)>),
        Legacy(BTreeMap<K, V>),
    }
    Ok(match Compat::deserialize(deserializer)? {
        Compat::Pairs(pairs) => pairs.into_iter().collect(),
        Compat::Legacy(map) => map,
    })
}

#[cfg(test)]
mod tests {
    use serde::{Deserialize, Serialize};
    use std::collections::BTreeMap;

    #[derive(Serialize, Deserialize, PartialEq, Debug, Default)]
    struct Holder {
        #[serde(with = "crate::serde_seq", default)]
        ties: BTreeMap<(u32, u32), f32>,
    }

    #[test]
    fn bilesik_anahtar_json_gidis_donus() {
        let mut h = Holder::default();
        h.ties.insert((3, 1), 0.5);
        h.ties.insert((1, 2), 0.25);
        let text = serde_json::to_string(&h).unwrap();
        let back: Holder = serde_json::from_str(&text).unwrap();
        assert_eq!(h, back);
        let empty: Holder = serde_json::from_str(r#"{"ties":{}}"#).unwrap();
        assert!(empty.ties.is_empty());
    }
}
