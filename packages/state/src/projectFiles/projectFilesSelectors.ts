import type { ProjectFilePurpose } from "@easyimmerse/types";
import type { RootState } from "../app/createAppStore.ts";

/** Selects the purpose chosen in the export dialog of the project, or null while that dialog is closed. */
export const selectProjectExportPurpose = (
  root: Pick<RootState, "app">,
  projectId: string,
): ProjectFilePurpose | null => {
  const { exporting } = root.app.projectFiles;
  return exporting?.phase === "choosingPurpose" &&
    exporting.projectId === projectId
    ? exporting.purpose
    : null;
};

/** Tells whether the project is being exported to a project file, once the export dialog is confirmed. */
export const selectIsExportingProject = (
  root: Pick<RootState, "app">,
  projectId: string,
) => {
  const { exporting } = root.app.projectFiles;
  return (
    exporting !== null &&
    exporting.phase !== "choosingPurpose" &&
    exporting.projectId === projectId
  );
};

/** Selects the import whose dialog is open, while the user chooses how to import the file and while the server imports it, or null while the dialog is closed. */
export const selectProjectImport = (root: Pick<RootState, "app">) => {
  const { importing } = root.app.projectFiles;
  return importing?.phase === "choosingOptions" ||
    importing?.phase === "importing"
    ? importing
    : null;
};

/** Tells whether a project file is being imported, from the choice of the file. */
export const selectIsImportingProject = (root: Pick<RootState, "app">) =>
  root.app.projectFiles.importing !== null;
