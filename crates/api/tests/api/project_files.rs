use easyimmerse_storage::Storage;
use serde_json::{Value, json};

use crate::support::{TestServer, spawn_test_server, spawn_test_server_with_storage};

const PROJECT: &str = "placeholder-1";

async fn export(server: &TestServer) -> crate::support::TestResponse {
    server
        .post_json(
            &format!("/projects/{PROJECT}/export"),
            &json!({ "save_path": null }),
        )
        .await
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
    let response = target
        .post_bytes("/projects/import", "application/json", file)
        .await;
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
                &json!({ "save_path": path.to_str().unwrap() }),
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
                &json!({ "save_path": "/nowhere/German.easyimmerse-project" }),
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
                &json!({ "save_path": path.to_str().unwrap(), "staged": true }),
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
        let response = target
            .post_bytes("/projects/import", "application/json", file)
            .await;
        assert_eq!(response.json()["project"]["id"], PROJECT);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn refuses_a_body_that_is_not_a_project_file() {
        let server = spawn_test_server(false).await;
        let response = server
            .post_bytes("/projects/import", "application/json", b"garbage".to_vec())
            .await;
        assert_eq!(response.status, 400);
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn names_the_code_of_a_body_that_is_not_a_project_file() {
        let server = spawn_test_server(false).await;
        let response = server
            .post_bytes("/projects/import", "application/json", b"garbage".to_vec())
            .await;
        assert_eq!(response.json()["code"], "invalid_project_file");
    }

    #[tokio::test(flavor = "multi_thread")]
    async fn names_the_code_of_a_file_that_is_too_new() {
        let server = spawn_test_server(false).await;
        let file = json!({ "format": "easyimmerse-project", "format_version": 2 });
        let response = server.post_json("/projects/import", &file).await;
        assert_eq!(response.json()["code"], "project_file_too_new");
    }
}

mod import_local {
    use super::*;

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
                &json!({ "path": path.to_str().unwrap() }),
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
                &json!({ "path": "/nowhere/German.easyimmerse-project" }),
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
        let response = device
            .post_bytes("/projects/import", "application/json", file)
            .await;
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
