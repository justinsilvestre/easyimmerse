import { combineUpdates } from "../app/combineUpdates.ts";
import type { Feature } from "../app/feature.ts";
import type { ServerCacheSlice } from "../server/cacheEntry.ts";
import type { ProjectFileImport } from "./projectFileImport.ts";
import type { RunningProjectFileExport } from "./runningProjectFileExport.ts";
import { updateProjectFileExport } from "./updateProjectFileExport.ts";
import { updateProjectFileImport } from "./updateProjectFileImport.ts";

/** The export of a project to a project file and the import of such a file, each of which lasts across screens while it runs. */
export type ProjectFilesState = {
  /** The export under way, from the choice of what the file is for until the file is delivered; null while none is. */
  exporting: RunningProjectFileExport | null;
  /** The import under way, from the choice of the file until the server has imported it; null while none is. */
  importing: ProjectFileImport | null;
};

const updateProjectFiles = combineUpdates<
  ProjectFilesState,
  [ServerCacheSlice]
>({
  exporting: updateProjectFileExport,
  importing: updateProjectFileImport,
});

/** The export and import of project files, as a feature. The export reads the project's name from the server cache to name the file. */
export const projectFilesFeature: Feature<ProjectFilesState, "backend"> = {
  initialState: { exporting: null, importing: null },
  update: (state, action, { backend }) =>
    updateProjectFiles(state, action, backend),
};
