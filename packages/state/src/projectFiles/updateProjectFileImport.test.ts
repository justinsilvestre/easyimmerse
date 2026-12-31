import type {
  ProjectFilePreview,
  ProjectImportOptions,
} from "@easyimmerse/types";
import { describe, expect, it } from "vitest";
import type { AppAction } from "../app/appAction.ts";
import { actions } from "../app/appAction.ts";
import { stateAfter } from "../app/stateAfter.ts";
import type { PickedProjectFile } from "../platform/effects.ts";
import { exampleProject } from "../server/exampleProject.ts";
import type { RequestOutcome } from "../server/serverRequest.ts";
import { exampleProjectFilePreview } from "./exampleProjectFilePreview.ts";
import type { ProjectFileImport } from "./projectFileImport.ts";
import { updateProjectFileImport } from "./updateProjectFileImport.ts";

const file: PickedProjectFile = {
  name: "Korean.easyimmerse-project",
  source: { kind: "path", path: "/files/Korean.easyimmerse-project" },
};

const otherFile: PickedProjectFile = {
  name: "German.easyimmerse-project",
  source: { kind: "path", path: "/files/German.easyimmerse-project" },
};

const previewSettled = (
  outcome: RequestOutcome<"previewProjectFile">,
  previewedFile = file,
) =>
  actions.requestSettled(
    "projectFile/preview",
    { kind: "previewProjectFile", file: previewedFile },
    outcome,
  );

const previewed = (preview: Partial<ProjectFilePreview> = {}) =>
  previewSettled({
    ok: true,
    data: { ...exampleProjectFilePreview, ...preview },
  });

const original: ProjectImportOptions = {
  target: "original",
  includes_review_history: true,
};

