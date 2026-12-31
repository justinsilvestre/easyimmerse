import type { Effect } from "../app/effect.ts";
import type { PickedProjectFile } from "../platform/effects.ts";

/** The extension of a project file, with its dot, as file pickers take it. */
export const projectFileExtension = ".easyimmerse-project";

/** The ids of the export and the import of a project file, of which one each runs at a time. */
export const projectFileRequestIds = {
  export: "projectFile/export",
  import: "projectFile/import",
};

/** Names a project file after its project, without the characters file systems forbid. */
export function projectFileName(projectName: string | null): string {
  const name = projectName?.replace(/[/\\:*?"<>|]/g, "_").trim();
  return `${name || "project"}${projectFileExtension}`;
}

/**
 * Exports a project to a project file, saved at `savePath`, or handed back for download when it is null.
 * A `staged` file is written at a path inside the app, from which the user then keeps a copy.
 */
export function exportProjectFile(
  projectId: string,
  savePath: string | null,
  staged: boolean,
) {
  return {
    type: "sendRequest",
    id: projectFileRequestIds.export,
    request: { kind: "exportProjectFile", projectId, savePath, staged },
  } satisfies Effect;
}

/** Imports the picked project file. */
export function importProjectFile(file: PickedProjectFile) {
  return {
    type: "sendRequest",
    id: projectFileRequestIds.import,
    request: { kind: "importProjectFile", file },
  } satisfies Effect;
}
