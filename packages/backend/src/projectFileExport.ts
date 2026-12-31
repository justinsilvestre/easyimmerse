import type { ProjectFileExport } from "@easyimmerse/state";
import type {
  ProjectFileExportRequest,
  ProjectFilePurpose,
  ProjectFileSaved,
} from "@easyimmerse/types";
import type { BackendResult } from "./backendClient.ts";
import { contentDispositionFileName } from "./contentDispositionFileName.ts";
import { readBackendError } from "./httpBackendClient.ts";
import type { ServerQuery } from "./sendToAnki.ts";
import type { ServerFetch } from "./serverFetch.ts";

/** The project to export, what its file is for, and the path to save its file at, or null to receive the file. A `staged` file lies inside the app, from which the user has yet to keep a copy. */
export type ProjectFileExportArgs = {
  projectId: string;
  purpose: ProjectFilePurpose;
  savePath: string | null;
  staged: boolean;
};

/** What an export works with: the server's JSON requests, its plain fetch for the file's bytes, and the signal that stops a download. */
export type ProjectFileExportDeps = {
  server: ServerQuery;
  serverFetch: ServerFetch | null;
  signal?: AbortSignal;
};

/** Exports a project to a project file: the server writes it at the save path, or answers with its bytes when there is none. */
export function exportProjectFile(
  args: ProjectFileExportArgs,
  deps: ProjectFileExportDeps,
): Promise<BackendResult<ProjectFileExport>> {
  const { projectId, purpose, savePath, staged } = args;
  return savePath === null
    ? downloadFile(projectId, { purpose, save_path: null, staged: false }, deps)
    : saveFile(
        projectId,
        { purpose, save_path: savePath, staged },
        deps.server,
      );
}

async function saveFile(
  projectId: string,
  request: ProjectFileExportRequest,
  server: ServerQuery,
): Promise<BackendResult<ProjectFileExport>> {
  const result = await server({
    method: "POST",
    path: exportPath(projectId),
    body: { kind: "json", value: request },
  });
  if ("error" in result) return result;
  return { data: { kind: "saved", ...(result.data as ProjectFileSaved) } };
}

async function downloadFile(
  projectId: string,
  request: ProjectFileExportRequest,
  { serverFetch, signal }: ProjectFileExportDeps,
): Promise<BackendResult<ProjectFileExport>> {
  if (serverFetch === null) return { error: needsServer };
  try {
    const response = await serverFetch(exportPath(projectId), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
      signal,
    });
    if (!response.ok) return { error: await readBackendError(response) };
    return { data: await downloadedFile(response) };
  } catch (cause) {
    return { error: { status: "NETWORK", message: messageOf(cause) } };
  }
}

/** Reads a project file the server answered with, named as its headers say. */
async function downloadedFile(response: Response): Promise<ProjectFileExport> {
  return {
    kind: "downloaded",
    fileName: contentDispositionFileName(
      response.headers.get("content-disposition"),
      "project.easyimmerse-project",
    ),
    bytes: new Uint8Array(await response.arrayBuffer()),
  };
}

const needsServer = {
  status: "OFFLINE",
  message: "Exporting a project file needs the easyImmerse server.",
} as const;

function exportPath(projectId: string): string {
  return `/projects/${projectId}/export`;
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
