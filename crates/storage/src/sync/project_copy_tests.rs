//! Importing a project file as a separate copy.

use std::collections::HashSet;

use easyimmerse_core::alignment::AlignmentContent;
use easyimmerse_core::media_file::MediaFile;
use easyimmerse_core::project::ProjectId;
use easyimmerse_core::project_file::ProjectImportOptions;
use serde_json::Value;

use super::apply_pushed::PushedChange;
use super::changes::SyncChange;
use super::sync_test_support::{WHOLE_COPY, exported, file_rows, full_project};
use super::tables::SyncTable;
use crate::review_test_support::{NOON_MS, account_owner, copy_answer, launch, project};
use crate::{OwnerId, Storage, StorageError};

fn full_file() -> Vec<PushedChange> {
    file_rows(exported(&full_project(), &project()))
}

fn copy_as(
    storage: &Storage,
    owner: &OwnerId,
    rows: &[PushedChange],
    options: &ProjectImportOptions,
) -> Result<ProjectId, StorageError> {
    storage
        .import_project_rows(owner, &project(), rows, options, NOON_MS)
        .map(|import| import.project_id)
}

/// A store with the full project and a copy of it, and the copy's id.
fn with_copy() -> (Storage, ProjectId) {
    let storage = full_project();
    let rows = file_rows(exported(&storage, &project()));
    let copy = copy_as(&storage, &launch(), &rows, &WHOLE_COPY).unwrap();
    (storage, copy)
}

fn media_file(storage: &Storage, project_id: &ProjectId, name: &str) -> MediaFile {
    let media_files = storage.list_media_files(project_id).unwrap();
    media_files
        .into_iter()
        .find(|media_file| media_file.name == name)
        .unwrap()
}

fn tables(rows: &[SyncChange]) -> Vec<&'static str> {
    rows.iter().map(|row| row.table.as_str()).collect()
}

#[test]
fn names_no_row_of_the_original() {
    let (storage, copy) = with_copy();
    let original_ids: HashSet<String> = exported(&storage, &project())
        .into_iter()
        .map(|row| row.key)
        .collect();
    let copied = format!("{:?}", exported(&storage, &copy));
    let shared: Vec<&String> = original_ids
        .iter()
        .filter(|id| copied.contains(id.as_str()))
        .collect();
    assert_eq!(shared, Vec::<&String>::new());
}

#[test]
fn holds_every_row_but_the_pending_anki_deletions() {
    let (storage, copy) = with_copy();
    let mut expected = tables(&exported(&storage, &project()));
    expected.retain(|table| *table != "anki_pending_deletions");
    assert_eq!(tables(&exported(&storage, &copy)), expected);
}

#[test]
fn leaves_the_original_unchanged() {
    let storage = full_project();
    let before = exported(&storage, &project());
    copy_as(&storage, &launch(), &file_rows(before.clone()), &WHOLE_COPY).unwrap();
    assert_eq!(exported(&storage, &project()), before);
}

#[test]
fn keeps_the_media_file_of_a_flashcard() {
    let (storage, copy) = with_copy();
    assert_eq!(
        storage.list_flashcards(&copy).unwrap()[0].media_file_id,
        Some(media_file(&storage, &copy, "Folge 1.mkv").id)
    );
}

#[test]
fn keeps_the_subtitles_a_media_file_shows() {
    let (storage, copy) = with_copy();
    let video = media_file(&storage, &copy, "Folge 1.mkv").id;
    assert_eq!(
        storage
            .get_subtitle_selection(&video)
            .unwrap()
            .target_track_id,
        Some(storage.list_subtitle_tracks(&video).unwrap()[0].id.clone())
    );
}

#[test]
fn keeps_the_translation_a_document_is_paired_with() {
    let (storage, copy) = with_copy();
    assert_eq!(
        media_file(&storage, &copy, "Buch.epub").translation_media_file_id,
        Some(media_file(&storage, &copy, "Book.epub").id)
    );
}

#[test]
fn keeps_the_counterpart_of_an_alignment() {
    let (storage, copy) = with_copy();
    let book = media_file(&storage, &copy, "Buch.epub").id;
    assert_eq!(
        storage.list_alignments(&book).unwrap()[0].content,
        AlignmentContent::Translation {
            translation_media_file_id: media_file(&storage, &copy, "Book.epub").id,
            links: Vec::new(),
        }
    );
}

#[test]
fn keeps_the_reviews_of_a_flashcard() {
    let (storage, copy) = with_copy();
    let card = storage.list_flashcards(&copy).unwrap()[0].id.clone();
    let progress = storage.list_review_progress(&copy, NOON_MS).unwrap();
    assert_eq!(progress.keys().collect::<Vec<_>>(), [&card]);
}

#[test]
fn keeps_a_flashcard_suspended() {
    let (storage, copy) = with_copy();
    assert!(storage.list_flashcards(&copy).unwrap()[0].is_suspended);
}