const imported = (outcome: RequestOutcome<"importProjectFile">) =>
  actions.requestSettled(
    "projectFile/import",
    { kind: "importProjectFile", file, options: original },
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

const failed = { ok: false, error: { status: 500, message: "boom" } } as const;

const requested = actions.projectImportRequested();
const picked = actions.projectImportFilePicked(file);
const copyChosen = actions.projectImportTargetChosen("copy");
const originalChosen = actions.projectImportTargetChosen("original");
const historyChosen = actions.projectImportReviewHistoryChosen;
const confirmed = actions.projectImportConfirmed();
const closed = actions.projectImportClosed();
const left = actions.locationChanged("/projects/p1");

/** The import under way after the given actions, starting from none. */
const importAfter = (...actions: AppAction[]) =>
  actions.reduce<ProjectFileImport | null>(
    (running, action) => updateProjectFileImport(running, action)[0],
    null,
  );

/** The options chosen after the given actions, starting from none. */
const optionsAfter = (...actions: AppAction[]) => {
  const running = importAfter(...actions);
  return running?.phase === "choosingOptions" ? running.options : null;
};

/** The effects of the last action, after the actions before it. */
const effectsOf = (action: AppAction, ...before: AppAction[]) =>
  updateProjectFileImport(importAfter(...before), action)[1];

const noticesAfter = (...actions: AppAction[]) =>
  stateAfter(...actions).notices.shown.map(({ message }) => message);

describe("updateProjectFileImport", () => {
  it("asks for a project file", () => {
    expect(effectsOf(requested)).toEqual([
      { type: "pickProjectFile", accept: [".easyimmerse-project"] },
    ]);
  });

  it("is under way once asked", () => {
    expect(importAfter(requested)).toEqual({ phase: "choosingFile" });
  });

  it("asks for no second file while an import is under way", () => {
    expect(effectsOf(requested, requested)).toEqual([]);
  });

  it("ends once the file dialog is cancelled", () => {
    expect(
      importAfter(requested, actions.projectImportFilePicked(null)),
    ).toBeNull();
  });

  it("ignores a file picked while no import is under way", () => {
    expect(effectsOf(picked)).toEqual([]);
  });

  it("ignores a second answer of the file dialog", () => {
    expect(
      importAfter(
        requested,
        picked,
        previewed(),
        actions.projectImportFilePicked(null),
      )?.phase,
    ).toBe("choosingOptions");
  });

  describe("while it reads what the file holds", () => {
    it("asks the server for a preview of the picked file", () => {
      expect(effectsOf(picked, requested)).toEqual([
        {
          type: "sendRequest",
          id: "projectFile/preview",
          request: { kind: "previewProjectFile", file },
        },
      ]);
    });

    it("ends when the preview fails", () => {
      expect(importAfter(requested, picked, previewSettled(failed))).toBeNull();
    });

    it("says plainly when the file is not one the server reads", () => {
      expect(
        noticesAfter(
          requested,
          picked,
          previewSettled({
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
          previewSettled({
            ok: false,
            error: { status: 400, code: "project_file_too_new", message: "" },
          }),
        ),
      ).toEqual([
        "“Korean.easyimmerse-project” couldn't be imported. It was made by a later version of easyImmerse. Update easyImmerse, then import it again.",
      ]);
    });

    it("stops the preview when the screen is left", () => {
      expect(effectsOf(left, requested, picked)).toEqual([
        { type: "abortRequest", id: "projectFile/preview" },
      ]);
    });

    it("ignores the preview of a file given up when another was picked", () => {
      expect(
        importAfter(
          requested,
          picked,
          left,
          requested,
          actions.projectImportFilePicked(otherFile),
          previewed(),
        ),
      ).toEqual({ phase: "readingPreview", file: otherFile });
    });

    it("ignores a preview that arrives while no import is under way", () => {
      expect(importAfter(requested, picked, left, previewed())).toBeNull();
    });
  });

  describe("while the user chooses how to import", () => {
    const choosing = [requested, picked, previewed()] as const;

    it("offers a backup for the original project, with its review history", () => {
      expect(optionsAfter(...choosing)).toEqual(original);
    });

    it("leaves the review history out of a copy", () => {
      expect(optionsAfter(...choosing, copyChosen)).toEqual({
        target: "copy",
        includes_review_history: false,
      });
    });

    it("includes the review history in a copy when asked to", () => {
      expect(
        optionsAfter(...choosing, copyChosen, historyChosen(true)),
      ).toEqual({ target: "copy", includes_review_history: true });
    });

    it("returns to including the review history when the original is chosen again", () => {
      expect(
        optionsAfter(
          ...choosing,
          historyChosen(false),
          copyChosen,
          originalChosen,
        ),
      ).toEqual(original);
    });

    it("keeps the review history choice when the chosen option is chosen again", () => {
      expect(
        optionsAfter(...choosing, historyChosen(false), originalChosen),
      ).toEqual({ target: "original", includes_review_history: false });
    });

    it("imports a shared file only as a copy", () => {
      expect(
        optionsAfter(
          requested,
          picked,
          previewed({ purpose: "share", has_review_history: false }),
          originalChosen,
        )?.target,
      ).toBe("copy");
    });

    it("imports a project of another account only as a copy", () => {
      expect(
        optionsAfter(
          requested,
          picked,
          previewed({ standing: "of_another_account" }),
          originalChosen,
        )?.target,
      ).toBe("copy");
    });

    it("includes no review history when the file has none", () => {
      expect(
        optionsAfter(
          requested,
          picked,
          previewed({ has_review_history: false }),
          historyChosen(true),
        )?.includes_review_history,
      ).toBe(false);
    });

    it("ends when the dialog is closed", () => {
      expect(importAfter(...choosing, closed)).toBeNull();
    });

    it("ends when the screen is left", () => {
      expect(importAfter(...choosing, left)).toBeNull();
    });

    it("imports the file as chosen", () => {
      expect(effectsOf(confirmed, ...choosing, copyChosen)).toEqual([
        {
          type: "sendRequest",
          id: "projectFile/import",
          request: {
            kind: "importProjectFile",
            file,
            options: { target: "copy", includes_review_history: false },
          },
        },
      ]);
    });
  });

  describe("while the server imports the file", () => {
    const importing = [requested, picked, previewed(), confirmed] as const;

    it("sends no second import", () => {
      expect(effectsOf(confirmed, ...importing)).toEqual([]);
    });

    it("cannot be closed", () => {
      expect(importAfter(...importing, closed)?.phase).toBe("importing");
    });

    it("goes on when the screen is left", () => {
      expect(importAfter(...importing, left)?.phase).toBe("importing");
    });

    it("keeps the options it was sent with", () => {
      expect(importAfter(...importing, copyChosen)).toMatchObject({
        options: original,
      });
    });

    it("ends once the file is imported", () => {
      expect(importAfter(...importing, importedP7())).toBeNull();
    });

    it("opens the imported project", () => {
      expect(stateAfter(...importing, importedP7()).route).toEqual({
        screen: "project",
        projectId: "p7",
      });
    });

    it("names the imported project", () => {
      expect(noticesAfter(...importing, importedP7())).toEqual([
        "Imported “Korean”.",
      ]);
    });

    it("tells how many rows were left out for newer changes", () => {
      expect(noticesAfter(...importing, importedP7(2))).toEqual([
        "Imported “Korean”. 2 items from the file were left out because newer changes were already here.",
      ]);
    });

    it("says to try again when the cause is unknown", () => {
      expect(noticesAfter(...importing, imported(failed))).toEqual([
        "“Korean.easyimmerse-project” couldn't be imported. Try again in a moment.",
      ]);
    });

    it("says when the project belongs to another account", () => {
      expect(
        noticesAfter(
          ...importing,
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
        "“Korean.easyimmerse-project” couldn't be imported. Its project belongs to another account on this server. Import the file again and add it as a separate copy.",
      ]);
    });

    it("ends once the import fails", () => {
      expect(importAfter(...importing, imported(failed))).toBeNull();
    });
  });
});
