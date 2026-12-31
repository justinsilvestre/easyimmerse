import type { ProjectFileImported } from "@easyimmerse/types";
import { actions } from "../app/appAction.ts";
import { dispatch } from "../app/dispatchEffect.ts";
import type { NoticeTone } from "../notices/noticesState.ts";
import { transientNotice } from "../notices/transientNotice.ts";
import type { RequestFailure } from "../server/serverRequest.ts";

/** The code of the server's refusal of a file that is not a project file it can read. */
const invalidProjectFileCode = "invalid_project_file";

/** Tells that the project was exported to a project file. */
export function exportedNotice() {
  return notice("success", "Exported the project file.");
}

/** Tells why the export of a project file failed. */
export function exportFailedNotice(failure: Pick<RequestFailure, "message">) {
  return notice(
    "danger",
    `The project file could not be exported: ${failure.message}`,
  );
}

/** Tells which project was imported, and how many of the file's rows were left out because newer changes were already here. */
export function importedNotice({
  project,
  superseded_rows,
}: Pick<ProjectFileImported, "project" | "superseded_rows">) {
  const imported = `Imported “${project.settings.name}”.`;
  if (superseded_rows === 0) return notice("success", imported);
  const items = superseded_rows === 1 ? "1 item" : `${superseded_rows} items`;
  const verb = superseded_rows === 1 ? "was" : "were";
  return notice(
    "success",
    `${imported} ${items} from the file ${verb} left out because newer changes were already here.`,
  );
}

/** Tells why the import of a project file failed, saying so plainly when the file is not one the server reads. */
export function importFailedNotice(failure: RequestFailure) {
  const lead =
    failure.code === invalidProjectFileCode
      ? "This file could not be read as an easyImmerse project file"
      : "The project file could not be imported";
  return notice("danger", `${lead}: ${failure.message}`);
}

function notice(tone: NoticeTone, message: string) {
  return dispatch(actions.noticeRequested(transientNotice(tone, message)));
}
