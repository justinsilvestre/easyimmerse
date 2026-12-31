//! Building a project file from storage, delivering it, and importing one.

use axum::Json;
use axum::http::header::{CONTENT_DISPOSITION, CONTENT_TYPE};
use axum::http::{HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use easyimmerse_core::project::ProjectId;
use easyimmerse_core::project_file::{
    PROJECT_FILE_EXTENSION, PROJECT_FILE_FORMAT, PROJECT_FILE_FORMAT_VERSION, ProjectFile,
    ProjectFileImported, ProjectFileSaved,
};
use easyimmerse_core::sync::SyncRow;
use easyimmerse_storage::{OwnerId, PushedChange};

use crate::anki_package_delivery::write_file_whole;
use crate::auth::error_body::{ApiFailure, internal};
use crate::file_download::{attachment_disposition, body_then, safe_file_name};
use crate::now_ms::now_ms;
use crate::routes::sync_changes::sync_row_of;
use crate::state::AppState;

/// The error code of a body that is not a project file this server can read.
pub const INVALID_PROJECT_FILE: &str = "invalid_project_file";

/// A project file as it is delivered: its contents written out, and the project it holds.
pub struct WrittenProjectFile {
    pub project_id: ProjectId,
    pub file_name: String,
    pub bytes: Vec<u8>,
}

/// Reads the owner's project into a project file, written as indented JSON so that two saves compare line by line.
pub async fn write_project_file(
    state: &AppState,
    owner: OwnerId,
    project_id: ProjectId,
) -> Result<WrittenProjectFile, ApiFailure> {
    let (project, rows) = state
        .with_storage(move |storage| {
            let project = storage.get_project(&project_id)?;
            let rows = storage.project_file_rows(&owner, &project_id)?;
            Ok((project, rows))
        })
        .await?;
    let file = ProjectFile {
        format: PROJECT_FILE_FORMAT.to_string(),
        format_version: PROJECT_FILE_FORMAT_VERSION,
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        exported_at_ms: now_ms(),
        project_id: project.id.clone(),
        project_name: project.settings.name.clone(),
        rows: rows.into_iter().map(sync_row_of).collect(),
    };
    let bytes = serde_json::to_vec_pretty(&file).map_err(|error| internal(error.to_string()))?;
    Ok(WrittenProjectFile {
        project_id: project.id,
        file_name: project_file_name(&project.settings.name),
        bytes,
    })
}

/// The name a project file of the project is suggested under.
pub fn project_file_name(project_name: &str) -> String {
    format!("{}.{PROJECT_FILE_EXTENSION}", safe_file_name(project_name))
}

/// Writes the file to the path and records the export, answering where it was saved.
pub async fn save_project_file(
    state: &AppState,
    file: WrittenProjectFile,
    path: String,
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
    record_export(state, file.project_id).await?;
    Ok(Json(ProjectFileSaved { path }).into_response())
}

/// Sends the file as the response body, and records the export once the body has been sent in full.
pub fn project_file_download(state: AppState, file: WrittenProjectFile) -> Response {
    let mut headers = HeaderMap::new();
    headers.insert(CONTENT_TYPE, HeaderValue::from_static("application/json"));
    headers.insert(CONTENT_DISPOSITION, attachment_disposition(&file.file_name));
    let project_id = file.project_id;
    let body = body_then(file.bytes, async move {
        if let Err(failure) = record_export(&state, project_id).await {
            tracing::error!("could not record the export: {}", failure.error.message);
        }
    });
    (StatusCode::OK, headers, body).into_response()
}

async fn record_export(state: &AppState, project_id: ProjectId) -> Result<(), ApiFailure> {
    state
        .with_storage(move |storage| storage.record_project_export(&project_id, now_ms()))
        .await
}

/// Imports the project file in `bytes` as the owner's and answers the project as it now stands.
pub async fn import_project_file(
    state: &AppState,
    owner: OwnerId,
    bytes: &[u8],
) -> Result<ProjectFileImported, ApiFailure> {
    let file = parse_project_file(bytes)?;
    let project_id = file.project_id;
    let rows: Vec<PushedChange> = file.rows.into_iter().map(pushed_change_of).collect();
    let (import, project) = state
        .with_storage(move |storage| {
            let import = storage.import_project_rows(&owner, &project_id, &rows, now_ms())?;
            Ok((import, storage.get_project(&project_id)?))
        })
        .await?;
    Ok(ProjectFileImported {
        project,
        imported_rows: import.imported_rows,
        superseded_rows: import.superseded_rows,
    })
}

/// Reads a project file of the format and version this server writes; 400 `invalid_project_file` otherwise.
fn parse_project_file(bytes: &[u8]) -> Result<ProjectFile, ApiFailure> {
    let file: ProjectFile = serde_json::from_slice(bytes)
        .map_err(|error| invalid_file(format!("the file is not a project file: {error}")))?;
    if file.format != PROJECT_FILE_FORMAT {
        return Err(invalid_file(format!(
            "the file's format is {:?}, not {PROJECT_FILE_FORMAT:?}",
            file.format
        )));
    }
    if file.format_version != PROJECT_FILE_FORMAT_VERSION {
        return Err(invalid_file(format!(
            "the file's format version is {}, and this server reads version {PROJECT_FILE_FORMAT_VERSION}",
            file.format_version
        )));
    }
    Ok(file)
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
        let bytes = br#"{"format":"easyimmerse-project","format_version":2,"app_version":"0.1.0","exported_at_ms":0,"project_id":"p","project_name":"P","rows":[]}"#;
        assert_eq!(
            parse_project_file(bytes).unwrap_err().error.code,
            INVALID_PROJECT_FILE
        );
    }
}
