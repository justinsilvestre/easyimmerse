//! Leaving out of a project's rows what is personal to their owner, for a project file made to share.

use easyimmerse_core::text_source::TextSource;
use serde_json::Value;

use super::apply_pushed::text_of;
use super::changes::SyncChange;
use super::codec::RowData;
use super::tables::SyncTable;
use crate::error::StorageError;

/// The rows without the review history, the Anki state and the choice of server copies, and with only the names of local files,
/// since a file's folders can name the person.
pub fn without_personal_state(rows: Vec<SyncChange>) -> Result<Vec<SyncChange>, StorageError> {
    rows.into_iter()
        .filter(|row| {
            !row.table.is_review_history() && row.table != SyncTable::AnkiPendingDeletions
        })
        .map(|mut row| {
            if let Some(data) = &mut row.data {
                clear_personal_columns(row.table, data)?;
            }
            Ok(row)
        })
        .collect()
}

fn clear_personal_columns(table: SyncTable, data: &mut RowData) -> Result<(), StorageError> {
    match table {
        SyncTable::MediaFiles => {
            reduce_source_path(data);
            forget_upload_choice(data);
        }
        SyncTable::SubtitleTracks => reduce_subtitle_source(data)?,
        SyncTable::Flashcards => clear_anki_state(data),
        _ => {}
    }
    Ok(())
}

/// Makes a flashcard's row that of one which was never exported or sent to Anki.
/// A column that the row lacks stays missing, so that a damaged row is still refused.
pub(super) fn clear_anki_state(data: &mut RowData) {
    for (column, cleared) in [
        ("exported_at_ms", Value::Null),
        ("sent_at_ms", Value::Null),
        ("was_packaged", Value::from(0)),
    ] {
        if let Some(value) = data.get_mut(column) {
            *value = cleared;
        }
    }
}

/// Whether a server keeps a copy of the media file is the person's own choice.
fn forget_upload_choice(data: &mut RowData) {
    if let Some(value) = data.get_mut("is_upload_chosen") {
        *value = Value::from(0);
    }
}

/// The path column of a media file from the library holds the library item's id, which stays.
fn reduce_source_path(data: &mut RowData) {
    if text_of(data, "source_kind").as_deref() != Some("path") {
        return;
    }
    if let Some(path) = text_of(data, "source_path") {
        data.insert("source_path".to_string(), Value::from(file_name_of(&path)));
    }
}

fn reduce_subtitle_source(data: &mut RowData) -> Result<(), StorageError> {
    let Some(json) = text_of(data, "source_json") else {
        return Ok(());
    };
    if let TextSource::Path { path } = serde_json::from_str(&json)? {
        let reduced = TextSource::Path {
            path: file_name_of(&path).to_string(),
        };
        data.insert(
            "source_json".to_string(),
            Value::from(serde_json::to_string(&reduced)?),
        );
    }
    Ok(())
}

/// The last part of a path in the form of any platform, since a project may have come from a device of another one.
fn file_name_of(path: &str) -> &str {
    path.rsplit(['/', '\\']).next().unwrap_or(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn forgets_that_a_server_keeps_a_copy() {
        let mut data = RowData::new();
        data.insert("is_upload_chosen".to_string(), Value::from(1));
        clear_personal_columns(SyncTable::MediaFiles, &mut data).unwrap();
        assert_eq!(data["is_upload_chosen"], 0);
    }

    #[test]
    fn names_the_file_of_a_unix_path() {
        assert_eq!(file_name_of("/Users/anna/Folge 1.mkv"), "Folge 1.mkv");
    }

    #[test]
    fn names_the_file_of_a_windows_path() {
        assert_eq!(file_name_of(r"C:\Users\Anna\Folge 1.mkv"), "Folge 1.mkv");
    }
}
