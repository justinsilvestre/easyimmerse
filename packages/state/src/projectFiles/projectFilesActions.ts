import type {
  ProjectFilePurpose,
  ProjectImportTarget,
} from "@easyimmerse/types";
import type {
  PickedProjectFile,
  SaveCopyOutcome,
  SavePathPick,
} from "../platform/effects.ts";

/** The action creators of the export of a project to a project file, and of the import of such a file. */
export const projectFilesActions = {
  /** The user asked to export the project to a project file, which opens the dialog that asks what the file is for. */
  projectExportRequested: (projectId: string) =>
    ({ type: "projectExportRequested", projectId }) as const,
  /** The user chose what the exported file is for. */
  projectExportPurposeChosen: (purpose: ProjectFilePurpose) =>
    ({ type: "projectExportPurposeChosen", purpose }) as const,
  /** The user pressed Export in the dialog, which asks the platform where to save the file. */
  projectExportConfirmed: () => ({ type: "projectExportConfirmed" }) as const,
  /** The user closed the export dialog without exporting. */
  projectExportClosed: () => ({ type: "projectExportClosed" }) as const,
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
  /** The user chose whether the file goes to its original project or to a separate copy, which resets the choice about review history. */
  projectImportTargetChosen: (target: ProjectImportTarget) =>
    ({ type: "projectImportTargetChosen", target }) as const,
  /** The user chose whether to import the review history the file holds. */
  projectImportReviewHistoryChosen: (includesReviewHistory: boolean) =>
    ({
      type: "projectImportReviewHistoryChosen",
      includesReviewHistory,
    }) as const,
  /** The user pressed Import in the dialog. */
  projectImportConfirmed: () => ({ type: "projectImportConfirmed" }) as const,
  /** The user closed the import dialog without importing. */
  projectImportClosed: () => ({ type: "projectImportClosed" }) as const,
};

/** An action of the export or import of a project file. */
export type ProjectFilesAction = ReturnType<
  (typeof projectFilesActions)[keyof typeof projectFilesActions]
>;
