import type {
  BrowserFileRegistry,
  PickedProjectFile,
} from "@easyimmerse/state";
import type {
  ProjectFileImported,
  ProjectFileImportLocalRequest,
} from "@easyimmerse/types";
import type { BackendResult } from "./backendClient.ts";
import { readPickedFile } from "./readPickedFile.ts";
import type { ServerQuery } from "./sendToAnki.ts";

/** What an import works with: the server's requests, and the files a browser picked. */
export type ProjectFileImportDeps = {
  server: ServerQuery;
  browserFileRegistry: BrowserFileRegistry<File> | null;
};

/** Imports a picked project file: the server reads a file with a path, and a browser's file is sent as bytes. */
export async function importPickedProjectFile(
  file: PickedProjectFile,
  { server, browserFileRegistry }: ProjectFileImportDeps,
): Promise<BackendResult<ProjectFileImported>> {
  if (file.source.kind === "path")
    return (await server({
      method: "POST",
      path: "/projects/import-local",
      body: {
        kind: "json",
        value: {
          path: file.source.path,
        } satisfies ProjectFileImportLocalRequest,
      },
    })) as BackendResult<ProjectFileImported>;
  const read = await readPickedFile(file, browserFileRegistry);
  if ("error" in read) return read;
  return (await server({
    method: "POST",
    path: "/projects/import",
    body: { kind: "bytes", value: read.bytes, contentType: "application/json" },
  })) as BackendResult<ProjectFileImported>;
}
