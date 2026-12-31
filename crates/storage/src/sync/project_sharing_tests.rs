//! What a project file made to share holds, and how a file is described before it is imported.

use easyimmerse_core::media_file::MediaFileSource;
use easyimmerse_core::project_file::{ProjectFilePurpose, ProjectStanding};
use easyimmerse_core::text_source::TextSource;

use super::project_preview::ProjectRowsPreview;
use super::sync_test_support::{FOLDER, WHOLE, exported, exported_for, file_rows, full_project};
use super::tables::SyncTable;
use crate::review_test_support::{NOON_MS, account_owner, launch, make_flashcard, project};
use crate::{OwnerId, Storage, StorageError};

/// A store that imported the shared file of the full project.
fn shared() -> Storage {
    let rows = exported_for(&full_project(), &project(), ProjectFilePurpose::Share);
    let storage = Storage::open_in_memory().unwrap();
    storage
        .import_project_rows(&launch(), &project(), &file_rows(rows), &WHOLE, NOON_MS)
        .unwrap();
    storage
}

mod a_file_to_share {
    use super::*;

    #[test]
    fn holds_only_the_content_tables() {
        let rows = exported_for(&full_project(), &project(), ProjectFilePurpose::Share);
        let mut tables: Vec<SyncTable> = rows.iter().map(|row| row.table).collect();
        tables.dedup();
        assert_eq!(
            tables
                .iter()
                .map(|table| table.as_str())
                .collect::<Vec<_>>(),
            [
                "projects",
                "media_files",
                "subtitle_tracks",
                "alignments",
                "flashcards"
            ]
        );
    }

    #[test]
    fn names_no_folder() {
        let rows = exported_for(&full_project(), &project(), ProjectFilePurpose::Share);
        assert!(!format!("{rows:?}").contains(FOLDER));
    }

    #[test]
    fn keeps_the_name_of_a_local_file() {
        assert_eq!(
            shared().list_media_files(&project()).unwrap()[0].source,
            MediaFileSource::Path {
                path: "Folge 1.mkv".to_string()
            }
        );
    }

    #[test]
    fn keeps_the_name_of_a_subtitles_file() {
        let storage = shared();
        let video = &storage.list_media_files(&project()).unwrap()[0];
        let track = &storage.list_subtitle_tracks(&video.id).unwrap()[0];
        assert_eq!(
            storage.get_subtitle_track(&track.id).unwrap().source,
            TextSource::Path {
                path: "Folge 1.srt".to_string()
            }
        );
    }

    #[test]
    fn keeps_the_library_item_of_a_media_file() {
        let media_files = shared().list_media_files(&project()).unwrap();
        assert!(media_files.iter().any(|media_file| matches!(
            &media_file.source,
            MediaFileSource::Library { item_id } if item_id.0 == "item-1"
        )));
    }

    #[test]
    fn holds_flashcards_that_never_reached_anki() {
        let card = shared().list_flashcards(&project()).unwrap().remove(0);
        assert_eq!(
            (card.exported_at_ms, card.sent_at_ms, card.was_packaged),
            (None, None, false)
        );
    }

    #[test]
    fn backs_up_none_of_the_projects_changes() {
        let snapshot = full_project()
            .project_snapshot(&launch(), &project(), ProjectFilePurpose::Share)
            .unwrap();
        assert_eq!(snapshot.through_seq, 0);
    }
}

mod a_preview {
    use super::*;

    fn preview(storage: &Storage, owner: &OwnerId) -> ProjectRowsPreview {
        let rows = file_rows(exported(&full_project(), &project()));
        storage
            .preview_project_rows(owner, &project(), &rows)
            .unwrap()
    }

    #[test]
    fn counts_what_the_file_holds() {
        let preview = preview(&Storage::open_in_memory().unwrap(), &launch());
        assert_eq!(
            preview,
            ProjectRowsPreview {
                media_file_count: 4,
                flashcard_count: 1,
                review_count: 1,
                has_review_history: true,
                standing: ProjectStanding::Unknown,
            }
        );
    }

    #[test]
    fn tells_that_a_shared_file_holds_no_history() {
        let rows = exported_for(&full_project(), &project(), ProjectFilePurpose::Share);
        let preview = Storage::open_in_memory()
            .unwrap()
            .preview_project_rows(&launch(), &project(), &file_rows(rows))
            .unwrap();
        assert!(!preview.has_review_history);
    }

    #[test]
    fn tells_that_the_person_has_the_project() {
        let standing = preview(&full_project(), &launch()).standing;
        assert_eq!(standing, ProjectStanding::Present);
    }

    #[test]
    fn tells_that_the_person_deleted_the_project() {
        let storage = full_project();
        storage.delete_project(&project()).unwrap();
        let standing = preview(&storage, &launch()).standing;
        assert_eq!(standing, ProjectStanding::Deleted);
    }

    #[test]
    fn tells_that_the_project_belongs_to_another_account() {
        let storage = full_project();
        let other = account_owner(&storage);
        let standing = preview(&storage, &other).standing;
        assert_eq!(standing, ProjectStanding::OfAnotherAccount);
    }

    #[test]
    fn stores_nothing() {
        let storage = Storage::open_in_memory().unwrap();
        preview(&storage, &launch());
        assert!(storage.list_projects(&launch()).unwrap().is_empty());
    }

    #[test]
    fn refuses_rows_without_their_project() {
        let source = full_project();
        make_flashcard(&source, &project(), "Haus");
        let mut rows = file_rows(exported(&source, &project()));
        rows.retain(|row| row.table != SyncTable::Projects);
        let result =
            Storage::open_in_memory()
                .unwrap()
                .preview_project_rows(&launch(), &project(), &rows);
        assert!(matches!(result, Err(StorageError::ProjectFileInvalid(_))));
    }
}
