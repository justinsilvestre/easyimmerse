use easyimmerse_storage::Storage;
use serde_json::{Value, json};

use crate::support::{
    TestResponse, TestServer, spawn_test_server, spawn_test_server_with_accounts,
    spawn_test_server_with_storage,
};

const PROJECT: &str = "placeholder-1";

/// The import of a file into the project it was exported from, with its review history.
const IMPORT: &str = "/projects/import?target=original&includes_review_history=true";
const IMPORT_COPY: &str = "/projects/import?target=copy&includes_review_history=true";

async fn export(server: &TestServer) -> TestResponse {
    export_for(server, "backup").await
}

async fn export_for(server: &TestServer, purpose: &str) -> TestResponse {
    server
        .post_json(
            &format!("/projects/{PROJECT}/export"),
            &json!({ "purpose": purpose, "save_path": null }),
        )
        .await
}

async fn import(server: &TestServer, path: &str, file: Vec<u8>) -> TestResponse {
    let response = server.post_bytes(path, "application/json", file).await;
    assert_eq!(response.status, 200, "{}", response.text());
    response
}

/// Whether the file holds a row of the table.
fn holds(file: &Value, table: &str) -> bool {
    let rows = file["rows"].as_array().unwrap();
    rows.iter().any(|row| row["table"] == table)
}

/// A server whose project has one flashcard, answered once in the review.
async fn reviewed_server(allow_local_paths: bool) -> TestServer {
    let server = spawn_test_server(allow_local_paths).await;
    create_flashcard(&server, "Haus").await;
    let flashcards = server
        .get(&format!("/projects/{PROJECT}/flashcards"))
        .await
        .json();
    let answer = json!({
        "flashcard_id": flashcards["flashcards"][0]["id"],
        "rating": "good",
        "utc_offset_min": 0,
        "duration_ms": 1000,
    });
    let response = server
        .post_json(&format!("/projects/{PROJECT}/review/answers"), &answer)
        .await;
    assert!(response.status < 300, "{}", response.text());
    server
}

/// The token of a new account on the server.
async fn account_token(server: &TestServer) -> String {
    let body = json!({ "email": "second@example.com", "password": "correct horse" });
    let response = server
        .request("POST", "/auth/signup")
        .without_token()
        .json(&body)
        .send()
        .await;
    response.json()["token"].as_str().unwrap().to_string()
}

async fn create_flashcard(server: &TestServer, word: &str) {
    let id = hex::encode(rand::random::<[u8; 16]>());
    let draft = json!({
        "media_file_id": null,
        "cue_index": 0,
        "word_start": 0,
        "content": {
            "word": word,
            "word_pronunciation": "",
            "l1_definition": "",
            "l2_definition": "",
            "text_context": "",
            "text_context_translation": "",
            "text_context_pronunciation": "",
            "audio_context": null,
            "screenshot": null,
            "tags": [],
        },
        "included_fields": ["word"],
    });
    let response = server
        .post_json(
            &format!("/projects/{PROJECT}/flashcards"),
            &json!({ "id": id, "draft": draft }),
        )
        .await;
    assert_eq!(response.status, 201, "{}", response.text());
}

async fn empty_server(allow_local_paths: bool) -> TestServer {
    let storage = Storage::open_in_memory().expect("an in-memory database");
    spawn_test_server_with_storage(allow_local_paths, storage).await
}

/// Exports the placeholder project with one flashcard and imports the file into an empty server.
async fn imported_elsewhere() -> TestServer {
    let source = spawn_test_server(false).await;
    create_flashcard(&source, "Haus").await;
    let file = export(&source).await.bytes;
    let target = empty_server(false).await;
    let response = target.post_bytes(IMPORT, "application/json", file).await;
    assert_eq!(response.status, 200, "{}", response.text());
    target
}

async fn is_backed_up(server: &TestServer) -> Value {
    server.get(&format!("/projects/{PROJECT}")).await.json()["is_backed_up"].clone()
}

mod export {
    use super::*;

