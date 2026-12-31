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
import {
  copyFailedNotice,
  exportedNotice,
  exportFailedNotice,
} from "./projectFileNotices.ts";
import {
  exportProjectFile,
  projectFileName,
  projectFileRequestIds,
  recordProjectExported,
} from "./projectFileRequests.ts";
import type { RunningProjectFileExport } from "./runningProjectFileExport.ts";

/**
 * Runs the export of a project to a project file, given the export under way, or null while there is none.
 * The export asks the platform where to save the file; the server then writes it there,
 * or, on a platform without a save dialog, hands it back for the platform to download.
 * A file written at a staging path inside the app is delivered, and recorded, only once the user keeps a copy of it.
 * One export runs at a time, and it outlasts the screen it was asked for on, so that its outcome is always told.
 */
export function updateProjectFileExport(
  running: RunningProjectFileExport | null,
  action: AppAction,
  backend: ServerCacheSlice,
) {
  if (action.type === "projectExportRequested")
    return running === null
      ? updated(
          { projectId: action.projectId, stagedThroughSeq: null },
          {
            type: "pickProjectFileSavePath",
            suggestedFileName: fileNameOf(backend, action.projectId),
          },
        )
      : updated(running);
  if (running === null) return updated(running);
  switch (action.type) {
    case "projectExportPathPicked":
      return pathPicked(running, action.pick);
    case "requestSettled":
      return exportSettled(running, action, backend);
    case "projectExportCopyFinished":
      return action.outcome.kind === "saved"
        ? copyKept(running)
        : updated(null);
    case "projectExportCopyFailed":
      return updated(
        null,
        copyFailedNotice(cachedProjectName(backend, running.projectId)),
      );
    default:
      return updated(running);
  }
}

/** Sends the export to the chosen path, or for download where the platform has no save dialog; a cancelled dialog ends the export. */
function pathPicked(running: RunningProjectFileExport, pick: SavePathPick) {
  if (pick.kind === "cancelled") return updated(null);
  const savePath = pick.kind === "unsupported" ? null : pick.path;
  return updated(
    running,
    exportProjectFile(running.projectId, savePath, pick.kind === "staging"),
  );
}

function exportSettled(
  running: RunningProjectFileExport,
  action: RequestSettled,
  backend: ServerCacheSlice,
) {
  if (!isSettled(action, projectFileRequestIds.export, "exportProjectFile"))
    return updated(running);
  const { projectId } = running;
  const { outcome, request } = action;
  if (isAborted(outcome)) return updated(null);
  if (!outcome.ok)
    return updated(
      null,
      exportFailedNotice(cachedProjectName(backend, projectId), outcome.error),
    );
  if (request.staged && outcome.data.kind === "saved")
    return updated(
      { projectId, stagedThroughSeq: outcome.data.through_seq },
      {
        type: "saveProjectFileCopy",
        path: outcome.data.path,
        fileName: fileNameOf(backend, projectId),
      } satisfies Effect,
    );
  return updated(null, exportedNotice(), ...download(outcome.data));
}

/** Ends an export whose staged file the user kept a copy of, which makes the project count as backed up. */
function copyKept({ projectId, stagedThroughSeq }: RunningProjectFileExport) {
  return stagedThroughSeq === null
    ? updated(null)
    : updated(
        null,
        recordProjectExported(projectId, stagedThroughSeq),
        exportedNotice(),
      );
}

function download(exported: ProjectFileExport) {
  if (exported.kind === "saved") return [];
  const { fileName, bytes } = exported;
  return [{ type: "downloadFile", fileName, bytes }] satisfies Effect[];
}

function fileNameOf(backend: ServerCacheSlice, projectId: string) {
  return projectFileName(cachedProjectName(backend, projectId));
}
