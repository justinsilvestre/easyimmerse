use easyimmerse_core::project::ProjectId;

use super::apply_pushed::PushedChange;
use super::changes::SyncChange;
use super::project_import::ProjectImport;
use super::tables::SyncTable;
use crate::error::StorageError;
use crate::review_test_support::{
    NOON_MS, account_owner, launch, make_flashcard, other_project, project, project_settings,
    seeded_storage,
};
use crate::{OwnerId, Storage};

fn exported(storage: &Storage, project_id: &ProjectId) -> Vec<SyncChange> {
    storage.project_file_rows(&launch(), project_id).unwrap()
}

fn has_row(rows: &[SyncChange], table: SyncTable, key: &str) -> bool {
    rows.iter().any(|row| row.table == table && row.key == key)
}

fn file_rows(rows: Vec<SyncChange>) -> Vec<PushedChange> {
    rows.into_iter()
        .map(|row| PushedChange {
            table: row.table,
            key: row.key,
            updated_at_ms: row.updated_at_ms,
            is_deleted: row.is_deleted,
            data: row.data,
            base_updated_at_ms: None,
        })
        .collect()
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
    storage.import_project_rows(owner, &project(), rows, NOON_MS)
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
            .import_project_rows(&launch(), &project(), &rows, crate::new_row::now_ms())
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

mod backed_up {
    use super::*;

    #[test]
    fn a_project_exported_and_unchanged_since_is_backed_up() {
        let storage = seeded_storage();
        storage.record_project_export(&project(), NOON_MS).unwrap();
        assert!(storage.get_project(&project()).unwrap().is_backed_up);
    }

    #[test]
    fn a_project_changed_after_its_export_is_not_backed_up() {
        let storage = seeded_storage();
        storage.record_project_export(&project(), NOON_MS).unwrap();
        make_flashcard(&storage, &project(), "Haus");
        assert!(!storage.get_project(&project()).unwrap().is_backed_up);
    }

    #[test]
    fn another_project_is_not_backed_up_by_the_export() {
        let storage = seeded_storage();
        storage.record_project_export(&project(), NOON_MS).unwrap();
        assert!(!storage.get_project(&other_project()).unwrap().is_backed_up);
    }
}
