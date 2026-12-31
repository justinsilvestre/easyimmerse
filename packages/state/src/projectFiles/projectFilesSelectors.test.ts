import { describe, expect, it } from "vitest";
import { type AppAction, actions } from "../app/appAction.ts";
import { stateAfter } from "../app/stateAfter.ts";
import type { PickedProjectFile } from "../platform/effects.ts";
import { exampleProjectFilePreview } from "./exampleProjectFilePreview.ts";
import {
  selectIsExportingProject,
  selectIsImportingProject,
  selectProjectExportPurpose,
  selectProjectImport,
} from "./projectFilesSelectors.ts";

const rootAfter = (...actions: AppAction[]) => ({
  app: stateAfter(...actions),
});

const exportOpened = actions.projectExportRequested("p1");
const exportConfirmed = actions.projectExportConfirmed();

const file: PickedProjectFile = {
  name: "Korean.easyimmerse-project",
  source: { kind: "path", path: "/files/Korean.easyimmerse-project" },
};

const importOpened = [
  actions.projectImportRequested(),
  actions.projectImportFilePicked(file),
  actions.requestSettled(
    "projectFile/preview",
    { kind: "previewProjectFile", file },
    { ok: true, data: exampleProjectFilePreview },
  ),
];

describe("selectProjectExportPurpose", () => {
  it("is the purpose chosen while the project's export dialog is open", () => {
    expect(selectProjectExportPurpose(rootAfter(exportOpened), "p1")).toBe(
      "backup",
    );
  });

  it("is null for another project", () => {
    expect(
      selectProjectExportPurpose(rootAfter(exportOpened), "p2"),
    ).toBeNull();
  });

  it("is null once the export is confirmed", () => {
    expect(
      selectProjectExportPurpose(
        rootAfter(exportOpened, exportConfirmed),
        "p1",
      ),
    ).toBeNull();
  });
});

describe("selectIsExportingProject", () => {
  it("is true for the project being exported", () => {
    expect(
      selectIsExportingProject(rootAfter(exportOpened, exportConfirmed), "p1"),
    ).toBe(true);
  });

  it("is false for another project", () => {
    expect(
      selectIsExportingProject(rootAfter(exportOpened, exportConfirmed), "p2"),
    ).toBe(false);
  });

  it("is false while the export dialog is open", () => {
    expect(selectIsExportingProject(rootAfter(exportOpened), "p1")).toBe(false);
  });
});

describe("selectProjectImport", () => {
  it("is null while the file is being chosen", () => {
    expect(
      selectProjectImport(rootAfter(actions.projectImportRequested())),
    ).toBeNull();
  });

  it("tells what the file holds once its preview arrives", () => {
    expect(selectProjectImport(rootAfter(...importOpened))?.preview).toEqual(
      exampleProjectFilePreview,
    );
  });

  it("stays while the file is being imported", () => {
    expect(
      selectProjectImport(
        rootAfter(...importOpened, actions.projectImportConfirmed()),
      )?.phase,
    ).toBe("importing");
  });
});

describe("selectIsImportingProject", () => {
  it("is true while a project file is being imported", () => {
    expect(
      selectIsImportingProject(rootAfter(actions.projectImportRequested())),
    ).toBe(true);
  });

  it("is false before any import", () => {
    expect(selectIsImportingProject(rootAfter())).toBe(false);
  });
});
