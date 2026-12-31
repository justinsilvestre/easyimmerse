import type { ProjectFileSaved } from "@easyimmerse/types";

/** How the server delivered an exported project file: written at the path asked for, or handed back for the platform to download. */
export type ProjectFileExport =
  | ({ kind: "saved" } & ProjectFileSaved)
  | { kind: "downloaded"; fileName: string; bytes: Uint8Array<ArrayBuffer> };
