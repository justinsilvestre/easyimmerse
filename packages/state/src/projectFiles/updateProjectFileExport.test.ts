import type { ProjectFilePurpose } from "@easyimmerse/types";
import { describe, expect, it } from "vitest";
import type { AppAction } from "../app/appAction.ts";
import { actions } from "../app/appAction.ts";
import { stateAfterWithCache } from "../app/stateAfter.ts";
import { exampleProject } from "../server/exampleProject.ts";
import { serverCacheWith } from "../server/serverCacheWith.ts";
import type { RequestOutcome } from "../server/serverRequest.ts";
import type { RunningProjectFileExport } from "./runningProjectFileExport.ts";
import { updateProjectFileExport } from "./updateProjectFileExport.ts";

const backend = serverCacheWith("getProject", "p1", exampleProject("p1"));

const exportRequest = (
  savePath: string | null,
  staged = false,
  purpose: ProjectFilePurpose = "backup",
) =>
  ({
    kind: "exportProjectFile",
    projectId: "p1",
    purpose,
    savePath,
    staged,
  }) as const;

const exported = (
  outcome: RequestOutcome<"exportProjectFile">,
  request = exportRequest("/files/Korean.easyimmerse-project"),
) => actions.requestSettled("projectFile/export", request, outcome);

const failure = {
  status: 400,
  code: "save_failed",
  message: "the disk is full",
} as const;

const downloadedBytes = new Uint8Array([123, 125]);

/** The export under way after the given actions, starting from none. */
const exportingAfter = (...actions: AppAction[]) =>
  actions.reduce<RunningProjectFileExport | null>(
    (exporting, action) =>
      updateProjectFileExport(exporting, action, backend)[0],
    null,
  );

/** The effects of the last action, after the actions before it. */
const effectsOf = (action: AppAction, ...before: AppAction[]) =>
  updateProjectFileExport(exportingAfter(...before), action, backend)[1];

const noticesAfter = (...actions: AppAction[]) =>
  stateAfterWithCache(backend, ...actions).notices.shown.map(
    ({ message }) => message,
  );

const opened = actions.projectExportRequested("p1");
const sharing = actions.projectExportPurposeChosen("share");
const confirmed = actions.projectExportConfirmed();

const picked = actions.projectExportPathPicked({
  kind: "path",
  path: "/files/Korean.easyimmerse-project",
});

const staged = actions.projectExportPathPicked({
  kind: "staging",
  path: "/cache/Korean.easyimmerse-project",
});

const stagedExported = exported(
  {
    ok: true,
    data: {
      kind: "saved",
      path: "/cache/Korean.easyimmerse-project",
      through_seq: 9,
    },
  },
  exportRequest("/cache/Korean.easyimmerse-project", true),
);

const notSaved =
  "“Korean” couldn't be exported. The file couldn't be saved in the place you chose. Check that there is enough space, or choose another place.";

