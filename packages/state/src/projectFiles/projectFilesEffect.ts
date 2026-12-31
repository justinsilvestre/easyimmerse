/** The platform's dialogs that the export and import of project files ask for. */
export type ProjectFilesEffect =
  /** Asks for a project file to import; answered by projectImportFilePicked. */
  | { type: "pickProjectFile"; accept: readonly string[] }
  /** Asks where to save a project file; answered by projectExportPathPicked. */
  | { type: "pickProjectFileSavePath"; suggestedFileName: string }
  /** Lets the user keep a copy of a project file written at a staging path; answered by projectExportCopyFinished or projectExportCopyFailed. */
  | { type: "saveProjectFileCopy"; path: string; fileName: string };
