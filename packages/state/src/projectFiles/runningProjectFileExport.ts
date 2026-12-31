import type { ProjectFilePurpose } from "@easyimmerse/types";

/** An export of a project to a project file, by how far it has come. */
export type RunningProjectFileExport = {
  projectId: string;
  purpose: ProjectFilePurpose;
} & (
  | {
      /**
       * `choosingPurpose` while the export dialog asks what the file is for,
       * `choosingPath` while the user chooses where to save the file, and `writing` while the server writes it.
       */
      phase: "choosingPurpose" | "choosingPath" | "writing";
    }
  | {
      /** The user is choosing where to keep a copy of the file the server wrote at a staging path. */
      phase: "keepingCopy";
      /** The server's change sequence up to which the file holds the project's changes. */
      throughSeq: number;
    }
);
