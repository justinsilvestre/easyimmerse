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

type KeepingCopy = Extract<RunningProjectFileExport, { phase: "keepingCopy" }>;

/**
 * Runs the export of a project to a project file, given the export under way, or null while there is none.
 * A dialog first asks what the file is for; closing it, or leaving the screen, gives the export up.
 * The export then asks the platform where to save the file; the server then writes it there,
 * or, on a platform without a save dialog, hands it back for the platform to download.
 * A file written at a staging path inside the app is delivered, and recorded, only once the user keeps a copy of it.
 * Only a backup is recorded, since a file made to share leaves out part of the project.
 * One export runs at a time, and once confirmed it outlasts the screen it was asked for on, so that its outcome is always told.
 */
export function updateProjectFileExport(
  running: RunningProjectFileExport | null,
  action: AppAction,
  backend: ServerCacheSlice,
) {
  switch (running?.phase) {
    case undefined:
      return action.type === "projectExportRequested"
        ? updated({
            phase: "choosingPurpose",
            projectId: action.projectId,
            purpose: "backup",
          })
        : updated(null);
    case "choosingPurpose":
      return updateChoosingPurpose(running, action, backend);
    case "choosingPath":
      return action.type === "projectExportPathPicked"
        ? pathPicked(running, action.pick)
        : updated(running);
    case "writing":
      return action.type === "requestSettled"
        ? exportSettled(running, action, backend)
        : updated(running);
    case "keepingCopy":
      return updateKeepingCopy(running, action, backend);
  }
}

function updateChoosingPurpose(
  running: RunningProjectFileExport,
  action: AppAction,
  backend: ServerCacheSlice,
) {
  const { projectId, purpose } = running;
  switch (action.type) {
    case "projectExportPurposeChosen":
      return updated({
        phase: "choosingPurpose",
        projectId,
        purpose: action.purpose,
      });
    case "projectExportConfirmed":
      return updated(
        { phase: "choosingPath", projectId, purpose },
        {
          type: "pickProjectFileSavePath",
          suggestedFileName: fileNameOf(backend, projectId),
        },
      );
    case "projectExportClosed":
    case "locationChanged":
      return updated(null);
    default:
      return updated(running);
  }
}

function updateKeepingCopy(
  running: KeepingCopy,
  action: AppAction,
  backend: ServerCacheSlice,
) {
  switch (action.type) {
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
  const { projectId, purpose } = running;
  return updated(
    { phase: "writing", projectId, purpose },
    exportProjectFile(projectId, purpose, {
      savePath: pick.kind === "unsupported" ? null : pick.path,
      staged: pick.kind === "staging",
    }),
  );
}

function exportSettled(
  running: RunningProjectFileExport,
  action: RequestSettled,
  backend: ServerCacheSlice,
) {
  if (!isSettled(action, projectFileRequestIds.export, "exportProjectFile"))
    return updated(running);
  const { projectId, purpose } = running;
  const { outcome, request } = action;
  if (isAborted(outcome)) return updated(null);
  if (!outcome.ok)
    return updated(
      null,
      exportFailedNotice(cachedProjectName(backend, projectId), outcome.error),
    );
  if (request.staged && outcome.data.kind === "saved")
    return updated(
      {
        phase: "keepingCopy",
        projectId,
        purpose,
        throughSeq: outcome.data.through_seq,
      },
      {
        type: "saveProjectFileCopy",
        path: outcome.data.path,
        fileName: fileNameOf(backend, projectId),
      },
    );
  return updated(null, exportedNotice(purpose), ...download(outcome.data));
}

/** Ends an export whose staged file the user kept a copy of. A backup then makes the project count as backed up. */
function copyKept({ projectId, purpose, throughSeq }: KeepingCopy) {
  return purpose === "backup"
    ? updated(
        null,
        recordProjectExported(projectId, throughSeq),
        exportedNotice(purpose),
      )
    : updated(null, exportedNotice(purpose));
}

function download(exported: ProjectFileExport) {
  if (exported.kind === "saved") return [];
  const { fileName, bytes } = exported;
  return [{ type: "downloadFile", fileName, bytes }] satisfies Effect[];
}

function fileNameOf(backend: ServerCacheSlice, projectId: string) {
  return projectFileName(cachedProjectName(backend, projectId));
}
