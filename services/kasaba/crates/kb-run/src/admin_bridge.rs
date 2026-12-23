//! Admin bridge: polls a pending directory for admin commands, applies them to the timeline,
//! and persists results atomically.
//!
//! Uses only `serde` and `serde_json`. No external I/O beyond canonical regular files,
//! no symlinks, no traversal beyond the pending directory.

use serde::{Deserialize, Serialize};
use std::fs;

use std::path::Path;
use std::path::PathBuf;

use crate::{Result, Timeline};

/// Envelope serde'd from each pending UUID.json file.
#[derive(Debug, Deserialize)]
struct PendingEnvelope {
    #[serde(rename = "id")]
    id_field: String,
    seq: u64,
    token: String,
    command: serde_json::Value,
}

/// Result record written to `results/<id>.result.json`.
#[derive(Debug, Serialize)]
struct ResultRecord {
    id: String,
    seq: u64,
    status: String,
    tick: u64,
    error: Option<String>,
}

/// UUID validation: exactly 36 ASCII chars with hyphens at positions 8, 13, 18, 23.
fn is_valid_uuid_str(s: &str) -> bool {
    if s.len() != 36 {
        return false;
    }
    for (i, ch) in s.chars().enumerate() {
        if i == 8 || i == 13 || i == 18 || i == 23 {
            if ch != '-' {
                return false;
            }
        } else {
            let d = ch.to_digit(16);
            if d.is_none() {
                return false;
            }
        }
    }
    true
}

/// Extract the canonical UUID string from a filename (basename without .json extension).
fn extract_uuid_from_filename(file_name: &str) -> Option<String> {
    if !file_name.ends_with(".json") {
        return None;
    }
    let stem = &file_name[..file_name.len() - 5]; // strip .json
    if is_valid_uuid_str(stem) {
        Some(stem.to_string())
    } else {
        None
    }
}

/// Read the pending envelope from a file, bounded to 16 KiB.
fn read_pending_envelope(path: &Path) -> Option<PendingEnvelope> {
    const MAX_SIZE: u64 = 16 * 1024;

    let metadata = fs::metadata(path).ok()?;
    if metadata.len() > MAX_SIZE {
        return None;
    }

    let content = fs::read_to_string(path).ok()?;
    serde_json::from_str::<PendingEnvelope>(&content).ok()
}

/// Constant-time comparison to avoid timing side-channels.
fn constant_time_eq(a: &str, b: &str) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut result: u8 = 0;
    for (ca, cb) in a.bytes().zip(b.bytes()) {
        result |= ca ^ cb;
    }
    result == 0
}

/// Safely write a result record atomically (temp file + sync_all + rename).
fn atomic_write_result(results_dir: &Path, record: &ResultRecord) -> Result<()> {
    fs::create_dir_all(results_dir)?;
    let target = results_dir.join(format!("{}.result.json", record.id));
    let tmp = results_dir.join(format!(".{}.{}.tmp", record.id, std::process::id()));
    let written = (|| -> Result<()> {
        let mut f = fs::File::create(&tmp)?;
        serde_json::to_writer(&mut f, record)?;
        f.sync_all()?;
        drop(f);
        fs::rename(&tmp, &target)?;
        Ok(())
    })();
    if written.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    written
}

