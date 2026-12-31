import { describe, expect, it } from "vitest";
import type { AppAction } from "../app/appAction.ts";
import { actions } from "../app/appAction.ts";
import { stateAfter } from "../app/stateAfter.ts";
import type { PickedProjectFile } from "../platform/effects.ts";
import { exampleProject } from "../server/exampleProject.ts";
import type { RequestOutcome } from "../server/serverRequest.ts";
import { updateProjectFileImport } from "./updateProjectFileImport.ts";

const file: PickedProjectFile = {
  name: "Korean.easyimmerse-project",
  source: { kind: "path", path: "/files/Korean.easyimmerse-project" },
};

const imported = (outcome: RequestOutcome<"importProjectFile">) =>
  actions.requestSettled(
    "projectFile/import",
    { kind: "importProjectFile", file },
    outcome,
  );

const importedP7 = (supersededRows = 0) =>
  imported({
    ok: true,
    data: {
      project: exampleProject("p7"),
      imported_rows: 12,
      superseded_rows: supersededRows,
    },
  });

const requested = actions.projectImportRequested();
const picked = actions.projectImportFilePicked(file);

/** Whether an import is under way after the given actions, starting from none. */
const isImportingAfter = (...actions: AppAction[]) =>
  actions.reduce(
    (isImporting, action) => updateProjectFileImport(isImporting, action)[0],
    false,
  );

/** The effects of the last action, after the actions before it. */
const effectsOf = (action: AppAction, ...before: AppAction[]) =>
  updateProjectFileImport(isImportingAfter(...before), action)[1];

const noticesAfter = (...actions: AppAction[]) =>
  stateAfter(...actions).notices.shown.map(({ message }) => message);

describe("updateProjectFileImport", () => {
  it("asks for a project file", () => {
    expect(effectsOf(requested)).toEqual([
      { type: "pickProjectFile", accept: [".easyimmerse-project"] },
    ]);
  });

  it("is under way once asked", () => {
    expect(isImportingAfter(requested)).toBe(true);
  });

  it("asks for no second file while an import is under way", () => {
    expect(effectsOf(requested, requested)).toEqual([]);
  });

  it("imports the picked file", () => {
    expect(effectsOf(picked, requested)).toEqual([
      {
        type: "sendRequest",
        id: "projectFile/import",
        request: { kind: "importProjectFile", file },
      },
    ]);
  });

  it("ends once the file dialog is cancelled", () => {
    expect(
      isImportingAfter(requested, actions.projectImportFilePicked(null)),
    ).toBe(false);
  });

  it("ignores a file picked while no import is under way", () => {
    expect(effectsOf(picked)).toEqual([]);
  });

  it("ends once the file is imported", () => {
    expect(isImportingAfter(requested, picked, importedP7())).toBe(false);
  });

  it("opens the imported project", () => {
    expect(stateAfter(requested, picked, importedP7()).route).toEqual({
      screen: "project",
      projectId: "p7",
    });
  });

  it("names the imported project", () => {
    expect(noticesAfter(requested, picked, importedP7())).toEqual([
      "Imported “Korean”.",
    ]);
  });

  it("tells how many rows were left out for newer changes", () => {
    expect(noticesAfter(requested, picked, importedP7(2))).toEqual([
      "Imported “Korean”. 2 items from the file were left out because newer changes were already here.",
    ]);
  });

  it("says plainly when the file is not one the server reads", () => {
    expect(
      noticesAfter(
        requested,
        picked,
        imported({
          ok: false,
          error: {
            status: 400,
            code: "invalid_project_file",
            message: "the file is not a project file: expected value",
          },
        }),
      ),
    ).toEqual([
      "“Korean.easyimmerse-project” couldn't be imported. It isn't an easyImmerse project file, or it is damaged. Choose another file.",
    ]);
  });

  it("says to update when a later version made the file", () => {
    expect(
      noticesAfter(
        requested,
        picked,
        imported({
          ok: false,
          error: { status: 400, code: "project_file_too_new", message: "" },
        }),
      ),
    ).toEqual([
      "“Korean.easyimmerse-project” couldn't be imported. It was made by a later version of easyImmerse. Update easyImmerse, then import it again.",
    ]);
  });

  it("says to try again when the cause is unknown", () => {
    expect(
      noticesAfter(
        requested,
        picked,
        imported({ ok: false, error: { status: 500, message: "boom" } }),
      ),
    ).toEqual([
      "“Korean.easyimmerse-project” couldn't be imported. Try again in a moment.",
    ]);
  });

  it("says when the project belongs to another account", () => {
    expect(
      noticesAfter(
        requested,
        picked,
        imported({
          ok: false,
          error: {
            status: 409,
            code: "project_of_another_owner",
            message: "the project belongs to another account on this server",
          },
        }),
      ),
    ).toEqual([
      "“Korean.easyimmerse-project” couldn't be imported. Its project belongs to another account on this server. Log in to that account to import it.",
    ]);
  });

  it("ends once the import fails", () => {
    expect(
      isImportingAfter(
        requested,
        picked,
        imported({ ok: false, error: { status: 500, message: "boom" } }),
      ),
    ).toBe(false);
  });
});