#[test]
fn keeps_the_order_of_answers_given_in_the_same_millisecond() {
    let source = full_project();
    let answer = exported(&source, &project())
        .into_iter()
        .find(|row| row.table == SyncTable::ReviewLog)
        .unwrap();
    for index in 0..20 {
        let answer_id = easyimmerse_core::review::ReviewAnswerId(answer.key.clone());
        copy_answer(&source, &answer_id, &format!("answer-{index:02}"));
    }
    let mut rows = file_rows(exported(&source, &project()));
    // Marks each answer with its place in the order of ids.
    let mut answers: Vec<&mut PushedChange> = rows
        .iter_mut()
        .filter(|row| row.table == SyncTable::ReviewLog)
        .collect();
    answers.sort_by(|a, b| a.key.cmp(&b.key));
    for (place, row) in answers.into_iter().enumerate() {
        let data = row.data.as_mut().unwrap();
        data.insert("duration_ms".to_string(), Value::from(place));
    }
    let storage = Storage::open_in_memory().unwrap();
    let copy = copy_as(&storage, &launch(), &rows, &WHOLE_COPY).unwrap();
    let mut copied: Vec<(String, u64)> = exported(&storage, &copy)
        .into_iter()
        .filter(|row| row.table == SyncTable::ReviewLog)
        .map(|row| (row.key, row.data.unwrap()["duration_ms"].as_u64().unwrap()))
        .collect();
    copied.sort();
    assert!(copied.is_sorted_by_key(|(_, place)| *place));
}

#[test]
fn has_flashcards_that_never_reached_anki() {
    let (storage, copy) = with_copy();
    let card = storage.list_flashcards(&copy).unwrap().remove(0);
    assert_eq!(
        (card.exported_at_ms, card.sent_at_ms, card.was_packaged),
        (None, None, false)
    );
}

#[test]
fn counts_its_rows_as_changed_now() {
    let (storage, copy) = with_copy();
    assert!(
        exported(&storage, &copy)
            .iter()
            .all(|row| row.updated_at_ms == NOON_MS)
    );
}

#[test]
fn without_review_history_holds_none() {
    let options = ProjectImportOptions {
        includes_review_history: false,
        ..WHOLE_COPY
    };
    let storage = Storage::open_in_memory().unwrap();
    let copy = copy_as(&storage, &launch(), &full_file(), &options).unwrap();
    assert!(
        !exported(&storage, &copy)
            .iter()
            .any(|row| row.table.is_review_history())
    );
}

#[test]
fn of_another_accounts_project_belongs_to_the_importer() {
    let storage = full_project();
    let rows = file_rows(exported(&storage, &project()));
    let other = account_owner(&storage);
    let copy = copy_as(&storage, &other, &rows, &WHOLE_COPY).unwrap();
    let owned: Vec<ProjectId> = storage
        .list_projects(&other)
        .unwrap()
        .into_iter()
        .map(|project| project.id)
        .collect();
    assert_eq!(owned, [copy]);
}

#[test]
fn imported_twice_makes_two_copies() {
    let storage = Storage::open_in_memory().unwrap();
    let rows = full_file();
    copy_as(&storage, &launch(), &rows, &WHOLE_COPY).unwrap();
    copy_as(&storage, &launch(), &rows, &WHOLE_COPY).unwrap();
    assert_eq!(storage.list_projects(&launch()).unwrap().len(), 2);
}

#[test]
fn names_no_shown_subtitles_that_the_file_lacks() {
    let mut rows = full_file();
    rows.retain(|row| row.table != SyncTable::SubtitleTracks);
    let storage = Storage::open_in_memory().unwrap();
    let copy = copy_as(&storage, &launch(), &rows, &WHOLE_COPY).unwrap();
    let video = media_file(&storage, &copy, "Folge 1.mkv").id;
    let selection = storage.get_subtitle_selection(&video).unwrap();
    assert_eq!(selection.target_track_id, None);
}

mod of_a_crafted_file {
    use super::*;

    /// Whether the copy is refused and leaves nothing behind once `damage` has changed the first row of the table.
    fn is_refused(table: SyncTable, damage: impl FnOnce(&mut PushedChange)) -> bool {
        let mut rows = full_file();
        damage(rows.iter_mut().find(|row| row.table == table).unwrap());
        let storage = Storage::open_in_memory().unwrap();
        let result = copy_as(&storage, &launch(), &rows, &WHOLE_COPY);
        matches!(result, Err(StorageError::ProjectFileInvalid(_)))
            && storage.list_projects(&launch()).unwrap().is_empty()
    }

    fn set(row: &mut PushedChange, column: &str, value: &str) {
        let data = row.data.as_mut().unwrap();
        data.insert(column.to_string(), Value::from(value));
    }

    #[test]
    fn is_refused_when_a_key_is_not_the_id_of_its_row() {
        assert!(is_refused(SyncTable::Flashcards, |row| set(
            row, "id", "another"
        )));
    }

    #[test]
    fn is_refused_when_a_key_is_not_plain() {
        assert!(is_refused(SyncTable::ReviewLog, |row| {
            row.key = "../x".to_string();
            set(row, "id", "../x");
        }));
    }

    #[test]
    fn is_refused_when_an_allowance_has_the_key_of_another_day() {
        assert!(is_refused(SyncTable::ReviewDayAllowances, |row| {
            row.key = format!("{}:1", project().0);
        }));
    }

    #[test]
    fn is_refused_when_a_flashcard_lacks_a_column() {
        assert!(is_refused(SyncTable::Flashcards, |row| {
            row.data.as_mut().unwrap().remove("sent_at_ms");
        }));
    }

    #[test]
    fn is_refused_when_an_alignment_names_a_media_file_outside_it() {
        let content =
            r#"{"kind":"translation","translation_media_file_id":"elsewhere","links":[]}"#;
        assert!(is_refused(SyncTable::Alignments, |row| set(
            row,
            "content_json",
            content
        )));
    }
}
