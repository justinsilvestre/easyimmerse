//! Importing the rows of a project file as the owner's: into the project the file was exported from, or as a separate copy.
//! In the original project rows keep their ids, so of a row this server already holds, the version with the later modification time is kept.

use std::collections::{HashMap, HashSet};

use easyimmerse_core::project::ProjectId;
use easyimmerse_core::project_file::{ProjectImportOptions, ProjectImportTarget};
use rusqlite::{Connection, Transaction, TransactionBehavior, params};
use serde_json::Value;

use super::apply_pushed::{
    PushRejection, PushVerdict, PushedChange, apply_pushed_rows, clamped, parents_of, text_of,
};
use super::changes::change_of;
use super::project_copy::{ProjectCopy, copy_project_rows};
use super::tables::SyncTable;
use crate::alignments::list_alignments;
use crate::anki_pending_deletions::list_anki_pending_deletions;
use crate::error::StorageError;
use crate::flashcards::list_flashcards;
use crate::media_files::list_media_files;
use crate::owners::OwnerId;
use crate::projects::get_project;
use crate::review_holds::list_review_holds;
use crate::review_rows::{list_log_entries, list_review_cards};
use crate::subtitle_tracks::list_subtitle_tracks;

/// What importing a project file changed.
#[derive(Debug, Clone, PartialEq)]
pub struct ProjectImport {
    /// The project the rows went to: the file's own, or the new copy.
    pub project_id: ProjectId,
    /// The rows written, as new rows or over older versions.
    pub imported_rows: u64,
    /// The rows left out because this server holds a newer version, or deleted a parent since.
    pub superseded_rows: u64,
}

/// Applies the rows of a project file as the owner's in one transaction, all or none.
/// Review history that the options leave out counts neither as imported nor as superseded.
/// A project deleted here comes back whole: its rows count as changed at `now_ms`, or just after the latest deletion among them,
/// so that they also replace the deletions on remotes.
pub fn import_project_rows(
    conn: &mut Connection,
    owner: &OwnerId,
    project_id: &ProjectId,
    rows: &[PushedChange],
    options: &ProjectImportOptions,
    now_ms: u64,
) -> Result<ProjectImport, StorageError> {
    check_project_rows(project_id, rows)?;
    let chosen: Vec<PushedChange> = rows
        .iter()
        .filter(|row| options.includes_review_history || !row.table.is_review_history())
        .cloned()
        .collect();
    let ProjectCopy { project_id, rows } = match options.target {
        ProjectImportTarget::Original => ProjectCopy {
            project_id: project_id.clone(),
            rows: chosen,
        },
        ProjectImportTarget::Copy => copy_project_rows(project_id, chosen, now_ms)?,
    };
    let mut transaction = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    check_not_in_another_project(&transaction, owner, &project_id, &rows)?;
    let prepared = prepare_rows(&transaction, owner, &project_id, &rows, now_ms)?;
    let verdicts = apply_pushed_rows(&mut transaction, owner, &prepared.rows, prepared.now_ms)
        .map_err(refuse_unreadable)?;
    let mut import = tally(&project_id, &prepared.rows, verdicts)?;
    import.superseded_rows += prepared.left_out_rows;
    check_readable(&transaction, &project_id).map_err(refuse_unreadable)?;
    transaction.commit()?;
    Ok(import)
}

/// The rows of a file made ready to apply over what this server holds and has deleted.
struct PreparedRows {
    rows: Vec<PushedChange>,
    /// The rows that stay deleted here, with the rows that belong to them.
    left_out_rows: u64,
    /// The time to apply the rows at, which is no earlier than the rows of a project brought back.
    now_ms: u64,
}

