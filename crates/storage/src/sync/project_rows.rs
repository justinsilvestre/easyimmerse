//! A project's current rows, as a project file holds them, and the record of when the project was last saved to one.

use easyimmerse_core::project::ProjectId;
use rusqlite::{Connection, params};

use super::changes::{Entry, SyncChange, read_entry};
use crate::error::StorageError;
use crate::owners::OwnerId;
use crate::stored_integer::to_stored_integer;

/// The owner's rows of the project that are not deleted, each with its data, parents before children.
pub fn project_file_rows(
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

/// Records that the project, as it stands after its latest change, was saved to a project file at `now_ms`.
pub fn record_project_export(
    conn: &Connection,
    project_id: &ProjectId,
    now_ms: u64,
) -> Result<(), StorageError> {
    conn.execute(
        "INSERT INTO project_exports (project_id, exported_through_seq, exported_at_ms) \
         VALUES (?1, (SELECT COALESCE(MAX(change_seq), 0) FROM sync_rows WHERE project_id = ?1), ?2) \
         ON CONFLICT (project_id) DO UPDATE SET \
         exported_through_seq = excluded.exported_through_seq, exported_at_ms = excluded.exported_at_ms",
        params![project_id.0, to_stored_integer(now_ms)],
    )?;
    Ok(())
}
