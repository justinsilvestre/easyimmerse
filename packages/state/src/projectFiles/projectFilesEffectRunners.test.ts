import { describe, expect, it, vi } from "vitest";
import type { AppAction } from "../app/appAction.ts";
import { actions } from "../app/appAction.ts";
import type { EffectContext } from "../app/runEffect.ts";
import { createRecordingEffects } from "../platform/recordingEffects.ts";
import { createRequestTable } from "../server/requestTable.ts";
import { createTimerTable } from "../timers/timerTable.ts";
import { projectFilesEffectRunners } from "./projectFilesEffectRunners.ts";

/** An effect context around the given effects that collects the actions dispatched. */
function contextWith(effects: ReturnType<typeof createRecordingEffects>) {
  const dispatched: AppAction[] = [];
  const context = {
    effects,
    dispatch: (action) => dispatched.push(action),
    timers: createTimerTable(effects.clock),
    requests: createRequestTable(() => {
      throw new Error("No request is expected.");
    }),
  } satisfies EffectContext;
  return { context, dispatched };
}

const file = {
  name: "Korean.easyimmerse-project",
  source: { kind: "browser_file", size: 2, last_modified_ms: 1 },
} as const;

function pickProjectFileWith(
  effects: ReturnType<typeof createRecordingEffects>,
) {
  const { context, dispatched } = contextWith(effects);
  projectFilesEffectRunners.pickProjectFile(
    { type: "pickProjectFile", accept: [".easyimmerse-project"] },
    context,
  );
  return dispatched;
}

function pickSavePathWith(effects: ReturnType<typeof createRecordingEffects>) {
  const { context, dispatched } = contextWith(effects);
  projectFilesEffectRunners.pickProjectFileSavePath(
    {
      type: "pickProjectFileSavePath",
      suggestedFileName: "Korean.easyimmerse-project",
    },
    context,
  );
  return dispatched;
}

function saveCopyWith(effects: ReturnType<typeof createRecordingEffects>) {
  const { context, dispatched } = contextWith(effects);
  projectFilesEffectRunners.saveProjectFileCopy(
    {
      type: "saveProjectFileCopy",
      path: "/cache/Korean.easyimmerse-project",
      fileName: "Korean.easyimmerse-project",
    },
    context,
  );
  return dispatched;
}

describe("projectFilesEffectRunners", () => {
  it("asks the platform for a project file", () => {
    const effects = createRecordingEffects();
    pickProjectFileWith(effects);
    expect(effects.calls).toEqual([
      { type: "pickProjectFile", accept: [".easyimmerse-project"] },
    ]);
  });

  it("reports the project file the platform picked", async () => {
    const effects = createRecordingEffects();
    const dispatched = pickProjectFileWith(effects);
    effects.resolvePickProjectFile(file);
    await vi.waitFor(() =>
      expect(dispatched).toEqual([actions.projectImportFilePicked(file)]),
    );
  });

  it("asks the platform where to save, suggesting the name", () => {
    const effects = createRecordingEffects();
    pickSavePathWith(effects);
    expect(effects.calls).toEqual([
      { type: "pickSavePath", suggestedFileName: "Korean.easyimmerse-project" },
    ]);
  });

  it("reports the path the platform picked", async () => {
    const effects = createRecordingEffects();
    const dispatched = pickSavePathWith(effects);
    effects.resolvePickSavePath({ kind: "path", path: "/files/K" });
    await vi.waitFor(() =>
      expect(dispatched).toEqual([
        actions.projectExportPathPicked({ kind: "path", path: "/files/K" }),
      ]),
    );
  });

  it("reports how keeping a copy ended", async () => {
    const effects = createRecordingEffects();
    const dispatched = saveCopyWith(effects);
    effects.resolveSaveCopy({ kind: "saved" });
    await vi.waitFor(() =>
      expect(dispatched).toEqual([
        actions.projectExportCopyFinished({ kind: "saved" }),
      ]),
    );
  });

  it("reports why keeping a copy failed", async () => {
    const effects = createRecordingEffects();
    const dispatched = saveCopyWith(effects);
    effects.rejectSaveCopy(new Error("no space left"));
    await vi.waitFor(() =>
      expect(dispatched).toEqual([
        actions.projectExportCopyFailed("no space left"),
      ]),
    );
  });
});
