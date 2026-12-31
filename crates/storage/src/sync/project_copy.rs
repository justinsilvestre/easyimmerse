//! Turning the rows of a project file into those of a new project, unconnected to the one the file was exported from.

use std::collections::HashMap;

use easyimmerse_core::alignment::AlignmentContent;
use easyimmerse_core::media_file::MediaFileId;
use easyimmerse_core::project::ProjectId;
use serde_json::Value;

use super::apply_pushed::{PushedChange, parents_of, text_of};
use super::codec::RowData;
use super::plain_keys::{key_column_of, unplain_key_reason};
use super::project_import::invalid;
use super::project_sharing::clear_anki_state;
use super::tables::SyncTable;
use crate::error::StorageError;
use crate::new_row::generate_id;

/// The columns of a media file that name the subtitle tracks it shows. No foreign key guards them.
const SUBTITLE_SELECTION_COLUMNS: [&str; 2] =
    ["target_subtitle_track_id", "translation_subtitle_track_id"];

/// The rows of a project under its id.
pub struct ProjectCopy {
    pub project_id: ProjectId,
    pub rows: Vec<PushedChange>,
}

/// Gives every row a new id and every reference the id its row now has, and counts the rows as changed at `now_ms`.
/// The copy's flashcards are not in Anki under their new ids, so it keeps neither their Anki state nor the pending deletions.
pub fn copy_project_rows(
    project_id: &ProjectId,
    rows: Vec<PushedChange>,
    now_ms: u64,
) -> Result<ProjectCopy, StorageError> {
    let new_ids = NewIds::of(&rows);
    let new_project_id = new_ids
        .get(SyncTable::Projects, &project_id.0)
        .ok_or_else(|| invalid("the file does not hold its project".to_string()))?;
    let rows = rows
        .into_iter()
        .filter(|row| row.table != SyncTable::AnkiPendingDeletions)
        .map(|row| copy_row(row, &new_ids, now_ms))
        .collect::<Result<_, _>>()?;
    Ok(ProjectCopy {
        project_id: ProjectId(new_project_id.to_string()),
        rows,
    })
}

/// The new id of each row of the file that has an id of its own.
struct NewIds(HashMap<SyncTable, HashMap<String, String>>);

impl NewIds {
    /// The new ids of a table sort as the old ones do, since answers given in the same millisecond are ordered by id.
    fn of(rows: &[PushedChange]) -> Self {
        let mut keys: HashMap<SyncTable, Vec<String>> = HashMap::new();
        for row in rows.iter().filter(|row| has_own_id(row.table)) {
            keys.entry(row.table).or_default().push(row.key.clone());
        }
        let ids_of = |mut old: Vec<String>| {
            old.sort();
            let mut new: Vec<String> = old.iter().map(|_| generate_id()).collect();
            new.sort();
            old.into_iter().zip(new).collect()
        };
        NewIds(
            keys.into_iter()
                .map(|(table, old)| (table, ids_of(old)))
                .collect(),
        )
    }

    fn get(&self, table: SyncTable, old: &str) -> Option<&str> {
        self.0.get(&table)?.get(old).map(String::as_str)
    }
}

fn has_own_id(table: SyncTable) -> bool {
    key_column_of(table) == Some("id")
}

/// An id that is not in the file stays as it is, so that the import refuses the row as it would in the original project.
fn copy_row(
    mut row: PushedChange,
    new_ids: &NewIds,
    now_ms: u64,
) -> Result<PushedChange, StorageError> {
    if let Some(reason) = unplain_key_reason(row.table, &row.key, row.data.as_ref()) {
        return Err(invalid(format!(
            "the row {:?} of {} cannot be stored: {reason}",
            row.key,
            row.table.as_str()
        )));
    }
    row.key = new_key(row.table, &row.key, new_ids).unwrap_or(row.key);
    row.updated_at_ms = now_ms;
    let Some(data) = &mut row.data else {
        return Ok(row);
    };
    for (column, table) in id_columns(row.table) {
        if let Some(new_id) = text_of(data, column).and_then(|old| new_ids.get(table, &old)) {
            data.insert(column.to_string(), Value::from(new_id));
        }
    }
    match row.table {
        SyncTable::MediaFiles => rewrite_subtitle_selection(data, new_ids),
        SyncTable::Alignments => rewrite_alignment_content(data, new_ids)?,
        SyncTable::Flashcards => clear_anki_state(data),
        _ => {}
    }
    Ok(row)
}

