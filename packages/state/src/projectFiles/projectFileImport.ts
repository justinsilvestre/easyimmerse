import type {
  ProjectFilePreview,
  ProjectImportOptions,
  ProjectImportTarget,
} from "@easyimmerse/types";
import type { PickedProjectFile } from "../platform/effects.ts";

/** What the import dialog shows: what the picked file holds, and how it is to be imported. */
type ProjectImportChoice = {
  file: PickedProjectFile;
  preview: ProjectFilePreview;
  options: ProjectImportOptions;
};

/** An import of a project file that is under way, by how far it has come. */
export type ProjectFileImport =
  /** The platform's file dialog is open. */
  | { phase: "choosingFile" }
  /** The server is reading what the picked file holds. */
  | { phase: "readingPreview"; file: PickedProjectFile }
  /** The import dialog asks how to import the file. */
  | ({ phase: "choosingOptions" } & ProjectImportChoice)
  /** The server is importing the file, while the dialog waits. */
  | ({ phase: "importing" } & ProjectImportChoice);

/** Tells whether the file can only be added as a copy: one made to share, or one whose project belongs to another account. */
export function isImportedOnlyAsCopy({
  purpose,
  standing,
}: Pick<ProjectFilePreview, "purpose" | "standing">): boolean {
  return purpose === "share" || standing === "of_another_account";
}

/** Returns the options a target starts with: the original project gets the review history the file holds, and a copy starts without it. */
export function defaultImportOptions(
  preview: ProjectFilePreview,
  target: ProjectImportTarget,
): ProjectImportOptions {
  return {
    target,
    includes_review_history:
      target === "original" && preview.has_review_history,
  };
}
