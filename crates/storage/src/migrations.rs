use std::sync::LazyLock;

use rusqlite_migration::{M, Migrations};

/// Every schema migration, in the order they are applied.
pub static MIGRATIONS: LazyLock<Migrations<'static>> = LazyLock::new(|| {
    Migrations::new(vec![
        M::up(include_str!("sql/0001_projects.sql")),
        M::up(include_str!("sql/0002_preferences.sql")),
        M::up(include_str!("sql/0003_dictionaries.sql")),
        M::up(include_str!("sql/0004_media_files.sql")),
        M::up(include_str!("sql/0005_flashcards.sql")),
        M::up(include_str!("sql/0006_subtitle_tracks.sql")),
        M::up(include_str!("sql/0007_alignments.sql")),
        M::up(include_str!("sql/0008_review.sql")),
        M::up(include_str!("sql/0009_accounts.sql")),
        M::up(include_str!("sql/0010_sync.sql")),
        M::up(include_str!("sql/0011_media_copies.sql")),
        M::up(include_str!("sql/0012_library.sql")),
        M::up(include_str!("sql/0013_project_exports.sql")),
        M::up(include_str!("sql/0014_sync_rejected_rows.sql")),
    ])
});

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_are_valid() {
        assert!(MIGRATIONS.validate().is_ok());
    }
}
