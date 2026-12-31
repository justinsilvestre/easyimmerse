import type {
  PickedProjectFile,
  SaveCopyOutcome,
  SavePathPick,
} from "../platform/effects.ts";

/** The action creators of the export of a project to a project file, and of the import of such a file. */
export const projectFilesActions = {
  /** The user asked to export the project to a project file, which asks the platform where to save it. */
  projectExportRequested: (projectId: string) =>
    ({ type: "projectExportRequested", projectId }) as const,
  /** The platform answered where to save the project file. */
  projectExportPathPicked: (pick: SavePathPick) =>
    ({ type: "projectExportPathPicked", pick }) as const,
  /** The user kept a copy of the project file the server wrote at a staging path, or cancelled. */
  projectExportCopyFinished: (outcome: SaveCopyOutcome) =>
    ({ type: "projectExportCopyFinished", outcome }) as const,
  /** The platform could not let the user keep a copy of the staged project file, for the given reason. */
  projectExportCopyFailed: (message: string) =>
    ({ type: "projectExportCopyFailed", message }) as const,
  /** The user asked to import a project file, which asks the platform for the file. */
  projectImportRequested: () => ({ type: "projectImportRequested" }) as const,
  /** The platform answered with the project file the user picked, or with null when they cancelled. */
  projectImportFilePicked: (file: PickedProjectFile | null) =>
    ({ type: "projectImportFilePicked", file }) as const,
};

/** An action of the export or import of a project file. */
export type ProjectFilesAction = ReturnType<
  (typeof projectFilesActions)[keyof typeof projectFilesActions]
>;
