import type { AppAction } from "../app/appAction.ts";
import { actions } from "../app/appAction.ts";
import { dispatch } from "../app/dispatchEffect.ts";
import { updated } from "../app/updated.ts";
import type { PickedProjectFile } from "../platform/effects.ts";
import { isAborted } from "../server/isAborted.ts";
import { isSettled } from "../server/isSettled.ts";
import type { RequestOutcome } from "../server/serverRequest.ts";
import {
  defaultImportOptions,
  isImportedOnlyAsCopy,
  type ProjectFileImport,
} from "./projectFileImport.ts";
import { importedNotice, importFailedNotice } from "./projectFileNotices.ts";
import {
  importProjectFile,
  previewProjectFile,
  projectFileExtension,
  projectFileRequestIds,
} from "./projectFileRequests.ts";

type InPhase<Phase extends ProjectFileImport["phase"]> = Extract<
  ProjectFileImport,
  { phase: Phase }
>;

/**
 * Runs the import of a project file, given the import under way, or null while there is none:
 * asks the platform for the file and the server for what it holds, lets the user choose how to import it, sends it to the server,
 * and opens the imported project once the server has it. One import runs at a time.
 * Leaving the screen gives up an import the user has yet to confirm. A confirmed one goes on until its outcome is told.
 */
export function updateProjectFileImport(
  running: ProjectFileImport | null,
  action: AppAction,
) {
  switch (running?.phase) {
    case undefined:
      return action.type === "projectImportRequested"
        ? updated(
            { phase: "choosingFile" },
            { type: "pickProjectFile", accept: [projectFileExtension] },
          )
        : updated(null);
    case "choosingFile":
      return updateChoosingFile(running, action);
    case "readingPreview":
      return updateReadingPreview(running, action);
    case "choosingOptions":
      return updateChoosingOptions(running, action);
    case "importing":
      return isSettled(
        action,
        projectFileRequestIds.import,
        "importProjectFile",
      )
        ? importSettled(action.outcome, running.file.name)
        : updated(running);
  }
}

function updateChoosingFile(
  running: InPhase<"choosingFile">,
  action: AppAction,
) {
  switch (action.type) {
    case "projectImportFilePicked":
      return action.file === null
        ? updated(null)
        : updated(
            { phase: "readingPreview", file: action.file },
            previewProjectFile(action.file),
          );
    case "locationChanged":
      return updated(null);
    default:
      return updated(running);
  }
}

function updateReadingPreview(
  running: InPhase<"readingPreview">,
  action: AppAction,
) {
  if (action.type === "locationChanged")
    return updated(null, {
      type: "abortRequest",
      id: projectFileRequestIds.preview,
    });
  // The answer for a file given up earlier says nothing about the file picked since.
  return isSettled(
    action,
    projectFileRequestIds.preview,
    "previewProjectFile",
  ) && action.request.file === running.file
    ? previewSettled(action.outcome, running.file)
    : updated(running);
}

function previewSettled(
  outcome: RequestOutcome<"previewProjectFile">,
  file: PickedProjectFile,
) {
  if (isAborted(outcome)) return updated(null);
  if (!outcome.ok)
    return updated(null, importFailedNotice(file.name, outcome.error));
  const preview = outcome.data;
  return updated({
    phase: "choosingOptions",
    file,
    preview,
    options: defaultImportOptions(
      preview,
      isImportedOnlyAsCopy(preview) ? "copy" : "original",
    ),
  });
}

function updateChoosingOptions(
  running: InPhase<"choosingOptions">,
  action: AppAction,
) {
  const { file, preview, options } = running;
  switch (action.type) {
    case "projectImportTargetChosen":
      return action.target === options.target || isImportedOnlyAsCopy(preview)
        ? updated(running)
        : updated({
            ...running,
            options: defaultImportOptions(preview, action.target),
          });
    case "projectImportReviewHistoryChosen":
      return preview.has_review_history
        ? updated({
            ...running,
            options: {
              ...options,
              includes_review_history: action.includesReviewHistory,
            },
          })
        : updated(running);
    case "projectImportConfirmed":
      return updated(
        { ...running, phase: "importing" },
        importProjectFile(file, options),
      );
    case "projectImportClosed":
    case "locationChanged":
      return updated(null);
    default:
      return updated(running);
  }
}

function importSettled(
  outcome: RequestOutcome<"importProjectFile">,
  fileName: string,
) {
  if (isAborted(outcome)) return updated(null);
  if (!outcome.ok)
    return updated(null, importFailedNotice(fileName, outcome.error));
  const { project } = outcome.data;
  return updated(
    null,
    importedNotice(outcome.data),
    dispatch(actions.navigated({ type: "openProject", projectId: project.id })),
  );
}
