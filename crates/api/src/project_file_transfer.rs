//! Building a project file from storage, delivering it, and previewing and importing one.

use axum::Json;
use axum::http::header::{CONTENT_DISPOSITION, CONTENT_TYPE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use easyimmerse_core::project::ProjectId;
use easyimmerse_core::project_file::{
    PROJECT_FILE_EXTENSION, PROJECT_FILE_FORMAT, PROJECT_FILE_FORMAT_VERSION, ProjectFile,
    ProjectFileImported, ProjectFilePreview, ProjectFilePurpose, ProjectFileSaved,
    ProjectImportOptions, ProjectImportTarget,
};
use easyimmerse_core::sync::SyncRow;
use easyimmerse_storage::{OwnerId, PushedChange};
use serde::Deserialize;

use crate::anki_package_delivery::write_file_whole;
use crate::auth::error_body::{ApiFailure, internal};
use crate::file_download::{attachment_disposition, body_then, safe_file_name};
use crate::media_copy_files::release_copies;
use crate::now_ms::now_ms;
use crate::routes::sync_changes::sync_row_of;
use crate::state::AppState;

/// The error code of a body that is not a project file, or one that is damaged.
pub const INVALID_PROJECT_FILE: &str = "invalid_project_file";

/// The error code of a project file that a later version of easyImmerse wrote in a format this one does not read.
const PROJECT_FILE_TOO_NEW: &str = "project_file_too_new";

/// A project file as it is delivered: its contents written out, and the project it holds.
pub struct WrittenProjectFile {
    pub project_id: ProjectId,
    pub purpose: ProjectFilePurpose,
    pub file_name: String,
    pub bytes: Vec<u8>,
    /// The change sequence up to which the file holds the project's changes, or zero for a file to share, which backs up none.
    pub through_seq: u64,
}

/// What every version of the format says first about a file, read before the rest, whose shape may differ between versions.
#[derive(Deserialize)]
struct FileHeader {
    format: String,
    format_version: u32,
}

/// Reads the owner's project into a project file, written as indented JSON so that two saves compare line by line.
pub async fn write_project_file(
    state: &AppState,
    owner: OwnerId,
    project_id: ProjectId,
    purpose: ProjectFilePurpose,
) -> Result<WrittenProjectFile, ApiFailure> {
    let (project, snapshot) = state
        .with_storage(move |storage| {
            let project = storage.get_project(&project_id)?;
            let snapshot = storage.project_snapshot(&owner, &project_id, purpose)?;
            Ok((project, snapshot))
        })
        .await?;
    let file = ProjectFile {
        format: PROJECT_FILE_FORMAT.to_string(),
        format_version: PROJECT_FILE_FORMAT_VERSION,
        purpose,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        exported_at_ms: now_ms(),
        project_id: project.id.clone(),
        project_name: project.settings.name.clone(),
        rows: snapshot.rows.into_iter().map(sync_row_of).collect(),
    };
    let bytes = serde_json::to_vec_pretty(&file).map_err(|error| internal(error.to_string()))?;
    Ok(WrittenProjectFile {
        project_id: project.id,
        purpose,
        file_name: project_file_name(&project.settings.name),
        bytes,
        through_seq: snapshot.through_seq,
    })
}

/// The name a project file of the project is suggested under.
pub fn project_file_name(project_name: &str) -> String {
    format!("{}.{PROJECT_FILE_EXTENSION}", safe_file_name(project_name))
}

/// Writes the file to the path, answering where it was saved. The export of a backup is recorded unless the file is only `staged`.
pub async fn save_project_file(
    state: &AppState,
    file: WrittenProjectFile,
    path: String,
    staged: bool,
) -> Result<Response, ApiFailure> {
    write_file_whole(&path, &file.bytes)
        .await
        .map_err(|error| {
            ApiFailure::new(
                StatusCode::BAD_REQUEST,
                "save_failed",
                format!("could not write the project file to {path:?}: {error}"),
            )
        })?;
    let through_seq = file.through_seq;
    if file.purpose == ProjectFilePurpose::Backup && !staged {
        record_export(state, file.project_id, through_seq).await?;
    }
    Ok(Json(ProjectFileSaved { path, through_seq }).into_response())
}

/// Sends the file as the response body, and records the export of a backup once the body has been sent in full.
pub fn project_file_download(state: AppState, file: WrittenProjectFile) -> Response {
    let mut headers = HeaderMap::new();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    headers.insert(CONTENT_DISPOSITION, attachment_disposition(&file.file_name));
    let project_id = file.project_id;
    let body = body_then(file.bytes, async move {
        if file.purpose == ProjectFilePurpose::Share {
            return;
        }
        if let Err(failure) = record_export(&state, project_id, file.through_seq).await {
            tracing::error!("could not record the export: {}", failure.error.message);
        }
    });
    (StatusCode::OK, headers, body).into_response()
}

/// Records that a project file holds the project's changes up to `through_seq`.
pub async fn record_export(
    state: &AppState,
    project_id: ProjectId,
    through_seq: u64,
) -> Result<(), ApiFailure> {
    state
        .with_storage(move |storage| {
            storage.record_project_export(&project_id, through_seq, now_ms())
        })
        .await
}

/// Imports the project file in `bytes` as the owner's and answers the project as it now stands.
/// A file made to share is imported as a copy whatever the options say.
pub async fn import_project_file(
    state: &AppState,
    owner: OwnerId,
    bytes: &[u8],
    options: ProjectImportOptions,
) -> Result<ProjectFileImported, ApiFailure> {
    let file = parse_project_file(bytes)?;
    let options = match file.purpose {
        ProjectFilePurpose::Backup => options,
        ProjectFilePurpose::Share => ProjectImportOptions {
            target: ProjectImportTarget::Copy,
            ..options
        },
    };
    let project_id = file.project_id;
    let rows = pushed_changes_of(file.rows);
    let (import, project) = state
        .with_storage(move |storage| {
            let import =
                storage.import_project_rows(&owner, &project_id, &rows, &options, now_ms())?;
            let project = storage.get_project(&import.project_id)?;
            Ok((import, project))
        })
        .await?;
    // An imported media file whose choice to keep a copy was turned off has lost its copy here.
    release_copies(state).await;
    Ok(ProjectFileImported {
        project,
        imported_rows: import.imported_rows,
        superseded_rows: import.superseded_rows,
    })
}

/// Tells what the project file in `bytes` holds and how its project stands for the owner, storing nothing.
pub async fn preview_project_file(
    state: &AppState,
    owner: OwnerId,
    bytes: &[u8],
) -> Result<ProjectFilePreview, ApiFailure> {
    let file = parse_project_file(bytes)?;
    let project_id = file.project_id;
    let rows = pushed_changes_of(file.rows);
    let preview = state
        .with_storage(move |storage| storage.preview_project_rows(&owner, &project_id, &rows))
        .await?;
    Ok(ProjectFilePreview {
        project_name: file.project_name,
        purpose: file.purpose,
        exported_at_ms: file.exported_at_ms,
        media_file_count: preview.media_file_count,
        flashcard_count: preview.flashcard_count,
        review_count: preview.review_count,
        has_review_history: preview.has_review_history,
        standing: preview.standing,
    })
}

/// Reads a project file of the format and version this server writes.
/// 400 `project_file_too_new` for a later version, and `invalid_project_file` for anything else.
fn parse_project_file(bytes: &[u8]) -> Result<ProjectFile, ApiFailure> {
    let header: FileHeader = serde_json::from_slice(bytes).map_err(unreadable_file)?;
    if header.format != PROJECT_FILE_FORMAT {
        return Err(invalid_file(format!(
            "the file's format is {:?}, not {PROJECT_FILE_FORMAT:?}",
            header.format
        )));
    }
    if header.format_version > PROJECT_FILE_FORMAT_VERSION {
        return Err(ApiFailure::new(
            StatusCode::BAD_REQUEST,
            PROJECT_FILE_TOO_NEW,
            format!(
                "the file's format version is {}, and this server reads version {PROJECT_FILE_FORMAT_VERSION}",
                header.format_version
            ),
        ));
    }
    serde_json::from_slice(bytes).map_err(unreadable_file)
}

fn unreadable_file(error: serde_json::Error) -> ApiFailure {
    invalid_file(format!("the file is not a project file: {error}"))
}

fn pushed_changes_of(rows: Vec<SyncRow>) -> Vec<PushedChange> {
    rows.into_iter().map(pushed_change_of).collect()
}

fn pushed_change_of(row: SyncRow) -> PushedChange {
    PushedChange {
        table: row.table.into(),
        key: row.key,
        updated_at_ms: row.updated_at_ms,
        is_deleted: row.is_deleted,
        data: row.data,
        base_updated_at_ms: None,
    }
}

fn invalid_file(message: String) -> ApiFailure {
    ApiFailure::new(StatusCode::BAD_REQUEST, INVALID_PROJECT_FILE, message)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_the_file_after_the_project() {
        assert_eq!(
            project_file_name("Deutsch: A1"),
            "Deutsch_ A1.easyimmerse-project"
        );
    }

    #[test]
    fn refuses_a_file_of_another_format() {
        let bytes = br#"{"format":"other","format_version":1,"app_version":"0.1.0","exported_at_ms":0,"project_id":"p","project_name":"P","rows":[]}"#;
        assert_eq!(
            parse_project_file(bytes).unwrap_err().error.code,
            INVALID_PROJECT_FILE
        );
    }

    #[test]
    fn refuses_a_later_format_version() {
        let bytes = br#"{"format":"easyimmerse-project","format_version":2,"shaped":"otherwise"}"#;
        assert_eq!(
            parse_project_file(bytes).unwrap_err().error.code,
            PROJECT_FILE_TOO_NEW
        );
    }
}
