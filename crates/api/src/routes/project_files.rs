//! Project files: saving a project's data, without its media, to a file, and importing such a file.

use axum::body::{Body, to_bytes};
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::Response;
use axum::{Extension, Json};
use easyimmerse_core::project::ProjectId;
use easyimmerse_core::project_file::{
    ProjectExportedRequest, ProjectFile, ProjectFileExportRequest, ProjectFileImportLocalRequest,
    ProjectFileImported, ProjectFileSaved,
};

use crate::auth::error_body::{ApiError, ApiFailure};
use crate::auth::owner::Owner;
use crate::auth::principal::Principal;
use crate::local_path::{ensure_local_paths_allowed, resolve_local_path};
use crate::project_file_transfer::{
    import_project_file, project_file_download, record_export, save_project_file,
    write_project_file,
};
use crate::routes::anki_package::ensure_absolute;
use crate::state::AppState;

/// The largest project file the server reads.
const MAX_PROJECT_FILE_BYTES: usize = 512 * 1024 * 1024;

/// Saves the project's settings, media file list, subtitle tracks, alignments, flashcards and review history as a project file.
/// Media files themselves are left out. Once the file has been saved, or sent to the client in full,
/// the project counts as backed up until it next changes; a staged file counts only once `recordProjectExported` is called.
#[utoipa::path(
    post,
    path = "/projects/{id}/export",
    tag = "projects",
    operation_id = "exportProjectFile",
    security(("bearer_token" = [])),
    params(("id" = String, Path, description = "The project id")),
    request_body = ProjectFileExportRequest,
    responses(
        (status = 200, description = "Without a save path, the project file as JSON, named in `Content-Disposition`. With a save path, where it was saved.", content(
            (ProjectFile = "application/json"),
            (ProjectFileSaved = "application/json"),
        ), headers(
            ("Content-Disposition" = String, description = "Without a save path: the suggested file name, as `filename` in ASCII and `filename*` in UTF-8"),
        )),
        (status = 400, description = "A save path that is not absolute, or that could not be written (code `save_failed`)", body = ApiError),
        (status = 401, description = "Missing or invalid token", body = ApiError),
        (status = 403, description = "A save path, from a token that may not name local paths (code `local_paths_not_allowed`)", body = ApiError),
        (status = 404, description = "No such project", body = ApiError),
        (status = 421, description = "Unexpected Host header", body = ApiError),
    ),
)]
pub async fn export_project_file(
    State(state): State<AppState>,
    Extension(principal): Extension<Principal>,
    Path(project_id): Path<ProjectId>,
    Json(request): Json<ProjectFileExportRequest>,
) -> Result<Response, ApiFailure> {
    if let Some(path) = &request.save_path {
        ensure_local_paths_allowed(&principal, &state.config)?;
        ensure_absolute(path)?;
    }
    let file = write_project_file(&state, principal.owner_id(), project_id).await?;
    match request.save_path {
        Some(path) => save_project_file(&state, file, path, request.staged).await,
        None => Ok(project_file_download(state, file)),
    }
}

/// Records that the user kept a copy of a staged project file, so that the project counts as backed up unless it has changed since.
#[utoipa::path(
    post,
    path = "/projects/{id}/exported",
    tag = "projects",
    operation_id = "recordProjectExported",
    security(("bearer_token" = [])),
    params(("id" = String, Path, description = "The project id")),
    request_body = ProjectExportedRequest,
    responses(
        (status = 204, description = "The export was recorded"),
        (status = 401, description = "Missing or invalid token", body = ApiError),
        (status = 404, description = "No such project", body = ApiError),
        (status = 421, description = "Unexpected Host header", body = ApiError),
    ),
)]
pub async fn record_project_exported(
    State(state): State<AppState>,
    Path(project_id): Path<ProjectId>,
    Json(request): Json<ProjectExportedRequest>,
) -> Result<StatusCode, ApiFailure> {
    record_export(&state, project_id, request.through_seq).await?;
    Ok(StatusCode::NO_CONTENT)
}

/// Imports a project file sent as the request body. The project keeps its id, so a file of a project this server
/// already holds updates it: of each row, the version changed later is kept. A project deleted here comes back whole.
#[utoipa::path(
    post,
    path = "/projects/import",
    tag = "projects",
    operation_id = "importProjectFile",
    security(("bearer_token" = [])),
    request_body(content = ProjectFile, content_type = "application/json"),
    responses(
        (status = 200, description = "The project as it now stands, with what the import changed", body = ProjectFileImported),
        (status = 400, description = "Not a project file this server reads, or one whose rows cannot be stored (code `invalid_project_file`), or one written by a later version (code `project_file_too_new`)", body = ApiError),
        (status = 401, description = "Missing or invalid token", body = ApiError),
        (status = 409, description = "The project belongs to another account on this server (code `project_of_another_owner`)", body = ApiError),
        (status = 413, description = "The file is larger than 512 MiB", body = ApiError),
        (status = 421, description = "Unexpected Host header", body = ApiError),
    ),
)]
pub async fn import_project_file_body(
    State(state): State<AppState>,
    Owner(owner): Owner,
    body: Body,
) -> Result<Json<ProjectFileImported>, ApiFailure> {
    let bytes = to_bytes(body, MAX_PROJECT_FILE_BYTES).await.map_err(|_| {
        ApiFailure::new(
            StatusCode::PAYLOAD_TOO_LARGE,
            "payload_too_large",
            "a project file may hold at most 512 MiB",
        )
    })?;
    Ok(Json(import_project_file(&state, owner, &bytes).await?))
}

/// Imports the project file at a path on the server's machine, as `importProjectFile` imports one sent in the body.
#[utoipa::path(
    post,
    path = "/projects/import-local",
    tag = "projects",
    operation_id = "importProjectFileLocal",
    security(("bearer_token" = [])),
    request_body = ProjectFileImportLocalRequest,
    responses(
        (status = 200, description = "The project as it now stands, with what the import changed", body = ProjectFileImported),
        (status = 400, description = "Not a project file this server reads, or one whose rows cannot be stored (code `invalid_project_file`), or one written by a later version (code `project_file_too_new`), or a file that could not be read", body = ApiError),
        (status = 401, description = "Missing or invalid token", body = ApiError),
        (status = 403, description = "The token may not read local paths (code `local_paths_not_allowed`)", body = ApiError),
        (status = 404, description = "Nothing at the given path", body = ApiError),
        (status = 409, description = "The project belongs to another account on this server (code `project_of_another_owner`)", body = ApiError),
        (status = 421, description = "Unexpected Host header", body = ApiError),
    ),
)]
pub async fn import_project_file_local(
    State(state): State<AppState>,
    Extension(principal): Extension<Principal>,
    Json(request): Json<ProjectFileImportLocalRequest>,
) -> Result<Json<ProjectFileImported>, ApiFailure> {
    let bytes = resolve_local_path(&principal, &state.config, &request.path).await?;
    let imported = import_project_file(&state, principal.owner_id(), &bytes).await?;
    Ok(Json(imported))
}
