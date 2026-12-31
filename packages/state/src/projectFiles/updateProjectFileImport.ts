import type { AppAction } from "../app/appAction.ts";
import { actions } from "../app/appAction.ts";
import { dispatch } from "../app/dispatchEffect.ts";
import { updated } from "../app/updated.ts";
import { isAborted } from "../server/isAborted.ts";
import { isSettled } from "../server/isSettled.ts";
import type { RequestOutcome } from "../server/serverRequest.ts";
import { importedNotice, importFailedNotice } from "./projectFileNotices.ts";
import {
  importProjectFile,
  projectFileExtension,
  projectFileRequestIds,
} from "./projectFileRequests.ts";

/**
 * Runs the import of a project file, given whether one is under way: asks the platform for the file, sends it to the server,
 * and opens the imported project once the server has it. One import runs at a time.
 */
export function updateProjectFileImport(
  isImporting: boolean,
  action: AppAction,
) {
  switch (action.type) {
    case "projectImportRequested":
      return isImporting
        ? updated(isImporting)
        : updated(true, {
            type: "pickProjectFile",
            accept: [projectFileExtension],
          });
    case "projectImportFilePicked":
      if (!isImporting || action.file === null) return updated(false);
      return updated(true, importProjectFile(action.file));
    case "requestSettled":
      return isSettled(
        action,
        projectFileRequestIds.import,
        "importProjectFile",
      )
        ? importSettled(action.outcome, action.request.file.name)
        : updated(isImporting);
    default:
      return updated(isImporting);
  }
}

function importSettled(
  outcome: RequestOutcome<"importProjectFile">,
  fileName: string,
) {
  if (isAborted(outcome)) return updated(false);
  if (!outcome.ok)
    return updated(false, importFailedNotice(fileName, outcome.error));
  const { project } = outcome.data;
  return updated(
    false,
    importedNotice(outcome.data),
    dispatch(actions.navigated({ type: "openProject", projectId: project.id })),
  );
}
