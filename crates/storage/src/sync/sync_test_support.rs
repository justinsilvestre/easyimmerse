//! Fixtures shared by the tests of syncing and of project files.

use easyimmerse_core::account::AccountRole;
use easyimmerse_core::alignment::{AddAlignmentRequest, AlignmentContent};
use easyimmerse_core::flashcard::FlashcardId;
use easyimmerse_core::library::LibraryItemId;
use easyimmerse_core::media_file::{MediaFileId, MediaFileSource};
use easyimmerse_core::project::{ProjectId, ProjectSettings};
use easyimmerse_core::project_file::{
    ProjectFilePurpose, ProjectImportOptions, ProjectImportTarget,
};
use easyimmerse_core::review::{
    ReviewAllowanceRequest, ReviewHoldKind, ReviewHoldRequest, ReviewRating,
};
use easyimmerse_core::subtitle_track::SubtitleSelection;
use easyimmerse_core::text_source::TextSource;
use easyimmerse_core::timed_text::TimedTextFormat;

use super::apply_pushed::PushedChange;
use super::changes::SyncChange;
use super::remotes::{NewRemote, RemoteKind, StoredRemote};
use crate::Storage;
use crate::owners::OwnerId;
use crate::review_test_support::{
    NOON_MS, draft, launch, make_flashcard, project, project_settings, rate, seeded_storage,
};
use crate::{DeliveredPackage, NewSubtitleTrack};

/// An account link of the launch owner.
pub fn launch_remote() -> NewRemote {
    NewRemote {
        owner_id: OwnerId::launch(),
        kind: RemoteKind::Account,
        server_url: "https://cloud.example.com".to_string(),
        session_token: "token".to_string(),
        account_id: "account".to_string(),
        account_email: "reader@example.com".to_string(),
        account_role: AccountRole::Privileged,
        linked_at_ms: 1_000,
    }
}

/// The placeholder projects, with the launch owner linked to a remote.
pub fn storage_with_remote() -> (Storage, StoredRemote) {
    let storage = seeded_storage();
    let remote = storage.create_sync_remote(&launch_remote()).unwrap();
    (storage, remote)
}

/// The launch owner's project as a backup file holds it.
pub fn exported(storage: &Storage, project_id: &ProjectId) -> Vec<SyncChange> {
    exported_for(storage, project_id, ProjectFilePurpose::Backup)
}

/// The launch owner's project as a file of the purpose holds it.
pub fn exported_for(
    storage: &Storage,
    project_id: &ProjectId,
    purpose: ProjectFilePurpose,
) -> Vec<SyncChange> {
    storage
        .project_snapshot(&launch(), project_id, purpose)
        .unwrap()
        .rows
}

pub fn file_rows(rows: Vec<SyncChange>) -> Vec<PushedChange> {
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

/// Imports into the original project, with the review history.
pub const WHOLE: ProjectImportOptions = ProjectImportOptions {
    target: ProjectImportTarget::Original,
    includes_review_history: true,
};

/// Imports as a separate copy, with the review history.
pub const WHOLE_COPY: ProjectImportOptions = ProjectImportOptions {
    target: ProjectImportTarget::Copy,
    includes_review_history: true,
};

pub fn suspension() -> ReviewHoldRequest {
    ReviewHoldRequest {
        kind: ReviewHoldKind::Suspended,
        utc_offset_min: 0,
    }
}

/// The folder of every local file that `full_project` names.
pub const FOLDER: &str = "/Users/anna/Videos";

/// A store whose project has rows in every table a project file holds, linked in every way they can be:
/// a video with its subtitles, a book paired and aligned with its translation, a library item,
/// a flashcard from the video that was reviewed, suspended and put into Anki, and a deleted one that is still in Anki.
pub fn full_project() -> Storage {
    let storage = seeded_storage();
    let settings = ProjectSettings {
        lists_anki_deletions: true,
        ..project_settings("Deutsch")
    };
    storage.update_project(&project(), &settings).unwrap();
    let video = add_file(&storage, "Folge 1.mkv");
    add_shown_subtitles(&storage, &video);
    let book = add_file(&storage, "Buch.epub");
    let translation = add_file(&storage, "Book.epub");
    storage
        .set_translation_document(&book, Some(&translation))
        .unwrap();
    let content = AlignmentContent::Translation {
        translation_media_file_id: translation,
        links: Vec::new(),
    };
    let alignment = AddAlignmentRequest {
        provider: None,
        content,
    };
    storage.add_alignment(&book, &alignment).unwrap();
    let library_item = MediaFileSource::Library {
        item_id: LibraryItemId("item-1".to_string()),
    };
    storage
        .add_media_file(&project(), "Der Hund", &library_item)
        .unwrap();

    let card = FlashcardId(crate::new_row::generate_id());
    let mut card_draft = draft("Haus");
    card_draft.media_file_id = Some(video);
    storage
        .create_flashcard(&project(), &card, &card_draft)
        .unwrap();
    let deleted_card = make_flashcard(&storage, &project(), "Baum");
    put_into_anki(&storage, &[card.clone(), deleted_card.clone()]);
    storage.delete_flashcard(&deleted_card).unwrap();

    rate(&storage, &card, ReviewRating::Good, NOON_MS);
    storage
        .hold_review_card(&project(), &card, &suspension(), NOON_MS)
        .unwrap();
    let allowance = ReviewAllowanceRequest {
        utc_offset_min: 0,
        extra_new_cards: 5,
        extra_reviews: 0,
    };
    storage
        .raise_review_allowance(&project(), &allowance, NOON_MS)
        .unwrap();
    storage
}

fn add_file(storage: &Storage, name: &str) -> MediaFileId {
    let source = MediaFileSource::Path {
        path: format!("{FOLDER}/{name}"),
    };
    storage
        .add_media_file(&project(), name, &source)
        .unwrap()
        .id
}

fn add_shown_subtitles(storage: &Storage, video: &MediaFileId) {
    let track = NewSubtitleTrack {
        name: "Folge 1.srt".to_string(),
        format: TimedTextFormat::Srt,
        source: TextSource::Path {
            path: format!("{FOLDER}/Folge 1.srt"),
        },
        sample: None,
    };
    let track = storage.add_subtitle_track(video, &track).unwrap();
    let selection = SubtitleSelection {
        target_track_id: Some(track.id),
        translation_track_id: None,
    };
    storage.set_subtitle_selection(video, &selection).unwrap();
}

fn put_into_anki(storage: &Storage, ids: &[FlashcardId]) {
    let package = DeliveredPackage {
        project_id: project(),
        flashcard_ids: ids.to_vec(),
        exported_at_ms: Some(NOON_MS),
    };
    storage.record_anki_export(&package).unwrap();
    storage.record_anki_send(&project(), ids, NOON_MS).unwrap();
}