/// Settles each row against the deletions made here, and puts parents before children.
/// A row deleted here after its version in the file stays deleted: the rows that need it are left out,
/// and those that only refer to it, such as a flashcard made from a media file, lose the reference as they did in the deletion.
/// The tombstone of a row that comes back is removed, so that the rows before it in the file may already refer to it.
fn prepare_rows(
    transaction: &Transaction,
    owner: &OwnerId,
    project_id: &ProjectId,
    rows: &[PushedChange],
    now_ms: u64,
) -> Result<PreparedRows, StorageError> {
    let deletions = deletion_times(transaction, owner, rows)?;
    let is_revived = deletions.contains_key(&(SyncTable::Projects, project_id.0.clone()));
    let revived_at_ms = is_revived.then(|| {
        deletions
            .values()
            .map(|deleted_at_ms| deleted_at_ms + 1)
            .fold(now_ms, u64::max)
    });
    let now_ms = revived_at_ms.unwrap_or(now_ms);
    let mut ordered: Vec<PushedChange> = rows
        .iter()
        .map(|row| PushedChange {
            updated_at_ms: clamped(revived_at_ms.unwrap_or(row.updated_at_ms), now_ms),
            base_updated_at_ms: None,
            ..row.clone()
        })
        .collect();
    ordered.sort_by_key(|row| row.table.spec().rank);

    let mut left_out: HashSet<RowKey> = ordered
        .iter()
        .map(|row| (row_key(row), row.updated_at_ms))
        .filter(|(key, updated_at_ms)| {
            deletions
                .get(key)
                .is_some_and(|deleted_at_ms| updated_at_ms <= deleted_at_ms)
        })
        .map(|(key, _)| key)
        .collect();
    let mut kept = Vec::with_capacity(ordered.len());
    for row in ordered {
        let key = row_key(&row);
        if left_out.contains(&key) {
            continue;
        }
        match without_left_out_parents(row, &left_out) {
            Some(row) => {
                if deletions.contains_key(&key) {
                    forget_deletion(transaction, owner, &key)?;
                }
                kept.push(row);
            }
            None => {
                left_out.insert(key);
            }
        }
    }
    Ok(PreparedRows {
        left_out_rows: (rows.len() - kept.len()) as u64,
        rows: kept,
        now_ms,
    })
}

type RowKey = (SyncTable, String);

fn row_key(row: &PushedChange) -> RowKey {
    (row.table, row.key.clone())
}

/// When each of the rows that this server has deleted was deleted.
fn deletion_times(
    transaction: &Transaction,
    owner: &OwnerId,
    rows: &[PushedChange],
) -> Result<HashMap<RowKey, u64>, StorageError> {
    let mut deletions = HashMap::new();
    for row in rows {
        if let Some(tombstone) =
            change_of(transaction, owner, row.table, &row.key)?.filter(|change| change.is_deleted)
        {
            deletions.insert(row_key(row), tombstone.updated_at_ms);
        }
    }
    Ok(deletions)
}

/// The row without its references to rows left out, or None when it cannot do without one of them.
fn without_left_out_parents(
    mut row: PushedChange,
    left_out: &HashSet<RowKey>,
) -> Option<PushedChange> {
    let Some(data) = &mut row.data else {
        return Some(row);
    };
    for (parent_table, column, is_optional) in parents_of(row.table) {
        let is_left_out = text_of(data, column)
            .is_some_and(|parent_key| left_out.contains(&(*parent_table, parent_key)));
        if is_left_out && !is_optional {
            return None;
        }
        if is_left_out {
            data.insert((*column).to_string(), Value::Null);
        }
    }
    Some(row)
}

fn forget_deletion(
    transaction: &Transaction,
    owner: &OwnerId,
    (table, key): &RowKey,
) -> Result<(), StorageError> {
    transaction.execute(
        "DELETE FROM sync_rows \
         WHERE table_name = ?1 AND row_key = ?2 AND owner_id = ?3 AND is_deleted = 1",
        params![table.as_str(), key, owner.0],
    )?;
    Ok(())
}

/// Checks that no row of the file is a row of another of the owner's projects, which the import would move out of it.
fn check_not_in_another_project(
    transaction: &Transaction,
    owner: &OwnerId,
    project_id: &ProjectId,
    rows: &[PushedChange],
) -> Result<(), StorageError> {
    let mut statement = transaction.prepare(
        "SELECT EXISTS (SELECT 1 FROM sync_rows \
         WHERE table_name = ?1 AND row_key = ?2 AND owner_id = ?3 AND project_id <> ?4)",
    )?;
    for row in rows {
        let is_elsewhere: bool = statement.query_row(
            params![row.table.as_str(), row.key, owner.0, project_id.0],
            |found| found.get(0),
        )?;
        if is_elsewhere {
            return Err(invalid(format!(
                "the row {:?} of {} belongs to another project here",
                row.key,
                row.table.as_str()
            )));
        }
    }
    Ok(())
}

