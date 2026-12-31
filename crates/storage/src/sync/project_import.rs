//! Importing the rows of a project file as the owner's, which restores the project or brings it from another installation.
//! Rows keep their ids, so of a row this server already holds, the version with the later modification time is kept.

use std::collections::HashSet;

use easyimmerse_core::project::ProjectId;
use rusqlite::{Connection, Transaction, TransactionBehavior};
use serde_json::Value;

use super::apply_pushed::{
    PushRejection, PushVerdict, PushedChange, apply_pushed_rows, parents_of,
};
use super::changes::change_of;
use super::tables::SyncTable;
use crate::error::StorageError;
use crate::owners::OwnerId;

/// What importing a project file changed.
#[derive(Debug, Clone, PartialEq, Default)]
pub struct ProjectImport {
    /// The rows written, as new rows or over older versions.
    pub imported_rows: u64,
    /// The rows left out because this server holds a newer version, or deleted a parent since.
    pub superseded_rows: u64,
}

/// Applies the rows of a project file as the owner's in one transaction, all or none.
/// A project deleted here comes back whole: its rows count as changed at `now_ms`, so that they also replace the deletion on remotes.
pub fn import_project_rows(
    conn: &mut Connection,
    owner: &OwnerId,
    project_id: &ProjectId,
    rows: &[PushedChange],
    now_ms: u64,
) -> Result<ProjectImport, StorageError> {
    check_project_rows(project_id, rows)?;
    let mut transaction = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let rows = rows_to_apply(&transaction, owner, project_id, rows, now_ms)?;
    let verdicts = apply_pushed_rows(&mut transaction, owner, &rows, now_ms)?;
    let import = tally(project_id, &rows, verdicts)?;
    transaction.commit()?;
    Ok(import)
}

/// Gives every row no base, and when the project was deleted here, a time later than the deletion.
fn rows_to_apply(
    transaction: &Transaction,
    owner: &OwnerId,
    project_id: &ProjectId,
    rows: &[PushedChange],
    now_ms: u64,
) -> Result<Vec<PushedChange>, StorageError> {
    let revived_at_ms = change_of(transaction, owner, SyncTable::Projects, &project_id.0)?
        .filter(|change| change.is_deleted)
        .map(|tombstone| now_ms.max(tombstone.updated_at_ms + 1));
    Ok(rows
        .iter()
        .map(|row| PushedChange {
            updated_at_ms: revived_at_ms.unwrap_or(row.updated_at_ms),
            base_updated_at_ms: None,
            ..row.clone()
        })
        .collect())
}

fn tally(
    project_id: &ProjectId,
    rows: &[PushedChange],
    verdicts: Vec<PushVerdict>,
) -> Result<ProjectImport, StorageError> {
    let mut import = ProjectImport::default();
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
fn check_project_rows(project_id: &ProjectId, rows: &[PushedChange]) -> Result<(), StorageError> {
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

fn invalid(reason: String) -> StorageError {
    StorageError::ProjectFileInvalid(reason)
}
