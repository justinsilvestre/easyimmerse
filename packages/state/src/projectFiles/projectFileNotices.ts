import type {
  ProjectFileImported,
  ProjectFilePurpose,
} from "@easyimmerse/types";
import { actions } from "../app/appAction.ts";
import { dispatch } from "../app/dispatchEffect.ts";
import type { NoticeTone } from "../notices/noticesState.ts";
import { transientNotice } from "../notices/transientNotice.ts";
import type { RequestFailure } from "../server/serverRequest.ts";

type Reasons = Record<string, string>;

const serverReasons: Reasons = {
  NETWORK:
    "easyImmerse couldn't reach the server. Check your connection, then try again.",
  OFFLINE:
    "This needs an easyImmerse server, and the app isn't connected to one.",
};

const notWritable =
  "The file couldn't be saved in the place you chose. Check that there is enough space, or choose another place.";

/** Why an export failed and what to do next, by the failure's code or status. */
const exportReasons: Reasons = { ...serverReasons, save_failed: notWritable };

const notReadable =
  "The file couldn't be opened. Check that it is still where it was, then choose it again.";

/** Why the preview or the import of a file failed and what to do next, by the failure's code or status. */
const importReasons: Reasons = {
  ...serverReasons,
  invalid_project_file:
    "It isn't an easyImmerse project file, or it is damaged. Choose another file.",
  project_file_too_new:
    "It was made by a later version of easyImmerse. Update easyImmerse, then import it again.",
  project_of_another_owner:
    "Its project belongs to another account on this server. Import the file again and add it as a separate copy.",
  payload_too_large: "It is larger than the 512 MB a project file may have.",
  browserFileGone: notReadable,
  browserFileUnreadable: notReadable,
  bad_request: notReadable,
  404: notReadable,
};

/** Tells that the project was exported to a project file, a file to share in words that suggest no backup. */
export function exportedNotice(purpose: ProjectFilePurpose) {
  return notice(
    "success",
    purpose === "backup"
      ? "Exported the project file."
      : "The project file is ready to share.",
  );
}

/** Tells that the export of a project failed, why when the cause is known, and what to do next. */
export function exportFailedNotice(
  projectName: string | null,
  failure: Pick<RequestFailure, "code" | "status">,
) {
  const project = projectName === null ? "The project" : `“${projectName}”`;
  return notice(
    "danger",
    `${project} couldn't be exported. ${reasonOf(exportReasons, failure)}`,
  );
}

/** Tells that the project file the server wrote could not be copied to the place the user chose. */
export function copyFailedNotice(projectName: string | null) {
  return exportFailedNotice(projectName, { status: 400, code: "save_failed" });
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

/** Tells that the import of the named file failed, why when the cause is known, and what to do next. */
export function importFailedNotice(
  fileName: string,
  failure: Pick<RequestFailure, "code" | "status">,
) {
  return notice(
    "danger",
    `“${fileName}” couldn't be imported. ${reasonOf(importReasons, failure)}`,
  );
}

/** The reason for the failure's code, else for its status, else only what to try next. */
function reasonOf(
  reasons: Reasons,
  { code, status }: Pick<RequestFailure, "code" | "status">,
): string {
  const key = [code, String(status)].find(
    (candidate) => candidate !== undefined && Object.hasOwn(reasons, candidate),
  );
  return (key && reasons[key]) ?? "Try again in a moment.";
}

function notice(tone: NoticeTone, message: string) {
  return dispatch(actions.noticeRequested(transientNotice(tone, message)));
}
