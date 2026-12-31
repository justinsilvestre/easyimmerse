//! A project's current rows, as a project file holds them, and the record of when the project was last saved to one.

use easyimmerse_core::project::ProjectId;
use easyimmerse_core::project_file::ProjectFilePurpose;
use rusqlite::{Connection, params};

use super::changes::{Entry, SyncChange, read_entry};
use super::project_sharing::without_personal_state;
use crate::error::StorageError;
use crate::owners::OwnerId;
use crate::projects::ensure_project_exists;
use crate::stored_integer::{read_unsigned, to_stored_integer};

/// A project's current rows as a file of some purpose holds them.
#[derive(Debug, Clone, PartialEq)]
pub struct ProjectSnapshot {
    /// The rows that are not deleted, each with its data, parents before children.
    pub rows: Vec<SyncChange>,
    /// The change sequence up to which the rows hold the project's changes.
    /// Zero for a file to share, which leaves some of them out and so backs up none.
    pub through_seq: u64,
}

/// Reads the owner's project as a project file of the purpose holds it.
/// Everything is read in one transaction, so a change made meanwhile is in neither the rows nor the sequence.
pub fn project_snapshot(
    conn: &Connection,
    owner: &OwnerId,
    project_id: &ProjectId,
    purpose: ProjectFilePurpose,
) -> Result<ProjectSnapshot, StorageError> {
    let transaction = conn.unchecked_transaction()?;
    let through_seq = transaction.query_row(
        "SELECT COALESCE(MAX(change_seq), 0) FROM sync_rows WHERE project_id = ?1",
        params![project_id.0],
        |row| read_unsigned(row, 0),
    )?;
    let rows = project_rows(&transaction, owner, project_id)?;
    Ok(match purpose {
        ProjectFilePurpose::Backup => ProjectSnapshot { rows, through_seq },
        ProjectFilePurpose::Share => ProjectSnapshot {
            rows: without_personal_state(rows)?,
            through_seq: 0,
        },
    })
}

fn project_rows(
    conn: &Connection,
    owner: &OwnerId,
    project_id: &ProjectId,
) -> Result<Vec<SyncChange>, StorageError> {
    let mut statement = conn.prepare(
        "SELECT table_name, row_key, change_seq, updated_at_ms, is_deleted FROM sync_rows \
         WHERE owner_id = ?1 AND project_id = ?2 AND is_deleted = 0 ORDER BY change_seq",
    )?;
    let mut rows = statement
        .query_map(params![owner.0, project_id.0], read_entry)?
        .collect::<Result<Vec<Entry>, _>>()?
        .into_iter()
        .map(|entry| entry.into_change(conn, owner))
        .collect::<Result<Vec<SyncChange>, StorageError>>()?;
    rows.sort_by_key(|row| (row.table.spec().rank, row.change_seq));
    Ok(rows)
}

/// Records that a project file saved at `now_ms` holds the project's changes up to `through_seq`.
pub fn record_project_export(
    conn: &Connection,
    project_id: &ProjectId,
    through_seq: u64,
    now_ms: u64,
) -> Result<(), StorageError> {
    ensure_project_exists(conn, project_id)?;
    conn.execute(
        "INSERT INTO project_exports (project_id, exported_through_seq, exported_at_ms) \
         VALUES (?1, ?2, ?3) \
         ON CONFLICT (project_id) DO UPDATE SET \
         exported_through_seq = MAX(exported_through_seq, excluded.exported_through_seq), \
         exported_at_ms = excluded.exported_at_ms",
        params![
            project_id.0,
            to_stored_integer(through_seq),
            to_stored_integer(now_ms)
        ],
    )?;
    Ok(())
}
