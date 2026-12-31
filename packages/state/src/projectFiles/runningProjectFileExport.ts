/** An export of a project to a project file that is under way. */
export type RunningProjectFileExport = {
  projectId: string;
  /**
   * Set while the user chooses where to keep a copy of the file the server wrote at a staging path:
   * the server's change sequence up to which that file holds the project's changes.
   */
  stagedThroughSeq: number | null;
};
