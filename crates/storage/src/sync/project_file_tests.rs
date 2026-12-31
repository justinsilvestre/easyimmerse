use easyimmerse_core::flashcard::FlashcardId;
use easyimmerse_core::library::LibraryItemId;
use easyimmerse_core::media_file::MediaFileSource;
use easyimmerse_core::project::ProjectId;
use easyimmerse_core::project_file::{ProjectFilePurpose, ProjectImportOptions};
use easyimmerse_core::review::ReviewRating;

use super::apply_pushed::PushedChange;
use super::changes::SyncChange;
use super::project_import::ProjectImport;
use super::sync_test_support::{WHOLE, exported, file_rows, suspension};
use super::tables::SyncTable;
use crate::error::StorageError;
use crate::review_test_support::{
    NOON_MS, account_owner, draft, launch, make_flashcard, other_project, project,
    project_settings, rate, seeded_storage,
};
use crate::{OwnerId, Storage};

fn has_row(rows: &[SyncChange], table: SyncTable, key: &str) -> bool {
    rows.iter().any(|row| row.table == table && row.key == key)
}

/// The rows of the placeholder project with one flashcard, as a project file holds them.
fn project_file() -> Vec<PushedChange> {
    let storage = seeded_storage();
    make_flashcard(&storage, &project(), "Haus");
    file_rows(exported(&storage, &project()))
}

fn import(
    storage: &Storage,
    owner: &OwnerId,
    rows: &[PushedChange],
) -> Result<ProjectImport, StorageError> {
    storage.import_project_rows(owner, &project(), rows, &WHOLE, NOON_MS)
}

mod export {
    use super::*;

    #[test]
    fn lists_the_projects_own_row() {
        let storage = seeded_storage();
        assert!(has_row(
            &exported(&storage, &project()),
            SyncTable::Projects,
            &project().0
        ));
    }

    #[test]
    fn lists_the_projects_flashcards() {
        let storage = seeded_storage();
        let id = make_flashcard(&storage, &project(), "Haus");
        assert!(has_row(
            &exported(&storage, &project()),
            SyncTable::Flashcards,
            &id.0
        ));
    }

    #[test]
    fn leaves_out_the_rows_of_another_project() {
        let storage = seeded_storage();
        let id = make_flashcard(&storage, &other_project(), "Haus");
        assert!(!has_row(
            &exported(&storage, &project()),
            SyncTable::Flashcards,
            &id.0
        ));
    }

    #[test]
    fn leaves_out_a_deleted_row() {
        let storage = seeded_storage();
        let id = make_flashcard(&storage, &project(), "Haus");
        storage.delete_flashcard(&id).unwrap();
        assert!(!has_row(
            &exported(&storage, &project()),
            SyncTable::Flashcards,
            &id.0
        ));
    }

    #[test]
    fn lists_the_project_before_its_children() {
        let storage = seeded_storage();
        make_flashcard(&storage, &project(), "Haus");
        assert_eq!(exported(&storage, &project())[0].table, SyncTable::Projects);
    }
}

mod import {
    use super::*;

    /// The rows of a project with a media file and a flashcard from the library of the server it was exported from.
    fn library_project_file() -> Vec<PushedChange> {
        let storage = seeded_storage();
        let source = MediaFileSource::Library {
            item_id: LibraryItemId("item-1".to_string()),
        };
        storage
            .add_media_file(&project(), "Der Hund", &source)
            .unwrap();
        let id = FlashcardId(crate::new_row::generate_id());
        storage
            .create_library_flashcard(&project(), &id, &draft("Hund"))
            .unwrap();
        file_rows(exported(&storage, &project()))
    }

    #[test]
    fn keeps_a_media_file_from_the_library_as_one() {
        let storage = Storage::open_in_memory().unwrap();
        import(&storage, &launch(), &library_project_file()).unwrap();
        assert!(matches!(
            storage.list_media_files(&project()).unwrap()[0].source,
            MediaFileSource::Library { .. }
        ));
    }

    #[test]
    fn keeps_a_flashcard_from_the_library_as_one() {
        let storage = Storage::open_in_memory().unwrap();
        import(&storage, &launch(), &library_project_file()).unwrap();
        assert!(storage.list_flashcards(&project()).unwrap()[0].is_from_library);
    }

    #[test]
    fn brings_the_review_history() {
        let source = seeded_storage();
        let id = make_flashcard(&source, &project(), "Haus");
        rate(&source, &id, ReviewRating::Good, NOON_MS);
        let storage = Storage::open_in_memory().unwrap();
        import(
            &storage,
            &launch(),
            &file_rows(exported(&source, &project())),
        )
        .unwrap();
        assert!(has_row(
            &exported(&storage, &project()),
            SyncTable::ReviewLog,
            &exported(&source, &project())
                .into_iter()
                .find(|row| row.table == SyncTable::ReviewLog)
                .unwrap()
                .key
        ));
    }

