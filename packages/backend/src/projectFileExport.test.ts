import { describe, expect, it } from "vitest";
import type { BackendRequest } from "./backendClient.ts";
import { exportProjectFile } from "./projectFileExport.ts";
import type { ServerFetch } from "./serverFetch.ts";

const fileResponse = () =>
  new Response(new Uint8Array([123, 125]), {
    headers: {
      "content-disposition": `attachment; filename="Korean.easyimmerse-project"; filename*=UTF-8''%ED%95%9C.easyimmerse-project`,
    },
  });

/** A server fetch that records each call and answers with the response given. */
function createRecordingFetch(respond: () => Response) {
  const calls: { path: string; init?: RequestInit }[] = [];
  const serverFetch: ServerFetch = async (path, init) => {
    calls.push({ path, init });
    return respond();
  };
  return { calls, serverFetch };
}

const unusedServer = async (): Promise<never> => {
  throw new Error("No JSON request is expected.");
};

function download(respond: () => Response = fileResponse) {
  const { calls, serverFetch } = createRecordingFetch(respond);
  const exported = exportProjectFile(
    { projectId: "p1", purpose: "backup", savePath: null, staged: false },
    { server: unusedServer, serverFetch },
  );
  return { calls, exported };
}

/** Exports to a save path through a server that records its requests and answers that it saved the file there. */
async function save() {
  const requests: BackendRequest[] = [];
  const exported = await exportProjectFile(
    {
      projectId: "p1",
      purpose: "share",
      savePath: "/files/Korean.easyimmerse-project",
      staged: false,
    },
    {
      server: async (request) => {
        requests.push(request);
        return {
          data: { path: "/files/Korean.easyimmerse-project", through_seq: 9 },
        };
      },
      serverFetch: null,
    },
  );
  return { requests, exported };
}

describe("exportProjectFile", () => {
  it("asks the server for the file's bytes when there is no save path", async () => {
    const { calls, exported } = download();
    await exported;
    expect(calls[0]).toMatchObject({
      path: "/projects/p1/export",
      init: {
        method: "POST",
        body: JSON.stringify({
          purpose: "backup",
          save_path: null,
          staged: false,
        }),
      },
    });
  });

  it("hands back the file's bytes, named by the server", async () => {
    expect(await download().exported).toEqual({
      data: {
        kind: "downloaded",
        fileName: "한.easyimmerse-project",
        bytes: new Uint8Array([123, 125]),
      },
    });
  });

  it("fails as the server says when it refuses the export", async () => {
    const { exported } = download(() =>
      Response.json(
        { code: "not_found", message: "no such project" },
        { status: 404 },
      ),
    );
    expect(await exported).toEqual({
      error: { status: 404, code: "not_found", message: "no such project" },
    });
  });

  it("needs a server to download from", async () => {
    const exported = await exportProjectFile(
      { projectId: "p1", purpose: "backup", savePath: null, staged: false },
      { server: unusedServer, serverFetch: null },
    );
    expect(exported).toMatchObject({ error: { status: "OFFLINE" } });
  });

  it("asks the server to write the file at the save path", async () => {
    const { requests } = await save();
    expect(requests).toEqual([
      {
        method: "POST",
        path: "/projects/p1/export",
        body: {
          kind: "json",
          value: {
            purpose: "share",
            save_path: "/files/Korean.easyimmerse-project",
            staged: false,
          },
        },
      },
    ]);
  });

  it("tells where the server wrote the file, and up to which change", async () => {
    const { exported } = await save();
    expect(exported).toEqual({
      data: {
        kind: "saved",
        path: "/files/Korean.easyimmerse-project",
        through_seq: 9,
      },
    });
  });
});