/// Poll the pending directory for admin commands, apply valid ones, and persist results.
///
/// `root` is the base directory containing a `pending` subdirectory (for incoming envelopes)
/// and a `results` subdirectory (for outcome records).
///
/// `token` is the configured secret token; only files whose token matches (constant-time)
/// will be deserialized and processed.
///
/// `timeline` is the mutable timeline to apply admin commands to.
///
/// `checkpoint` is the path to persist the timeline after successful application.
pub fn poll(root: &Path, token: &str, timeline: &mut Timeline, checkpoint: &Path) -> Result<()> {
    let pending_dir = root.join("pending");
    let results_dir = root.join("results");

    // Create pending/results directories if absent
    let _ = fs::create_dir_all(&pending_dir);
    let _ = fs::create_dir_all(&results_dir);

    // Enumerate canonical regular files in pending (no symlinks, no traversal)
    let mut pending_files: Vec<PathBuf> = Vec::new();

    if let Ok(entries) = fs::read_dir(&pending_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            // Must be a regular file (not symlink, not dir)
            if !entry.file_type().is_ok_and(|kind| kind.is_file()) {
                continue;
            }
            // Canonicalize: resolve but reject if it would escape or involve symlinks
            let canonical = match path.canonicalize() {
                Ok(c) => c,
                Err(_) => continue,
            };
            // Check that the canonical path is within pending_dir
            if !canonical.starts_with(&pending_dir) {
                continue;
            }
            // Check it's a regular file via metadata
            if let Ok(meta) = fs::metadata(&path) {
                if !meta.file_type().is_file() {
                    continue;
                }
            } else {
                continue;
            }
            pending_files.push(path);
        }
    }

    // Filter to valid UUID filenames (basename = UUID.json) and read envelopes
    let mut valid_entries: Vec<(PathBuf, PendingEnvelope)> = Vec::new();

    for file_path in &pending_files {
        let file_name = file_path.file_name().and_then(|n| n.to_str()).unwrap_or("");
        let Some(uuid_str) = extract_uuid_from_filename(file_name) else { continue };
        if let Some(envelope) = read_pending_envelope(file_path) {
            if envelope.id_field == uuid_str {
                valid_entries.push((file_path.clone(), envelope));
            }
        }
    }

    // Filter by constant-time token match
    let filtered: Vec<(PathBuf, PendingEnvelope)> = valid_entries
        .into_iter()
        .filter(|(_, env)| constant_time_eq(&env.token, token))
        .collect();

    if filtered.is_empty() {
        return Ok(());
    }

    // Sort by seq then ID
    let mut sorted = filtered;
    sorted.sort_by(|a, b| {
        a.1.seq.cmp(&b.1.seq).then_with(|| a.1.id_field.cmp(&b.1.id_field))
    });

    // Process max 8 each poll
    let to_process = &sorted[..std::cmp::min(sorted.len(), 8)];

    for (pending_path, envelope) in to_process {
        let id = &envelope.id_field;
        let seq = envelope.seq;

        // Check if this ID already has a known result in timeline::admin_result
        if let Some((result_tick, maybe_error)) = timeline.admin_result(id) {
            let status = if maybe_error.is_some() {
                "rejected"
            } else {
                "applied"
            };
            let record = ResultRecord {
                id: id.clone(),
                seq,
                status: status.to_string(),
                tick: result_tick,
                error: maybe_error.clone(),
            };
            atomic_write_result(&results_dir, &record)?;

            // Remove the token-bearing pending envelope
            let _ = fs::remove_file(&pending_path);
            continue;
        }

        // Deserialize the command from the envelope into kb_core::admin::AdminCommand
        let admin_cmd: kb_core::admin::AdminCommand = match serde_json::from_value(envelope.command.clone()) {
            Ok(c) => c,
            Err(_) => {
                // Invalid command — write rejected response, never do state side effects
                let record = ResultRecord {
                    id: id.clone(),
                    seq,
                    status: "rejected".to_string(),
                    tick: timeline.sim().tick(),
                    error: Some("invalid admin command".to_string()),
                };
                atomic_write_result(&results_dir, &record)?;

                // Remove the token-bearing pending envelope
                let _ = fs::remove_file(&pending_path);
                continue;
            }
        };

        // Apply the admin command
        let (result_tick, maybe_error) = timeline.apply_admin(id.clone(), admin_cmd);

        // Persist timeline.save(checkpoint) BEFORE acknowledge
        if let Err(e) = timeline.save(checkpoint) {
            // Return Err so caller can exit and replay from persisted state
            return Err(format!("failed to save checkpoint after admin {}: {e}", id).into());
        }

        // Write result record
        let status = if maybe_error.is_some() {
            "rejected"
        } else {
            "applied"
        };
        let record = ResultRecord {
            id: id.clone(),
            seq,
            status: status.to_string(),
            tick: result_tick,
            error: maybe_error.clone(),
        };
        atomic_write_result(&results_dir, &record)?;

        // Remove the token-bearing pending envelope after successful persist
        let _ = fs::remove_file(&pending_path);
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn test_invalid_uuid_filename_rejected() {
        let dir = std::env::temp_dir().join(format!("kb-run-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir.join("pending")).ok();
        // Write a non-UUID file
        fs::write(dir.join("pending").join("not-a-uuid.json"), b"{}").unwrap();
        let timeline = Timeline::new(1);
        let mut tl = timeline;
        let result = poll(Path::new(&dir), "secret", &mut tl, Path::new(&dir.join("ckpt")));
        // Should not crash; malformed paths are ignored
        assert!(result.is_ok());
        let _ = fs::remove_dir_all(&dir);
    }


    #[test]
    fn test_wrong_token_no_apply() {
        let dir = std::env::temp_dir().join(format!("kb-run-wrongtoken-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir.join("pending")).ok();
        // Valid UUID but wrong token
        fs::write(dir.join("pending").join("00000000-0000-0000-0000-000000000001.json"),
            br#"{"id":"00000000-0000-0000-0000-000000000001","seq":1,"token":"wrong","command":{"kind":"weather","weather":"Snow","temperature":0,"days":1}}"#).unwrap();
        let timeline = Timeline::new(1);
        let mut tl = timeline;
        let result = poll(Path::new(&dir), "correct-secret", &mut tl, Path::new(&dir.join("ckpt")));
        assert!(result.is_ok());
        // No result file should be created since token didn't match
        let results_dir = dir.join("results");
        assert!(!results_dir.exists() || !results_dir.join("00000000-0000-0000-0000-000000000001.result.json").exists());
        let _ = fs::remove_dir_all(&dir);
    }
}