    #[test]
    fn creates_the_project_in_an_empty_store() {
        let storage = Storage::open_in_memory().unwrap();
        import(&storage, &launch(), &project_file()).unwrap();
        assert!(storage.get_project(&project()).is_ok());
    }

    #[test]
    fn creates_the_projects_flashcards_in_an_empty_store() {
        let storage = Storage::open_in_memory().unwrap();
        import(&storage, &launch(), &project_file()).unwrap();
        assert_eq!(storage.list_flashcards(&project()).unwrap().len(), 1);
    }

    #[test]
    fn of_an_unchanged_file_changes_nothing() {
        let storage = seeded_storage();
        let rows = file_rows(exported(&storage, &project()));
        let before = storage.local_change_seq().unwrap();
        import(&storage, &launch(), &rows).unwrap();
        assert_eq!(storage.local_change_seq().unwrap(), before);
    }

    #[test]
    fn keeps_a_change_made_here_after_the_export() {
        let storage = seeded_storage();
        let rows = file_rows(exported(&storage, &project()));
        storage
            .update_project(&project(), &project_settings("Deutsch"))
            .unwrap();
        import(&storage, &launch(), &rows).unwrap();
        assert_eq!(
            storage.get_project(&project()).unwrap().settings.name,
            "Deutsch"
        );
    }

    #[test]
    fn restores_a_project_deleted_here() {
        let storage = seeded_storage();
        make_flashcard(&storage, &project(), "Haus");
        let rows = file_rows(exported(&storage, &project()));
        storage.delete_project(&project()).unwrap();
        storage
            .import_project_rows(
                &launch(),
                &project(),
                &rows,
                &WHOLE,
                crate::new_row::now_ms(),
            )
            .unwrap();
        assert_eq!(storage.list_flashcards(&project()).unwrap().len(), 1);
    }

    #[test]
    fn fails_for_a_project_of_another_owner() {
        let storage = seeded_storage();
        let rows = file_rows(exported(&storage, &project()));
        let other = account_owner(&storage);
        assert!(matches!(
            import(&storage, &other, &rows),
            Err(StorageError::ProjectOfAnotherOwner(_))
        ));
    }

    #[test]
    fn writes_nothing_when_a_row_cannot_be_stored() {
        let storage = Storage::open_in_memory().unwrap();
        let mut rows = project_file();
        let flashcard = rows
            .iter_mut()
            .find(|row| row.table == SyncTable::Flashcards)
            .unwrap();
        flashcard.data.as_mut().unwrap().remove("project_id");
        let _ = import(&storage, &launch(), &rows);
        assert!(storage.get_project(&project()).is_err());
    }

    #[test]
    fn rejects_a_row_of_another_project() {
        let storage = seeded_storage();
        let mut rows = project_file();
        make_flashcard(&storage, &other_project(), "Baum");
        rows.extend(
            file_rows(exported(&storage, &other_project()))
                .into_iter()
                .filter(|row| row.table == SyncTable::Flashcards),
        );
        assert!(matches!(
            import(&Storage::open_in_memory().unwrap(), &launch(), &rows),
            Err(StorageError::ProjectFileInvalid(_))
        ));
    }

    #[test]
    fn rejects_a_table_outside_projects() {
        let mut rows = project_file();
        rows.push(PushedChange {
            table: SyncTable::Preferences,
            key: "theme".to_string(),
            updated_at_ms: NOON_MS,
            is_deleted: false,
            data: None,
            base_updated_at_ms: None,
        });
        assert!(matches!(
            import(&Storage::open_in_memory().unwrap(), &launch(), &rows),
            Err(StorageError::ProjectFileInvalid(_))
        ));
    }
}

mod import_without_review_history {
    use super::*;

    const WITHOUT_HISTORY: ProjectImportOptions = ProjectImportOptions {
        includes_review_history: false,
        ..WHOLE
    };

    fn history(storage: &Storage) -> Vec<SyncChange> {
        exported(storage, &project())
            .into_iter()
            .filter(|row| row.table.is_review_history())
            .collect()
    }

    /// A project whose one flashcard was reviewed and suspended.
    fn reviewed_storage() -> Storage {
        let storage = seeded_storage();
        let id = make_flashcard(&storage, &project(), "Haus");
        rate(&storage, &id, ReviewRating::Good, NOON_MS);
        storage
            .hold_review_card(&project(), &id, &suspension(), NOON_MS)
            .unwrap();
        storage
    }

