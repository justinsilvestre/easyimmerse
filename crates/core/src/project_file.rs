//! Project files: one project's data saved as a JSON document, to import into another installation or to restore later.

use serde::{Deserialize, Serialize};
use ts_rs::TS;
use utoipa::ToSchema;

use crate::project::{Project, ProjectId};
use crate::sync::SyncRow;

/// The format name every project file carries.
pub const PROJECT_FILE_FORMAT: &str = "easyimmerse-project";

/// The format version that this build writes and reads.
pub const PROJECT_FILE_FORMAT_VERSION: u32 = 1;

/// The extension of a project file's name, without the leading dot.
pub const PROJECT_FILE_EXTENSION: &str = "easyimmerse-project";

/// One project's data as saved to a project file. Media bytes are never included.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS, ToSchema)]
#[ts(export)]
pub struct ProjectFile {
    /// The file format name, always "easyimmerse-project".
    pub format: String,
    /// The format version, currently 1.
    pub format_version: u32,
    /// The version of the easyImmerse server that wrote the file, to help with reports of files that will not import.
    pub app_version: String,
    pub exported_at_ms: u64,
    pub project_id: ProjectId,
    pub project_name: String,
    /// The project's current rows, parents before children. Deleted rows are left out.
    pub rows: Vec<SyncRow>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS, ToSchema)]
#[ts(export)]
pub struct ProjectFileExportRequest {
    /// The absolute path to write the file to, on the server's machine. Null to receive the file in the response.
    pub save_path: Option<String>,
    /// Whether the save path lies inside the app, from which the user has yet to keep a copy.
    /// The project then counts as backed up only once `recordProjectExported` tells that a copy was kept.
    #[serde(default)]
    pub staged: bool,
}

/// Where the server wrote the project file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS, ToSchema)]
#[ts(export)]
pub struct ProjectFileSaved {
    pub path: String,
    /// The server's change sequence up to which the file holds the project's changes.
    pub through_seq: u64,
}

/// That the user kept a copy of a staged project file.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS, ToSchema)]
#[ts(export)]
pub struct ProjectExportedRequest {
    /// The `through_seq` the server answered when it staged the file, so that a change made since leaves the project not backed up.
    pub through_seq: u64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS, ToSchema)]
#[ts(export)]
pub struct ProjectFileImportLocalRequest {
    /// The absolute path of the project file, on the server's machine.
    pub path: String,
}

/// The project as it stands after an import, with what the import changed.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS, ToSchema)]
#[ts(export)]
pub struct ProjectFileImported {
    pub project: Project,
    /// The rows of the file that were written, as new rows or over older versions.
    pub imported_rows: u64,
    /// The rows of the file that were left out because this installation holds a newer version or deleted a parent since.
    pub superseded_rows: u64,
}
