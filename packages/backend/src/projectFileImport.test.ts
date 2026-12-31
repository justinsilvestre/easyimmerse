import {
  createBrowserFileRegistry,
  type PickedProjectFile,
} from "@easyimmerse/state";
import type { ProjectImportOptions } from "@easyimmerse/types";
import { describe, expect, it } from "vitest";
import type { BackendRequest } from "./backendClient.ts";
import {
  importPickedProjectFile,
  previewPickedProjectFile,
} from "./projectFileImport.ts";

/** A server that records each request and answers with an imported project. */
function recordingServer() {
  const requests: BackendRequest[] = [];
  const server = async (request: BackendRequest) => {
    requests.push(request);
    return { data: { imported_rows: 1 } };
  };
  return { requests, server };
}

/** A project file the browser picked and still holds, with the registry that holds it. */
function heldFile() {
  const registry = createBrowserFileRegistry<File>();
  const file = new File(["{}"], "Korean.easyimmerse-project", {
    lastModified: 1,
  });
  return {
    registry,
    file: { name: file.name, source: registry.register(file) },
  };
}

const fileWithPath: PickedProjectFile = {
  name: "Korean.easyimmerse-project",
  source: { kind: "path", path: "/files/Korean.easyimmerse-project" },
};

const asCopy: ProjectImportOptions = {
  target: "copy",
  includes_review_history: false,
};

const fileBytes = {
  kind: "bytes",
  value: new Uint8Array([123, 125]),
  contentType: "application/json",
};

describe("previewPickedProjectFile", () => {
  it("has the server read a file with a path", async () => {
    const { requests, server } = recordingServer();
    await previewPickedProjectFile(fileWithPath, {
      server,
      browserFileRegistry: null,
    });
    expect(requests).toEqual([
      {
        method: "POST",
        path: "/projects/preview-file-local",
        body: {
          kind: "json",
          value: { path: "/files/Korean.easyimmerse-project" },
        },
      },
    ]);
  });

  it("sends the bytes of a file the browser holds as JSON", async () => {
    const { requests, server } = recordingServer();
    const { registry, file } = heldFile();
    await previewPickedProjectFile(file, {
      server,
      browserFileRegistry: registry,
    });
    expect(requests).toEqual([
      { method: "POST", path: "/projects/preview-file", body: fileBytes },
    ]);
  });

  it("fails without a request when the browser no longer holds the file", async () => {
    const { server } = recordingServer();
    const { file } = heldFile();
    expect(
      await previewPickedProjectFile(file, {
        server,
        browserFileRegistry: createBrowserFileRegistry<File>(),
      }),
    ).toMatchObject({ error: { code: "browserFileGone" } });
  });
});

describe("importPickedProjectFile", () => {
  it("has the server read a file with a path, with the options beside it", async () => {
    const { requests, server } = recordingServer();
    await importPickedProjectFile(
      { file: fileWithPath, options: asCopy },
      { server, browserFileRegistry: null },
    );
    expect(requests).toEqual([
      {
        method: "POST",
        path: "/projects/import-local",
        body: {
          kind: "json",
          value: {
            path: "/files/Korean.easyimmerse-project",
            options: asCopy,
          },
        },
      },
    ]);
  });

  it("sends the bytes of a file the browser holds, with the options in the query", async () => {
    const { requests, server } = recordingServer();
    const { registry, file } = heldFile();
    await importPickedProjectFile(
      { file, options: asCopy },
      { server, browserFileRegistry: registry },
    );
    expect(requests).toEqual([
      {
        method: "POST",
        path: "/projects/import",
        query: { target: "copy", includes_review_history: "false" },
        body: fileBytes,
      },
    ]);
  });

  it("fails without a request when the browser no longer holds the file", async () => {
    const { server } = recordingServer();
    const { file } = heldFile();
    expect(
      await importPickedProjectFile(
        { file, options: asCopy },
        { server, browserFileRegistry: createBrowserFileRegistry<File>() },
      ),
    ).toMatchObject({ error: { code: "browserFileGone" } });
  });
});