    #[test]
    fn leaves_out_the_history_of_the_file() {
        let rows = file_rows(exported(&reviewed_storage(), &project()));
        let storage = Storage::open_in_memory().unwrap();
        storage
            .import_project_rows(&launch(), &project(), &rows, &WITHOUT_HISTORY, NOON_MS)
            .unwrap();
        assert_eq!(history(&storage), vec![]);
    }

    #[test]
    fn keeps_the_history_already_here() {
        let storage = reviewed_storage();
        let before = history(&storage);
        let rows = file_rows(exported(&storage, &project()));
        storage
            .import_project_rows(&launch(), &project(), &rows, &WITHOUT_HISTORY, NOON_MS)
            .unwrap();
        assert_eq!(history(&storage), before);
    }
}

mod import_over_deletions {
    use easyimmerse_core::media_file::MediaFileId;

    use super::*;

    fn add_media_file(storage: &Storage, name: &str) -> MediaFileId {
        let source = MediaFileSource::Path {
            path: format!("/media/{name}"),
        };
        storage
            .add_media_file(&project(), name, &source)
            .unwrap()
            .id
    }

    fn now_ms() -> u64 {
        crate::new_row::now_ms()
    }

    fn import_now(storage: &Storage, rows: &[PushedChange]) -> ProjectImport {
        storage
            .import_project_rows(&launch(), &project(), rows, &WHOLE, now_ms())
            .unwrap()
    }

    fn review_count(storage: &Storage) -> usize {
        exported(storage, &project())
            .iter()
            .filter(|row| row.table == SyncTable::ReviewLog)
            .count()
    }

    /// A store that deleted a media file, and the project's rows from another device,
    /// which still has the media file and made a flashcard from it and reviewed it.
    fn without_media_file_and_flashcard() -> (Storage, Vec<PushedChange>) {
        let storage = seeded_storage();
        let media_file_id = add_media_file(&storage, "Folge 1.mkv");
        let source = seeded_storage();
        let rows = file_rows(exported(&storage, &project()));
        source
            .import_project_rows(&launch(), &project(), &rows, &WHOLE, now_ms())
            .unwrap();
        let id = FlashcardId(crate::new_row::generate_id());
        let mut card = draft("Haus");
        card.media_file_id = Some(media_file_id.clone());
        source.create_flashcard(&project(), &id, &card).unwrap();
        rate(&source, &id, ReviewRating::Good, NOON_MS);
        storage.remove_media_file(&media_file_id).unwrap();
        (storage, file_rows(exported(&source, &project())))
    }

    #[test]
    fn keeps_a_flashcard_whose_media_file_was_deleted_here() {
        let (storage, rows) = without_media_file_and_flashcard();
        import_now(&storage, &rows);
        assert_eq!(
            storage.list_flashcards(&project()).unwrap()[0].media_file_id,
            None
        );
    }

    #[test]
    fn keeps_the_reviews_of_a_flashcard_whose_media_file_was_deleted_here() {
        let (storage, rows) = without_media_file_and_flashcard();
        import_now(&storage, &rows);
        assert_eq!(review_count(&storage), 1);
    }

    #[test]
    fn keeps_a_media_file_deleted_here_after_the_export_deleted() {
        let (storage, rows) = without_media_file_and_flashcard();
        import_now(&storage, &rows);
        assert!(storage.list_media_files(&project()).unwrap().is_empty());
    }

    #[test]
    fn leaves_out_the_reviews_of_a_flashcard_deleted_here() {
        let storage = seeded_storage();
        let id = make_flashcard(&storage, &project(), "Haus");
        rate(&storage, &id, ReviewRating::Good, NOON_MS);
        let rows = file_rows(exported(&storage, &project()));
        storage.delete_flashcard(&id).unwrap();
        import_now(&storage, &rows);
        assert_eq!(review_count(&storage), 0);
    }

    #[test]
    fn restores_a_project_whose_translation_was_deleted_before_it() {
        let storage = seeded_storage();
        let original = add_media_file(&storage, "original.epub");
        let translation = add_media_file(&storage, "translation.epub");
        storage
            .set_translation_document(&original, Some(&translation))
            .unwrap();
        let mut rows = file_rows(exported(&storage, &project()));
        // The original comes first, so that it names a translation that has yet to come back.
        rows.sort_by_key(|row| row.key == translation.0);
        storage.remove_media_file(&translation).unwrap();
        storage.delete_project(&project()).unwrap();
        import_now(&storage, &rows);
        assert_eq!(storage.list_media_files(&project()).unwrap().len(), 2);
    }

    #[test]
    fn restores_a_project_deleted_by_a_device_whose_clock_is_ahead() {
        let storage = seeded_storage();
        let rows = file_rows(exported(&storage, &project()));
        storage.delete_project(&project()).unwrap();
        let ten_minutes_ago = now_ms() - 600_000;
        storage
            .import_project_rows(&launch(), &project(), &rows, &WHOLE, ten_minutes_ago)
            .unwrap();
        assert!(storage.get_project(&project()).is_ok());
    }
}