    #[tokio::test(flavor = "multi_thread")]
    async fn downloads_a_file_in_the_project_format() {
        let server = spawn_test_server(false).await;
        assert_eq!(
            export(&server).await.json()["format"],
            "easyimmerse-project"
        );
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn includes_the_projects_own_row() {
        let server = spawn_test_server(false).await;
        let file = export(&server).await.json();
        let rows = file["rows"].as_array().unwrap();
        assert!(
            rows.iter()
                .any(|row| row["table"] == "projects" && row["key"] == PROJECT)
        );
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn names_the_file_after_the_project() {
        let server = spawn_test_server(false).await;
        let response = export(&server).await;
        assert!(
            response
                .header("content-disposition")
                .unwrap()
                .contains(".easyimmerse-project\"")
        );
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn writes_the_file_at_a_save_path() {
        let server = spawn_test_server(true).await;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("German.easyimmerse-project");
        server
            .post_json(
                &format!("/projects/{PROJECT}/export"),
                &json!({ "purpose": "backup", "save_path": path.to_str().unwrap() }),
            )
            .await;
        assert!(path.is_file());
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn refuses_a_save_path_when_local_paths_are_not_allowed() {
        let server = spawn_test_server(false).await;
        let response = server
            .post_json(
                &format!("/projects/{PROJECT}/export"),
                &json!({ "purpose": "backup", "save_path": "/nowhere/German.easyimmerse-project" }),
            )
            .await;
        assert_eq!(response.status, 403);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn marks_the_project_backed_up() {
        let server = spawn_test_server(false).await;
        export(&server).await;
        assert_eq!(is_backed_up(&server).await, true);
    }

    /// Exports the project to a staging path and returns the server's answer.
    async fn stage(server: &TestServer) -> Value {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("German.easyimmerse-project");
        server
            .post_json(
                &format!("/projects/{PROJECT}/export"),
                &json!({ "purpose": "backup", "save_path": path.to_str().unwrap(), "staged": true }),
            )
            .await
            .json()
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn leaves_the_project_not_backed_up_while_its_file_is_only_staged() {
        let server = spawn_test_server(true).await;
        stage(&server).await;
        assert_eq!(is_backed_up(&server).await, false);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn marks_the_project_backed_up_once_a_copy_of_the_staged_file_is_kept() {
        let server = spawn_test_server(true).await;
        let staged = stage(&server).await;
        server
            .post_json(
                &format!("/projects/{PROJECT}/exported"),
                &json!({ "through_seq": staged["through_seq"] }),
            )
            .await;
        assert_eq!(is_backed_up(&server).await, true);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn leaves_the_project_not_backed_up_after_a_later_change() {
        let server = spawn_test_server(false).await;
        export(&server).await;
        create_flashcard(&server, "Baum").await;
        assert_eq!(is_backed_up(&server).await, false);
    }
}

mod import {
    use super::*;

    #[tokio::test(flavor = "multi_thread")]
    async fn lists_the_project_on_another_server() {
        let server = imported_elsewhere().await;
        let projects = server.get("/projects").await.json();
        assert_eq!(projects["projects"][0]["id"], PROJECT);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn brings_the_projects_flashcards_to_another_server() {
        let server = imported_elsewhere().await;
        let flashcards = server
            .get(&format!("/projects/{PROJECT}/flashcards"))
            .await
            .json();
        assert_eq!(flashcards["flashcards"].as_array().unwrap().len(), 1);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn answers_the_imported_project() {
        let source = spawn_test_server(false).await;
        let file = export(&source).await.bytes;
        let target = empty_server(false).await;
        let response = target.post_bytes(IMPORT, "application/json", file).await;
        assert_eq!(response.json()["project"]["id"], PROJECT);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn refuses_a_body_that_is_not_a_project_file() {
        let server = spawn_test_server(false).await;
        let response = server
            .post_bytes(IMPORT, "application/json", b"garbage".to_vec())
            .await;
        assert_eq!(response.status, 400);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn names_the_code_of_a_body_that_is_not_a_project_file() {
        let server = spawn_test_server(false).await;
        let response = server
            .post_bytes(IMPORT, "application/json", b"garbage".to_vec())
            .await;
        assert_eq!(response.json()["code"], "invalid_project_file");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn names_the_code_of_a_file_that_is_too_new() {
        let server = spawn_test_server(false).await;
        let file = json!({ "format": "easyimmerse-project", "format_version": 2 });
        let response = server.post_json(IMPORT, &file).await;
        assert_eq!(response.json()["code"], "project_file_too_new");
    }
}

mod import_as_a_copy {
    use super::*;

    #[tokio::test(flavor = "multi_thread")]
    async fn answers_a_project_with_an_id_of_its_own() {
        let server = spawn_test_server(false).await;
        let file = export(&server).await.bytes;
        let imported = import(&server, IMPORT_COPY, file).await.json();
        assert_ne!(imported["project"]["id"], PROJECT);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn happens_to_a_shared_file_whatever_the_target() {
        let server = spawn_test_server(false).await;
        let file = export_for(&server, "share").await.bytes;
        let imported = import(&server, IMPORT, file).await.json();
        assert_ne!(imported["project"]["id"], PROJECT);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn lets_an_account_import_the_project_of_another() {
        let server = spawn_test_server_with_accounts(true).await;
        let file = export(&server).await.bytes;
        let token = account_token(&server).await;
        let request = server.request("POST", IMPORT_COPY).with_token(&token);
        let response = request
            .header("Content-Type", "application/json")
            .body(file)
            .send()
            .await;
        assert_eq!(response.status, 200, "{}", response.text());
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn is_the_only_way_to_import_the_project_of_another_account() {
        let server = spawn_test_server_with_accounts(true).await;
        let file = export(&server).await.bytes;
        let token = account_token(&server).await;
        let request = server.request("POST", IMPORT).with_token(&token);
        let response = request
            .header("Content-Type", "application/json")
            .body(file)
            .send()
            .await;
        assert_eq!(response.json()["code"], "project_of_another_owner");
    }
}

mod import_options {
    use super::*;

    async fn holds_history_after_importing(path: &str) -> bool {
        let file = export(&reviewed_server(false).await).await.bytes;
        let target = empty_server(false).await;
        let imported = import(&target, path, file).await.json();
        let id = imported["project"]["id"].as_str().unwrap();
        let exported = target
            .post_json(
                &format!("/projects/{id}/export"),
                &json!({ "purpose": "backup", "save_path": null }),
            )
            .await;
        holds(&exported.json(), "review_log")
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn bring_the_review_history_to_the_original() {
        assert!(holds_history_after_importing(IMPORT).await);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn leave_the_review_history_out_of_the_original() {
        let path = "/projects/import?target=original&includes_review_history=false";
        assert!(!holds_history_after_importing(path).await);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn bring_the_review_history_to_a_copy() {
        assert!(holds_history_after_importing(IMPORT_COPY).await);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn leave_the_review_history_out_of_a_copy() {
        let path = "/projects/import?target=copy&includes_review_history=false";
        assert!(!holds_history_after_importing(path).await);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn are_required() {
        let server = spawn_test_server(false).await;
        let file = export(&server).await.bytes;
        let response = server
            .post_bytes("/projects/import", "application/json", file)
            .await;
        assert_eq!(response.status, 400);
    }
}

mod export_to_share {
    use super::*;

    async fn save(server: &TestServer, staged: bool) -> Value {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("German.easyimmerse-project");
        server
            .post_json(
                &format!("/projects/{PROJECT}/export"),
                &json!({ "purpose": "share", "save_path": path.to_str().unwrap(), "staged": staged }),
            )
            .await
            .json()
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn names_its_purpose_in_the_file() {
        let server = spawn_test_server(false).await;
        let file = export_for(&server, "share").await.json();
        assert_eq!(file["purpose"], "share");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn leaves_out_the_review_history() {
        let server = reviewed_server(false).await;
        let file = export_for(&server, "share").await.json();
        assert!(!holds(&file, "review_log"));
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn leaves_the_project_not_backed_up_when_downloaded() {
        let server = spawn_test_server(false).await;
        export_for(&server, "share").await;
        assert_eq!(is_backed_up(&server).await, false);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn leaves_the_project_not_backed_up_when_saved() {
        let server = spawn_test_server(true).await;
        save(&server, false).await;
        assert_eq!(is_backed_up(&server).await, false);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn leaves_the_project_not_backed_up_once_a_copy_of_the_staged_file_is_kept() {
        let server = spawn_test_server(true).await;
        let staged = save(&server, true).await;
        server
            .post_json(
                &format!("/projects/{PROJECT}/exported"),
                &json!({ "through_seq": staged["through_seq"] }),
            )
            .await;
        assert_eq!(is_backed_up(&server).await, false);
    }
}

mod preview {
    use super::*;

    async fn preview(server: &TestServer, file: Vec<u8>) -> TestResponse {
        server
            .post_bytes("/projects/preview-file", "application/json", file)
            .await
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn tells_what_the_file_holds() {
        let server = reviewed_server(false).await;
        let file = export(&server).await;
        let expected = json!({
            "project_name": file.json()["project_name"],
            "purpose": "backup",
            "exported_at_ms": file.json()["exported_at_ms"],
            "media_file_count": 0,
            "flashcard_count": 1,
            "review_count": 1,
            "has_review_history": true,
            "standing": "present",
        });
        assert_eq!(preview(&server, file.bytes).await.json(), expected);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn stores_nothing() {
        let file = export(&spawn_test_server(false).await).await.bytes;
        let server = empty_server(false).await;
        preview(&server, file).await;
        assert_eq!(server.get("/projects").await.json()["projects"], json!([]));
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn tells_of_a_project_the_server_never_had() {
        let file = export(&spawn_test_server(false).await).await.bytes;
        let server = empty_server(false).await;
        assert_eq!(preview(&server, file).await.json()["standing"], "unknown");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn tells_of_a_deleted_project() {
        let server = spawn_test_server(false).await;
        let file = export(&server).await.bytes;
        server.delete(&format!("/projects/{PROJECT}")).await;
        assert_eq!(preview(&server, file).await.json()["standing"], "deleted");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn tells_an_account_of_a_project_of_another() {
        let server = spawn_test_server_with_accounts(true).await;
        let file = export(&server).await.bytes;
        let token = account_token(&server).await;
        let request = server
            .request("POST", "/projects/preview-file")
            .with_token(&token);
        let response = request
            .header("Content-Type", "application/json")
            .body(file)
            .send()
            .await;
        assert_eq!(response.json()["standing"], "of_another_account");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn names_the_code_of_a_body_that_is_not_a_project_file() {
        let server = spawn_test_server(false).await;
        let response = preview(&server, b"garbage".to_vec()).await;
        assert_eq!(response.json()["code"], "invalid_project_file");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn names_the_code_of_a_file_that_is_too_new() {
        let server = spawn_test_server(false).await;
        let file = json!({ "format": "easyimmerse-project", "format_version": 2 });
        let response = preview(&server, file.to_string().into_bytes()).await;
        assert_eq!(response.json()["code"], "project_file_too_new");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn reads_the_file_at_a_path() {
        let server = spawn_test_server(true).await;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("German.easyimmerse-project");
        std::fs::write(&path, export(&server).await.bytes).unwrap();
        let response = server
            .post_json(
                "/projects/preview-file-local",
                &json!({ "path": path.to_str().unwrap() }),
            )
            .await;
        assert_eq!(response.json()["standing"], "present");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn refuses_a_path_when_local_paths_are_not_allowed() {
        let server = spawn_test_server(false).await;
        let response = server
            .post_json(
                "/projects/preview-file-local",
                &json!({ "path": "/nowhere/German.easyimmerse-project" }),
            )
            .await;
        assert_eq!(response.json()["code"], "local_paths_not_allowed");
    }
}

mod import_local {
    use super::*;

    fn whole() -> Value {
        json!({ "target": "original", "includes_review_history": true })
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn imports_the_file_at_the_path() {
        let source = spawn_test_server(false).await;
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("German.easyimmerse-project");
        std::fs::write(&path, export(&source).await.bytes).unwrap();
        let target = empty_server(true).await;
        let response = target
            .post_json(
                "/projects/import-local",
                &json!({ "path": path.to_str().unwrap(), "options": whole() }),
            )
            .await;
        assert_eq!(response.status, 200, "{}", response.text());
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn is_refused_when_local_paths_are_not_allowed() {
        let server = spawn_test_server(false).await;
        let response = server
            .post_json(
                "/projects/import-local",
                &json!({ "path": "/nowhere/German.easyimmerse-project", "options": whole() }),
            )
            .await;
        assert_eq!(response.json()["code"], "local_paths_not_allowed");
    }
}

mod import_from_another_account {
    use super::*;
    use crate::sync::{linked, sync_round};

    /// A device linked to an account, after importing and syncing a project that belongs to someone else on the same server.
    async fn device_with_a_project_the_remote_refuses() -> TestServer {
        let (remote, device) = linked().await;
        let file = export(&remote).await.bytes;
        let response = device.post_bytes(IMPORT, "application/json", file).await;
        assert_eq!(response.status, 200, "{}", response.text());
        sync_round(&device).await;
        device
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn leaves_the_project_not_backed_up_when_the_remote_refuses_it() {
        let device = device_with_a_project_the_remote_refuses().await;
        assert_eq!(is_backed_up(&device).await, false);
    }
}
