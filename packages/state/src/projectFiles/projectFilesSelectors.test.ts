import { describe, expect, it } from "vitest";
import { actions } from "../app/appAction.ts";
import { stateAfter } from "../app/stateAfter.ts";
import {
  selectIsExportingProject,
  selectIsImportingProject,
} from "./projectFilesSelectors.ts";

describe("selectIsExportingProject", () => {
  it("is true for the project being exported", () => {
    const root = { app: stateAfter(actions.projectExportRequested("p1")) };
    expect(selectIsExportingProject(root, "p1")).toBe(true);
  });

  it("is false for another project", () => {
    const root = { app: stateAfter(actions.projectExportRequested("p1")) };
    expect(selectIsExportingProject(root, "p2")).toBe(false);
  });
});

describe("selectIsImportingProject", () => {
  it("is true while a project file is being imported", () => {
    const root = { app: stateAfter(actions.projectImportRequested()) };
    expect(selectIsImportingProject(root)).toBe(true);
  });

  it("is false before any import", () => {
    expect(selectIsImportingProject({ app: stateAfter() })).toBe(false);
  });
});
