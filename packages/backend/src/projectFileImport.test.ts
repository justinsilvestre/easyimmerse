import { createBrowserFileRegistry } from "@easyimmerse/state";
import { describe, expect, it } from "vitest";
import type { BackendRequest } from "./backendClient.ts";
import { importPickedProjectFile } from "./projectFileImport.ts";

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

describe("importPickedProjectFile", () => {
  it("has the server read a file with a path", async () => {
    const { requests, server } = recordingServer();
    await importPickedProjectFile(
      {
        name: "Korean.easyimmerse-project",
        source: { kind: "path", path: "/files/Korean.easyimmerse-project" },
      },
      { server, browserFileRegistry: null },
    );
    expect(requests).toEqual([
      {
        method: "POST",
        path: "/projects/import-local",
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
    await importPickedProjectFile(file, {
      server,
      browserFileRegistry: registry,
    });
    expect(requests).toEqual([
      {
        method: "POST",
        path: "/projects/import",
        body: {
          kind: "bytes",
          value: new Uint8Array([123, 125]),
          contentType: "application/json",
        },
      },
    ]);
  });

  it("fails without a request when the browser no longer holds the file", async () => {
    const { server } = recordingServer();
    const { file } = heldFile();
    expect(
      await importPickedProjectFile(file, {
        server,
        browserFileRegistry: createBrowserFileRegistry<File>(),
      }),
    ).toMatchObject({ error: { code: "browserFileGone" } });
  });
});
