import { cachedProjectName } from "../anki/ankiCache.ts";
import type { AppAction } from "../app/appAction.ts";
import type { Effect } from "../app/effect.ts";
import { updated } from "../app/updated.ts";
import type { SavePathPick } from "../platform/effects.ts";
import type { ServerCacheSlice } from "../server/cacheEntry.ts";
import { isAborted } from "../server/isAborted.ts";
import { isSettled } from "../server/isSettled.ts";
import type { RequestSettled } from "../server/serverRequest.ts";
import type { ProjectFileExport } from "./projectFileExport.ts";
import { exportedNotice, exportFailedNotice } from "./projectFileNotices.ts";
import {
  exportProjectFile,
  projectFileName,
  projectFileRequestIds,
} from "./projectFileRequests.ts";

/**
 * Runs the export of a project to a project file, given the id of the project being exported, or null while none is.
 * The export asks the platform where to save the file; the server then writes it there,
 * or, on a platform without a save dialog, hands it back for the platform to download.
 * A file written at a staging path inside the app is kept once the user chooses where to keep a copy of it.
 * One export runs at a time, and it outlasts the screen it was asked for on, so that its outcome is always told.
 */
export function updateProjectFileExport(
  exportingId: string | null,
  action: AppAction,
  backend: ServerCacheSlice,
) {
  if (action.type === "projectExportRequested")
    return exportingId === null
      ? updated(action.projectId, {
          type: "pickProjectFileSavePath",
          suggestedFileName: fileNameOf(backend, action.projectId),
        })
      : updated(exportingId);
  if (exportingId === null) return updated(exportingId);
  switch (action.type) {
    case "projectExportPathPicked":
      return pathPicked(exportingId, action.pick);
    case "requestSettled":
      return exportSettled(exportingId, action, backend);
    case "projectExportCopyFinished":
      return action.outcome.kind === "saved"
        ? updated(null, exportedNotice())
        : updated(null);
    case "projectExportCopyFailed":
      return updated(null, exportFailedNotice(action));
    default:
      return updated(exportingId);
  }
}

/** Sends the export to the chosen path, or for download where the platform has no save dialog; a cancelled dialog ends the export. */
function pathPicked(projectId: string, pick: SavePathPick) {
  if (pick.kind === "cancelled") return updated(null);
  const savePath = pick.kind === "unsupported" ? null : pick.path;
  return updated(
    projectId,
    exportProjectFile(projectId, savePath, pick.kind === "staging"),
  );
}

function exportSettled(
  projectId: string,
  action: RequestSettled,
  backend: ServerCacheSlice,
) {
  if (!isSettled(action, projectFileRequestIds.export, "exportProjectFile"))
    return updated(projectId);
  const { outcome, request } = action;
  if (isAborted(outcome)) return updated(null);
  if (!outcome.ok) return updated(null, exportFailedNotice(outcome.error));
  if (request.staged && request.savePath !== null)
    return updated(projectId, {
      type: "saveProjectFileCopy",
      path: request.savePath,
      fileName: fileNameOf(backend, projectId),
    } satisfies Effect);
  return updated(null, exportedNotice(), ...download(outcome.data));
}

function download(exported: ProjectFileExport) {
  if (exported.kind === "saved") return [];
  const { fileName, bytes } = exported;
  return [{ type: "downloadFile", fileName, bytes }] satisfies Effect[];
}

function fileNameOf(backend: ServerCacheSlice, projectId: string) {
  return projectFileName(cachedProjectName(backend, projectId));
}
