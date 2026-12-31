//! Telling what the rows of a project file hold, and how its project stands here, before the file is imported.

use easyimmerse_core::project::ProjectId;
use easyimmerse_core::project_file::ProjectStanding;
use rusqlite::Connection;

use super::apply_pushed::{PushedChange, is_under_another_owner};
use super::changes::change_of;
use super::project_import::check_project_rows;
use super::tables::SyncTable;
use crate::error::StorageError;
use crate::owners::OwnerId;

/// What the rows of a project file hold, and how the project stands for the person importing them.
#[derive(Debug, Clone, PartialEq)]
pub struct ProjectRowsPreview {
    pub media_file_count: u64,
    pub flashcard_count: u64,
    pub review_count: u64,
    pub has_review_history: bool,
    pub standing: ProjectStanding,
}

/// Refuses rows that are not those of the one project, as the import does.
pub fn preview_project_rows(
    conn: &Connection,
    owner: &OwnerId,
    project_id: &ProjectId,
    rows: &[PushedChange],
) -> Result<ProjectRowsPreview, StorageError> {
    check_project_rows(project_id, rows)?;
    let count = |table| rows.iter().filter(|row| row.table == table).count() as u64;
    Ok(ProjectRowsPreview {
        media_file_count: count(SyncTable::MediaFiles),
        flashcard_count: count(SyncTable::Flashcards),
        review_count: count(SyncTable::ReviewLog),
        has_review_history: rows.iter().any(|row| row.table.is_review_history()),
        standing: standing_of(conn, owner, project_id)?,
    })
}

/// A project that another account deleted still counts as theirs, since the import refuses its rows too.
fn standing_of(
    conn: &Connection,
    owner: &OwnerId,
    project_id: &ProjectId,
) -> Result<ProjectStanding, StorageError> {
    if is_under_another_owner(conn, owner, SyncTable::Projects, &project_id.0)? {
        return Ok(ProjectStanding::OfAnotherAccount);
    }
    let own = change_of(conn, owner, SyncTable::Projects, &project_id.0)?;
    Ok(match own {
        None => ProjectStanding::Unknown,
        Some(change) if change.is_deleted => ProjectStanding::Deleted,
        Some(_) => ProjectStanding::Present,
    })
}
