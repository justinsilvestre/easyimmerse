import type {
  ProjectFilePurpose,
  ProjectImportOptions,
} from "@easyimmerse/types";
import type { Effect } from "../app/effect.ts";
import type { PickedProjectFile } from "../platform/effects.ts";

/** The extension of a project file, with its dot, as file pickers take it. */
export const projectFileExtension = ".easyimmerse-project";

/** The ids of the export of a project file, of the record that a copy of it was kept, of the preview of a file to import, and of its import, of which one each runs at a time. */
export const projectFileRequestIds = {
  export: "projectFile/export",
  exported: "projectFile/exported",
  preview: "projectFile/preview",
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
  purpose: ProjectFilePurpose,
  { savePath, staged }: { savePath: string | null; staged: boolean },
) {
  return {
    type: "sendRequest",
    id: projectFileRequestIds.export,
    request: {
      kind: "exportProjectFile",
      projectId,
      purpose,
      savePath,
      staged,
    },
  } satisfies Effect;
}

/** Records that the user kept a copy of a staged project file, which holds the project's changes up to `throughSeq`. */
export function recordProjectExported(projectId: string, throughSeq: number) {
  return {
    type: "sendRequest",
    id: projectFileRequestIds.exported,
    request: { kind: "recordProjectExported", projectId, throughSeq },
  } satisfies Effect;
}

/** Asks what the picked project file holds. */
export function previewProjectFile(file: PickedProjectFile) {
  return {
    type: "sendRequest",
    id: projectFileRequestIds.preview,
    request: { kind: "previewProjectFile", file },
  } satisfies Effect;
}

/** Imports the picked project file as the options say. */
export function importProjectFile(
  file: PickedProjectFile,
  options: ProjectImportOptions,
) {
  return {
    type: "sendRequest",
    id: projectFileRequestIds.import,
    request: { kind: "importProjectFile", file, options },
  } satisfies Effect;
}