mod import_of_a_crafted_file {
    use serde_json::Value;

    use super::*;

    fn with_value(table: SyncTable, column: &str, value: &str) -> Vec<PushedChange> {
        let mut rows = project_file();
        let row = rows.iter_mut().find(|row| row.table == table).unwrap();
        row.data
            .as_mut()
            .unwrap()
            .insert(column.to_string(), Value::from(value));
        rows
    }

    fn is_refused(rows: &[PushedChange]) -> bool {
        let storage = Storage::open_in_memory().unwrap();
        matches!(
            import(&storage, &launch(), rows),
            Err(StorageError::ProjectFileInvalid(_))
        )
    }

    #[test]
    fn is_refused_when_the_projects_settings_cannot_be_read() {
        assert!(is_refused(&with_value(
            SyncTable::Projects,
            "flashcard_fields_json",
            "not JSON"
        )));
    }

    #[test]
    fn is_refused_when_a_number_is_text() {
        assert!(is_refused(&with_value(
            SyncTable::Flashcards,
            "created_at_ms",
            "yesterday"
        )));
    }

    #[test]
    fn leaves_the_projects_readable_when_it_is_refused() {
        let storage = Storage::open_in_memory().unwrap();
        let rows = with_value(SyncTable::Projects, "flashcard_fields_json", "not JSON");
        let _ = import(&storage, &launch(), &rows);
        assert!(storage.list_projects(&launch()).is_ok());
    }

    #[test]
    fn is_refused_when_it_would_move_a_flashcard_out_of_another_project() {
        let storage = seeded_storage();
        let id = make_flashcard(&storage, &other_project(), "Baum");
        let mut rows = project_file();
        let card = rows
            .iter_mut()
            .find(|row| row.table == SyncTable::Flashcards)
            .unwrap();
        card.key = id.0.clone();
        card.updated_at_ms = crate::new_row::now_ms() + 1_000;
        card.data
            .as_mut()
            .unwrap()
            .insert("id".to_string(), Value::from(id.0));
        let result = storage.import_project_rows(
            &launch(),
            &project(),
            &rows,
            &WHOLE,
            crate::new_row::now_ms() + 1_000,
        );
        assert!(matches!(result, Err(StorageError::ProjectFileInvalid(_))));
    }
}

mod backed_up {
    use super::*;

    fn through_seq(storage: &Storage) -> u64 {
        storage
            .project_snapshot(&launch(), &project(), ProjectFilePurpose::Backup)
            .unwrap()
            .through_seq
    }

    fn record_export(storage: &Storage) {
        storage
            .record_project_export(&project(), through_seq(storage), NOON_MS)
            .unwrap();
    }

    #[test]
    fn a_change_made_while_the_file_was_being_saved_leaves_the_project_not_backed_up() {
        let storage = seeded_storage();
        let exported_through = through_seq(&storage);
        make_flashcard(&storage, &project(), "Haus");
        storage
            .record_project_export(&project(), exported_through, NOON_MS)
            .unwrap();
        assert!(!storage.get_project(&project()).unwrap().is_backed_up);
    }

    #[test]
    fn an_earlier_export_recorded_late_keeps_the_later_one() {
        let storage = seeded_storage();
        let earlier = through_seq(&storage);
        make_flashcard(&storage, &project(), "Haus");
        record_export(&storage);
        storage
            .record_project_export(&project(), earlier, NOON_MS)
            .unwrap();
        assert!(storage.get_project(&project()).unwrap().is_backed_up);
    }

    #[test]
    fn an_export_of_an_unknown_project_is_not_recorded() {
        let result =
            seeded_storage().record_project_export(&ProjectId("missing".to_string()), 1, NOON_MS);
        assert!(matches!(result, Err(StorageError::ProjectNotFound(_))));
    }

    #[test]
    fn a_project_exported_and_unchanged_since_is_backed_up() {
        let storage = seeded_storage();
        record_export(&storage);
        assert!(storage.get_project(&project()).unwrap().is_backed_up);
    }

    #[test]
    fn a_project_changed_after_its_export_is_not_backed_up() {
        let storage = seeded_storage();
        record_export(&storage);
        make_flashcard(&storage, &project(), "Haus");
        assert!(!storage.get_project(&project()).unwrap().is_backed_up);
    }

    #[test]
    fn another_project_is_not_backed_up_by_the_export() {
        let storage = seeded_storage();
        record_export(&storage);
        assert!(!storage.get_project(&other_project()).unwrap().is_backed_up);
    }
}
