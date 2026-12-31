//! The one gate for every request that names a file on the server's own file system.
//! A file inside one of the server's own directories is readable with any token, since
//! the server put it there itself; any other path needs a principal allowed to read local paths.
//! A path that is not absolute names no file: a project file made to share holds bare file names,
//! which must not lead to whatever lies in the server's working directory.

use std::io::ErrorKind;
use std::path::Path;

use axum::http::StatusCode;

use crate::auth::error_body::{ApiFailure, bad_request, not_found};
use crate::auth::principal::Principal;
use crate::config::ApiConfig;

/// The error code of a request whose token may not read files on the server.
pub const LOCAL_PATHS_NOT_ALLOWED: &str = "local_paths_not_allowed";

/// Reads the file at `path` when the request's principal may read local paths.
pub async fn resolve_local_path(
    principal: &Principal,
    config: &ApiConfig,
    path: &str,
) -> Result<Vec<u8>, ApiFailure> {
    ensure_local_path_readable(principal, config, path)?;
    tokio::fs::read(path)
        .await
        .map_err(|error| describe_read_error(path, error))
}

/// Reads the file at `path` as UTF-8 text when the request's principal may read local paths.
pub async fn resolve_local_text(
    principal: &Principal,
    config: &ApiConfig,
    path: &str,
) -> Result<String, ApiFailure> {
    ensure_local_path_readable(principal, config, path)?;
    tokio::fs::read_to_string(path)
        .await
        .map_err(|error| describe_read_error(path, error))
}

/// Checks that a file exists at `path` without reading it, when the request's principal
/// allows local paths, and returns the file's canonical absolute path. Store this path rather
/// than the one given, so that each file has a single spelling in storage.
pub async fn resolve_local_file(
    principal: &Principal,
    config: &ApiConfig,
    path: &str,
) -> Result<String, ApiFailure> {
    ensure_local_path_readable(principal, config, path)?;
    let canonical = tokio::fs::canonicalize(path)
        .await
        .map_err(|error| describe_read_error(path, error))?;
    let metadata = tokio::fs::metadata(&canonical)
        .await
        .map_err(|error| describe_read_error(path, error))?;
    if !metadata.is_file() {
        return Err(not_found(format!("no file at {path:?}")));
    }
    dunce::simplified(&canonical)
        .to_path_buf()
        .into_os_string()
        .into_string()
        .map_err(|_| bad_request(format!("the path of {path:?} is not valid UTF-8")))
}

/// Checks that the request may read the file at `path`: any token may read a file in one
/// of the server's own directories, and a principal allowed to read local paths may read any.
/// 404 for a path that is not absolute, as for a file that is not there.
pub fn ensure_local_path_readable(
    principal: &Principal,
    config: &ApiConfig,
    path: &str,
) -> Result<(), ApiFailure> {
    let is_absolute = Path::new(path).is_absolute();
    if is_absolute && config.is_server_path(path) {
        return Ok(());
    }
    ensure_local_paths_allowed(principal, config)?;
    if is_absolute {
        Ok(())
    } else {
        Err(not_found(format!("no file at {path:?}")))
    }
}

/// Checks that the request may name any file on the server's machine.
pub fn ensure_local_paths_allowed(
    principal: &Principal,
    config: &ApiConfig,
) -> Result<(), ApiFailure> {
    if principal.allows_local_paths(config) {
        Ok(())
    } else {
        Err(ApiFailure::new(
            StatusCode::FORBIDDEN,
            LOCAL_PATHS_NOT_ALLOWED,
            "this token may not name files on the server's machine",
        ))
    }
}

fn describe_read_error(path: &str, error: std::io::Error) -> ApiFailure {
    match error.kind() {
        ErrorKind::NotFound => not_found(format!("no file at {path:?}")),
        _ => bad_request(format!("could not read {path:?}: {error}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config(allow_local_paths: bool) -> ApiConfig {
        ApiConfig::for_loopback(1, "t".to_string(), allow_local_paths)
    }

    fn fixture(name: &str) -> String {
        format!("{}/../../fixtures/{name}", env!("CARGO_MANIFEST_DIR"))
    }

    #[tokio::test]
    async fn reads_a_file_when_allowed() {
        let text = resolve_local_text(&Principal::Launch, &config(true), &fixture("sample.srt"))
            .await
            .unwrap();
        assert!(text.contains("-->"));
    }

    #[tokio::test]
    async fn refuses_with_forbidden_when_not_allowed() {
        let failure =
            resolve_local_text(&Principal::Launch, &config(false), &fixture("sample.srt"))
                .await
                .unwrap_err();
        assert_eq!(failure.status, StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn names_the_refusal_code() {
        let failure =
            resolve_local_path(&Principal::Launch, &config(false), &fixture("sample.srt"))
                .await
                .unwrap_err();
        assert_eq!(failure.error.code, "local_paths_not_allowed");
    }

    #[tokio::test]
    async fn reads_a_file_in_a_server_dir_when_local_paths_are_not_allowed() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("a.srt");
        std::fs::write(&file, "1\n00:00:00,000 --> 00:00:01,000\nhi\n").unwrap();
        let mut config = config(false);
        config.server_dirs.push(dir.path().to_path_buf());
        let text = resolve_local_text(&Principal::Launch, &config, &file.to_string_lossy())
            .await
            .unwrap();
        assert!(text.contains("-->"));
    }

    #[tokio::test]
    async fn resolves_an_existing_file_to_its_canonical_path() {
        let path = format!("{}/../../fixtures/./sample.mp4", env!("CARGO_MANIFEST_DIR"));
        let canonical = dunce::canonicalize(&path).unwrap();
        let result = resolve_local_file(&Principal::Launch, &config(true), &path).await;
        assert_eq!(result, Ok(canonical.to_string_lossy().into_owned()));
    }

    #[tokio::test]
    async fn reports_a_directory_as_not_found() {
        let failure = resolve_local_file(&Principal::Launch, &config(true), &fixture(""))
            .await
            .unwrap_err();
        assert_eq!(failure.status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn reports_a_missing_file_as_not_found() {
        let failure = resolve_local_path(&Principal::Launch, &config(true), &fixture("missing"))
            .await
            .unwrap_err();
        assert_eq!(failure.status, StatusCode::NOT_FOUND);
    }

    /// Cargo runs tests in the crate's directory, where this file exists.
    const FILE_IN_WORKING_DIRECTORY: &str = "Cargo.toml";

    #[tokio::test]
    async fn does_not_find_a_bare_file_name_in_the_working_directory() {
        let failure =
            resolve_local_file(&Principal::Launch, &config(true), FILE_IN_WORKING_DIRECTORY)
                .await
                .unwrap_err();
        assert_eq!(failure.status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn does_not_take_a_bare_file_name_for_a_file_in_a_server_dir() {
        let mut config = config(false);
        config.server_dirs.push(env!("CARGO_MANIFEST_DIR").into());
        let failure = resolve_local_text(&Principal::Launch, &config, FILE_IN_WORKING_DIRECTORY)
            .await
            .unwrap_err();
        assert_eq!(failure.error.code, LOCAL_PATHS_NOT_ALLOWED);
    }
}