fn new_key(table: SyncTable, key: &str, new_ids: &NewIds) -> Option<String> {
    match table {
        SyncTable::ReviewHolds => new_ids.get(SyncTable::Flashcards, key).map(str::to_string),
        SyncTable::ReviewDayAllowances => {
            let (project_id, day_key) = key.rsplit_once(':')?;
            let new_id = new_ids.get(SyncTable::Projects, project_id)?;
            Some(format!("{new_id}:{day_key}"))
        }
        _ => new_ids.get(table, key).map(str::to_string),
    }
}

/// The columns that hold the row's own id or that of a parent, each with the table whose row it names.
fn id_columns(table: SyncTable) -> impl Iterator<Item = (&'static str, SyncTable)> {
    let own = has_own_id(table).then_some(("id", table));
    let parents = parents_of(table)
        .iter()
        .map(|(parent_table, column, _)| (*column, *parent_table));
    own.into_iter().chain(parents)
}

/// A media file may still name a track that is gone, which the copy names no longer.
fn rewrite_subtitle_selection(data: &mut RowData, new_ids: &NewIds) {
    for column in SUBTITLE_SELECTION_COLUMNS {
        if let Some(old) = text_of(data, column) {
            let new_id = new_ids.get(SyncTable::SubtitleTracks, &old);
            data.insert(column.to_string(), new_id.map_or(Value::Null, Value::from));
        }
    }
}

/// The content names the alignment's counterpart a second time, and is what the app reads it from.
fn rewrite_alignment_content(data: &mut RowData, new_ids: &NewIds) -> Result<(), StorageError> {
    let Some(json) = text_of(data, "content_json") else {
        return Ok(());
    };
    let mut content: AlignmentContent = serde_json::from_str(&json)
        .map_err(|error| invalid(format!("an alignment cannot be read: {error}")))?;
    let (AlignmentContent::Audio {
        audio_media_file_id: counterpart,
        ..
    }
    | AlignmentContent::Translation {
        translation_media_file_id: counterpart,
        ..
    }) = &mut content;
    let new_id = new_ids
        .get(SyncTable::MediaFiles, &counterpart.0)
        .ok_or_else(|| {
            invalid(format!(
                "an alignment names the media file {:?}, which is not in the file",
                counterpart.0
            ))
        })?;
    *counterpart = MediaFileId(new_id.to_string());
    data.insert(
        "content_json".to_string(),
        Value::from(serde_json::to_string(&content)?),
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Tells of a column added to a synced table later that `copy_row` would leave naming a row of the original.
    #[test]
    fn rewrites_every_column_that_holds_an_id() {
        let left_alone: Vec<&str> = SyncTable::ALL
            .into_iter()
            .flat_map(|table| {
                let rewritten: Vec<&str> = id_columns(table)
                    .map(|(column, _)| column)
                    .chain(SUBTITLE_SELECTION_COLUMNS)
                    .collect();
                let columns = table.spec().columns.iter().copied();
                columns
                    .filter(|column| *column == "id" || column.ends_with("_id"))
                    .filter(|column| !rewritten.contains(column))
                    .collect::<Vec<_>>()
            })
            .collect();
        // The flashcard of a pending Anki deletion is gone, and a copy leaves those rows out.
        assert_eq!(left_alone, ["flashcard_id"]);
    }
}
