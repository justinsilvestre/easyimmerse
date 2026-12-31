import type {
  BrowserFileRegistry,
  PickedProjectFile,
} from "@easyimmerse/state";
import type {
  ProjectFileImported,
  ProjectFileImportLocalRequest,
  ProjectFilePreview,
  ProjectFilePreviewLocalRequest,
  ProjectImportOptions,
} from "@easyimmerse/types";
import type { BackendRequest, BackendResult } from "./backendClient.ts";
import { readPickedFile } from "./readPickedFile.ts";
import type { ServerQuery } from "./sendToAnki.ts";

/** A picked project file and how to import it. */
export type ProjectFileImportArgs = {
  file: PickedProjectFile;
  options: ProjectImportOptions;
};

/** What a preview or an import works with: the server's requests, and the files a browser picked. */
export type ProjectFileImportDeps = {
  server: ServerQuery;
  browserFileRegistry: BrowserFileRegistry<File> | null;
};

/** Asks the server what a picked project file holds. */
export function previewPickedProjectFile(
  file: PickedProjectFile,
  deps: ProjectFileImportDeps,
) {
  return sendPickedProjectFile<ProjectFilePreview>(
    file,
    {
      local: (path) => ({
        path: "/projects/preview-file-local",
        value: { path } satisfies ProjectFilePreviewLocalRequest,
      }),
      upload: { path: "/projects/preview-file" },
    },
    deps,
  );
}

/** Imports a picked project file as the options say. */
export function importPickedProjectFile(
  { file, options }: ProjectFileImportArgs,
  deps: ProjectFileImportDeps,
) {
  return sendPickedProjectFile<ProjectFileImported>(
    file,
    {
      local: (path) => ({
        path: "/projects/import-local",
        value: { path, options } satisfies ProjectFileImportLocalRequest,
      }),
      upload: {
        path: "/projects/import",
        query: {
          target: options.target,
          includes_review_history: String(options.includes_review_history),
        },
      },
    },
    deps,
  );
}

/** How one operation on a project file reaches the server: with the file's path on the server's machine, or with its bytes. */
type ProjectFileRoutes = {
  local: (path: string) => { path: string; value: unknown };
  upload: Pick<BackendRequest, "path" | "query">;
};

/** Sends a picked project file to the server, which reads a file with a path itself, and gets the bytes of a browser's file. */
async function sendPickedProjectFile<T>(
  file: PickedProjectFile,
  { local, upload }: ProjectFileRoutes,
  { server, browserFileRegistry }: ProjectFileImportDeps,
): Promise<BackendResult<T>> {
  if (file.source.kind === "path") {
    const { path, value } = local(file.source.path);
    return (await server({
      method: "POST",
      path,
      body: { kind: "json", value },
    })) as BackendResult<T>;
  }
  const read = await readPickedFile(file, browserFileRegistry);
  if ("error" in read) return read;
  return (await server({
    method: "POST",
    ...upload,
    body: { kind: "bytes", value: read.bytes, contentType: "application/json" },
  })) as BackendResult<T>;
}
