import { actions } from "../app/appAction.ts";
import type { EffectRunners } from "../app/runEffect.ts";
import type { ProjectFilesEffect } from "./projectFilesEffect.ts";

/** Performs the dialogs of project files. A pick that fails counts as cancelled; a copy that fails reports why. */
export const projectFilesEffectRunners = {
  pickProjectFile: (effect, { effects, dispatch }) => {
    effects
      .pickProjectFile(effect.accept)
      .catch(() => null)
      .then((file) => dispatch(actions.projectImportFilePicked(file)));
  },
  pickProjectFileSavePath: (effect, { effects, dispatch }) => {
    effects
      .pickSavePath(effect.suggestedFileName)
      .catch(() => ({ kind: "cancelled" }) as const)
      .then((pick) => dispatch(actions.projectExportPathPicked(pick)));
  },
  saveProjectFileCopy: (effect, { effects, dispatch }) => {
    effects.saveCopy(effect.path, effect.fileName).then(
      (outcome) => dispatch(actions.projectExportCopyFinished(outcome)),
      (error) => dispatch(actions.projectExportCopyFailed(messageOf(error))),
    );
  },
} satisfies EffectRunners<ProjectFilesEffect>;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
