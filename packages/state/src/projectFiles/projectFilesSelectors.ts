import type { RootState } from "../app/createAppStore.ts";

/** Tells whether the project is being exported to a project file. */
export const selectIsExportingProject = (
  root: Pick<RootState, "app">,
  projectId: string,
) => root.app.projectFiles.exporting?.projectId === projectId;

/** Tells whether a project file is being imported. */
export const selectIsImportingProject = (root: Pick<RootState, "app">) =>
  root.app.projectFiles.isImporting;