describe("updateProjectFileExport", () => {
  it("records the export once the user keeps a copy", () => {
    expect(
      effectsOf(
        actions.projectExportCopyFinished({ kind: "saved" }),
        opened,
        confirmed,
        staged,
        stagedExported,
      ),
    ).toContainEqual({
      type: "sendRequest",
      id: "projectFile/exported",
      request: {
        kind: "recordProjectExported",
        projectId: "p1",
        throughSeq: 9,
      },
    });
  });

  it("records nothing when the user cancels keeping a copy", () => {
    expect(
      effectsOf(
        actions.projectExportCopyFinished({ kind: "cancelled" }),
        opened,
        confirmed,
        staged,
        stagedExported,
      ),
    ).toEqual([]);
  });

  it("first asks what the file is for, with a backup chosen", () => {
    expect(exportingAfter(opened)).toEqual({
      phase: "choosingPurpose",
      projectId: "p1",
      purpose: "backup",
    });
  });

  it("asks for no path before the purpose is confirmed", () => {
    expect(effectsOf(opened)).toEqual([]);
  });

  it("chooses to share the project", () => {
    expect(exportingAfter(opened, sharing)?.purpose).toBe("share");
  });

  it("keeps the purpose once it is confirmed", () => {
    expect(exportingAfter(opened, confirmed, sharing)?.purpose).toBe("backup");
  });

  it("ends when the dialog is closed", () => {
    expect(exportingAfter(opened, actions.projectExportClosed())).toBeNull();
  });

  it("ends when the screen is left before the purpose is confirmed", () => {
    expect(exportingAfter(opened, actions.locationChanged("/"))).toBeNull();
  });

  it("goes on when the screen is left after the purpose is confirmed", () => {
    expect(
      exportingAfter(opened, confirmed, actions.locationChanged("/"))
        ?.projectId,
    ).toBe("p1");
  });

  it("asks where to save a file named after the project", () => {
    expect(effectsOf(confirmed, opened)).toEqual([
      {
        type: "pickProjectFileSavePath",
        suggestedFileName: "Korean.easyimmerse-project",
      },
    ]);
  });

  it("marks the project as being exported once asked", () => {
    expect(exportingAfter(opened, confirmed)?.projectId).toBe("p1");
  });

  it("asks for no second path while an export is under way", () => {
    expect(effectsOf(confirmed, opened, confirmed)).toEqual([]);
  });

  it("ignores another request to export while an export is under way", () => {
    expect(
      exportingAfter(opened, confirmed, actions.projectExportRequested("p2"))
        ?.projectId,
    ).toBe("p1");
  });

  it("exports a file to share as one", () => {
    expect(effectsOf(picked, opened, sharing, confirmed)).toEqual([
      {
        type: "sendRequest",
        id: "projectFile/export",
        request: exportRequest(
          "/files/Korean.easyimmerse-project",
          false,
          "share",
        ),
      },
    ]);
  });

  it("does not record a shared file the user keeps a copy of", () => {
    expect(
      effectsOf(
        actions.projectExportCopyFinished({ kind: "saved" }),
        opened,
        sharing,
        confirmed,
        staged,
        stagedExported,
      ).map(({ type }) => type),
    ).toEqual(["dispatch"]);
  });

  it("says a shared file is ready to share once the user keeps a copy", () => {
    expect(
      noticesAfter(
        opened,
        sharing,
        confirmed,
        staged,
        stagedExported,
        actions.projectExportCopyFinished({ kind: "saved" }),
      ),
    ).toEqual(["The project file is ready to share."]);
  });

  it("says a shared file is ready to share once it is saved", () => {
    expect(
      noticesAfter(
        opened,
        sharing,
        confirmed,
        picked,
        exported({
          ok: true,
          data: { kind: "saved", path: "/files/K", through_seq: 9 },
        }),
      ),
    ).toEqual(["The project file is ready to share."]);
  });

  it("exports the project to the picked path", () => {
    expect(effectsOf(picked, opened, confirmed)).toEqual([
      {
        type: "sendRequest",
        id: "projectFile/export",
        request: exportRequest("/files/Korean.easyimmerse-project"),
      },
    ]);
  });

  it("asks for the file's bytes where the platform has no save dialog", () => {
    expect(
      effectsOf(
        actions.projectExportPathPicked({ kind: "unsupported" }),
        opened,
        confirmed,
      ),
    ).toEqual([
      {
        type: "sendRequest",
        id: "projectFile/export",
        request: exportRequest(null),
      },
    ]);
  });

  it("exports to a staging path as staged", () => {
    expect(effectsOf(staged, opened, confirmed)).toEqual([
      {
        type: "sendRequest",
        id: "projectFile/export",
        request: exportRequest("/cache/Korean.easyimmerse-project", true),
      },
    ]);
  });

  it("ends once the save dialog is cancelled", () => {
    expect(
      exportingAfter(
        opened,
        confirmed,
        actions.projectExportPathPicked({ kind: "cancelled" }),
      ),
    ).toBeNull();
  });

  it("ignores a path picked while no export is under way", () => {
    expect(effectsOf(picked)).toEqual([]);
  });

  it("ends once the file is saved", () => {
    expect(
      exportingAfter(
        opened,
        confirmed,
        picked,
        exported({
          ok: true,
          data: { kind: "saved", path: "/files/K", through_seq: 9 },
        }),
      ),
    ).toBeNull();
  });

  it("says the file was exported once it is saved", () => {
    expect(
      noticesAfter(
        opened,
        confirmed,
        picked,
        exported({
          ok: true,
          data: { kind: "saved", path: "/files/K", through_seq: 9 },
        }),
      ),
    ).toEqual(["Exported the project file."]);
  });

  it("downloads the file the server handed back", () => {
    expect(
      effectsOf(
        exported(
          {
            ok: true,
            data: {
              kind: "downloaded",
              fileName: "Korean.easyimmerse-project",
              bytes: downloadedBytes,
            },
          },
          exportRequest(null),
        ),
        opened,
        confirmed,
        actions.projectExportPathPicked({ kind: "unsupported" }),
      ),
    ).toContainEqual({
      type: "downloadFile",
      fileName: "Korean.easyimmerse-project",
      bytes: downloadedBytes,
    });
  });

  it("says why the export failed", () => {
    expect(
      noticesAfter(
        opened,
        confirmed,
        picked,
        exported({ ok: false, error: failure }),
      ),
    ).toEqual([notSaved]);
  });

  it("ends once the export fails", () => {
    expect(
      exportingAfter(
        opened,
        confirmed,
        picked,
        exported({ ok: false, error: failure }),
      ),
    ).toBeNull();
  });

  it("lets the user keep a copy of a staged file", () => {
    expect(effectsOf(stagedExported, opened, confirmed, staged)).toEqual([
      {
        type: "saveProjectFileCopy",
        path: "/cache/Korean.easyimmerse-project",
        fileName: "Korean.easyimmerse-project",
      },
    ]);
  });

  it("stays under way while the user chooses where to keep a copy", () => {
    expect(
      exportingAfter(opened, confirmed, staged, stagedExported)?.projectId,
    ).toBe("p1");
  });

  it("says the file was exported once the user keeps a copy", () => {
    expect(
      noticesAfter(
        opened,
        confirmed,
        staged,
        stagedExported,
        actions.projectExportCopyFinished({ kind: "saved" }),
      ),
    ).toEqual(["Exported the project file."]);
  });

  it("ends without a notice when the user cancels keeping a copy", () => {
    expect(
      noticesAfter(
        opened,
        confirmed,
        staged,
        stagedExported,
        actions.projectExportCopyFinished({ kind: "cancelled" }),
      ),
    ).toEqual([]);
  });

  it("says why keeping a copy failed", () => {
    expect(
      noticesAfter(
        opened,
        confirmed,
        staged,
        stagedExported,
        actions.projectExportCopyFailed("no space left"),
      ),
    ).toEqual([notSaved]);
  });

  it("ends once keeping a copy ends", () => {
    expect(
      exportingAfter(
        opened,
        confirmed,
        staged,
        stagedExported,
        actions.projectExportCopyFinished({ kind: "saved" }),
      ),
    ).toBeNull();
  });
});