/// Reads the project back as the app does, since a value the app cannot read would make every list that holds it fail.
fn check_readable(conn: &Connection, project_id: &ProjectId) -> Result<(), StorageError> {
    get_project(conn, project_id)?;
    for media_file in list_media_files(conn, project_id)? {
        list_subtitle_tracks(conn, &media_file.id)?;
        list_alignments(conn, &media_file.id)?;
    }
    list_flashcards(conn, project_id)?;
    list_log_entries(conn, project_id)?;
    list_review_cards(conn, project_id)?;
    list_review_holds(conn, project_id, 0)?;
    list_anki_pending_deletions(conn, project_id)?;
    let mut allowances = conn.prepare(
        "SELECT day_key, extra_new_cards, extra_reviews FROM review_day_allowances WHERE project_id = ?1",
    )?;
    allowances
        .query_map(params![project_id.0], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, i64>(1)?,
                row.get::<_, i64>(2)?,
            ))
        })?
        .collect::<Result<Vec<_>, _>>()?;
    Ok(())
}

/// Turns a failure to read a stored value, which only the file's rows can have caused, into the refusal of the file.
fn refuse_unreadable(error: StorageError) -> StorageError {
    match error {
        StorageError::Json(_)
        | StorageError::Sqlite(
            rusqlite::Error::FromSqlConversionFailure(..)
            | rusqlite::Error::IntegralValueOutOfRange(..)
            | rusqlite::Error::InvalidColumnType(..),
        ) => invalid(format!("a value cannot be read: {error}")),
        other => other,
    }
}

fn tally(
    project_id: &ProjectId,
    rows: &[PushedChange],
    verdicts: Vec<PushVerdict>,
) -> Result<ProjectImport, StorageError> {
    let mut import = ProjectImport {
        project_id: project_id.clone(),
        imported_rows: 0,
        superseded_rows: 0,
    };
    for (row, verdict) in rows.iter().zip(verdicts) {
        match verdict {
            PushVerdict::Applied { .. } | PushVerdict::AppliedOverConcurrent { .. } => {
                import.imported_rows += 1;
            }
            PushVerdict::Superseded { .. } | PushVerdict::ParentDeleted { .. } => {
                import.superseded_rows += 1;
            }
            PushVerdict::Unchanged { .. } => {}
            PushVerdict::Rejected(PushRejection::AnotherOwner) => {
                return Err(StorageError::ProjectOfAnotherOwner(project_id.0.clone()));
            }
            PushVerdict::Rejected(rejection) => {
                return Err(invalid(format!(
                    "the row {:?} of {} cannot be stored: {rejection:?}",
                    row.key,
                    row.table.as_str()
                )));
            }
        }
    }
    Ok(import)
}

/// Checks that the rows are the live rows of one project, holding the project's own row,
/// and that every row they refer to is among them.
pub(super) fn check_project_rows(
    project_id: &ProjectId,
    rows: &[PushedChange],
) -> Result<(), StorageError> {
    if let Some(row) = rows.iter().find(|row| row.is_deleted) {
        return Err(invalid(format!("the row {:?} is deleted", row.key)));
    }
    if let Some(row) = rows.iter().find(|row| !is_project_scoped(row.table)) {
        return Err(invalid(format!(
            "the table {} does not belong to a project",
            row.table.as_str()
        )));
    }
    let projects: Vec<&str> = rows
        .iter()
        .filter(|row| row.table == SyncTable::Projects)
        .map(|row| row.key.as_str())
        .collect();
    if projects != [project_id.0.as_str()] {
        return Err(invalid(format!(
            "the file must hold the project {:?} and no other",
            project_id.0
        )));
    }
    let keys: HashSet<(SyncTable, &str)> = rows
        .iter()
        .map(|row| (row.table, row.key.as_str()))
        .collect();
    rows.iter()
        .try_for_each(|row| check_parents_inside(project_id, &keys, row))
}

/// Checks that every parent the row names is the file's project or a row of the file.
fn check_parents_inside(
    project_id: &ProjectId,
    keys: &HashSet<(SyncTable, &str)>,
    row: &PushedChange,
) -> Result<(), StorageError> {
    let Some(data) = &row.data else {
        return Ok(());
    };
    for (parent_table, column) in parents_of(row.table).iter().map(|(t, c, _)| (*t, *c)) {
        let Some(Value::String(parent_key)) = data.get(column) else {
            continue;
        };
        if !keys.contains(&(parent_table, parent_key.as_str())) {
            return Err(invalid(format!(
                "the row {:?} of {} names {parent_key:?}, which is not in the project {:?}",
                row.key,
                row.table.as_str(),
                project_id.0
            )));
        }
    }
    Ok(())
}

fn is_project_scoped(table: SyncTable) -> bool {
    !matches!(
        table,
        SyncTable::Dictionaries | SyncTable::Preferences | SyncTable::ReviewParameters
    )
}

pub(super) fn invalid(reason: String) -> StorageError {
    StorageError::ProjectFileInvalid(reason)
}
