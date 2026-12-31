import type { BackendRequest } from "@easyimmerse/backend";
import {
  actions,
  createBrowserFileRegistry,
  selectCurrentMediaFileId,
  selectRoute,
} from "@easyimmerse/state";
import type {
  ImportStepRequest,
  InstalledPlugin,
  MediaFile,
  MediaSourceJob,
  PluginForm,
} from "@easyimmerse/types";
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  createFakeBackendClient,
  type FakeResponse,
} from "../../testSupport/createFakeBackendClient.ts";
import {
  fixtureMediaFiles,
  fixtureMediaSourcePlugin,
  fixtureResponses,
} from "../../testSupport/fixtureResponses.ts";
import {
  directPlaybackRoutes,
  fakeServer,
} from "../../testSupport/mediaFixtureResponses.ts";
import { renderWithAppStore } from "../../testSupport/renderWithAppStore.tsx";
import { exampleShortBook } from "../reader/exampleDocuments.ts";
import { exampleRunningJob } from "./exampleMediaSourceJob.ts";
import { ProjectScreen } from "./ProjectScreen.tsx";

afterEach(cleanup);

function renderProject() {
  const client = createFakeBackendClient(
    {
      ...fixtureResponses,
      "GET /dictionaries": { dictionaries: [] },
      "POST /projects/p1/media": {
        ...fixtureMediaFiles.media_files[0],
        was_already_in_project: false,
      },
      "DELETE /projects/p1/media/m2": undefined,
    },
    directPlaybackRoutes,
  );
  const rendered = renderWithAppStore(
    <ProjectScreen projectId="p1" />,
    client,
    { server: fakeServer },
  );
  act(() =>
    rendered.store.dispatch(
      actions.navigated({ type: "openProject", projectId: "p1" }),
    ),
  );
  return { ...rendered, client };
}

const pathsOf = (requests: BackendRequest[], method: string) =>
  requests
    .filter((request) => request.method === method)
    .map((request) => request.path);

describe("ProjectScreen", () => {
  it("links back to the projects while the project loads", () => {
    renderWithAppStore(
      <ProjectScreen projectId="p1" />,
      createFakeBackendClient({
        ...fixtureResponses,
        "GET /projects/p1": () => new Promise(() => undefined),
      }),
    );
    expect(
      screen.getByRole("link", { name: "Projects" }).getAttribute("href"),
    ).toBe("/");
  });

  it("shows the project's name", async () => {
    renderProject();
    expect(await screen.findByRole("heading", { name: "Alpha" })).toBeDefined();
  });

  describe("when Export project file is clicked", () => {
    async function openExport() {
      const { effects } = renderProject();
      fireEvent.click(
        await screen.findByRole("button", { name: "Export project file" }),
      );
      return effects;
    }

    it("offers a backup first", async () => {
      await openExport();
      expect(
        screen.getByRole("radio", { name: "Back up my project" }),
      ).toHaveProperty("checked", true);
    });

    it("chooses to share the project", async () => {
      await openExport();
      fireEvent.click(
        screen.getByRole("radio", { name: "Share with someone" }),
      );
      expect(
        screen.getByRole("radio", { name: "Share with someone" }),
      ).toHaveProperty("checked", true);
    });

    it("closes the dialog on Cancel", async () => {
      await openExport();
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("asks where to save a file named after the project on Export", async () => {
      const effects = await openExport();
      fireEvent.click(screen.getByRole("button", { name: "Export" }));
      expect(effects.calls).toContainEqual({
        type: "pickSavePath",
        suggestedFileName: "Alpha.easyimmerse-project",
      });
    });

    it("shows the export as under way until the file is saved", async () => {
      await openExport();
      fireEvent.click(screen.getByRole("button", { name: "Export" }));
      expect(
        screen.getByRole("button", { name: "Exporting project file…" }),
      ).toHaveProperty("disabled", true);
    });
  });

  it("offers to set up dictionaries when none covers the project's languages", async () => {
    renderProject();
    expect(
      await screen.findByRole("link", { name: "Set up dictionaries" }),
    ).toBeDefined();
  });

  it("lists the project's media files", async () => {
    renderProject();
    expect(
      await screen.findByRole("link", { name: "Audio interview.mp3" }),
    ).toBeDefined();
  });

  it("narrows the media list to one kind of file from its heading menu", async () => {
    renderProject();
    await screen.findByRole("link", { name: "Audio interview.mp3" });
    fireEvent.click(screen.getByRole("button", { name: "Media" }));
    fireEvent.click(
      screen.getByRole("menuitemcheckbox", { name: "Audio (1)" }),
    );
    expect(
      screen.queryByRole("link", { name: "Video episode.mkv" }),
    ).toBeNull();
  });

  it("opens a media file when it is clicked", async () => {
    const { store } = renderProject();
    fireEvent.click(
      await screen.findByRole("link", { name: "Video episode.mkv" }),
    );
    expect(selectCurrentMediaFileId(store.getState())).toBe("m1");
  });

  it("shows the media screen while a media file is open", async () => {
    const { store } = renderProject();
    await screen.findByRole("heading", { name: "Alpha" });
    act(() => store.dispatch(actions.openMediaFileRequested("p1", "m1")));
    expect(
      await screen.findByRole("heading", { name: "episode.mkv" }),
    ).toBeDefined();
  });

  it("shows the reader while an ebook is open", async () => {
    const book: MediaFile = {
      id: "b1",
      project_id: "p1",
      name: "sample.epub",
      source: { kind: "path", path: "/books/sample.epub" },
      created_at_ms: 0,
      track_selection_json: null,
      origin: null,
      translation_media_file_id: null,
      is_upload_chosen: false,
      has_stored_copy: false,
    };
    const client = createFakeBackendClient({
      ...fixtureResponses,
      "GET /projects/p1/media": { media_files: [book] },
      "POST /documents/parse-local": exampleShortBook,
    });
    const { store } = renderWithAppStore(
      <ProjectScreen projectId="p1" />,
      client,
    );
    await screen.findByRole("heading", { name: "Alpha" });
    act(() => {
      store.dispatch(actions.preferencesLoaded({}));
      store.dispatch(actions.openMediaFileRequested("p1", "b1"));
    });
    expect(
      await screen.findByRole("heading", { name: "Sample Book" }),
    ).toBeDefined();
  });

  it("removes a media file through its menu", async () => {
    const { client } = renderProject();
    fireEvent.click(
      await screen.findByRole("button", { name: "Actions for interview.mp3" }),
    );
    fireEvent.click(
      screen.getByRole("menuitem", { name: "Remove from project" }),
    );
    await waitFor(() =>
      expect(pathsOf(client.requests, "DELETE")).toContain(
        "/projects/p1/media/m2",
      ),
    );
  });

  it("sends a picked media file to the project and opens it", async () => {
    const { effects, store } = renderProject();
    await screen.findByRole("link", { name: "Video episode.mkv" });
    fireEvent.click(screen.getByRole("button", { name: "Add media" }));
    act(() =>
      effects.resolvePickMediaFile({
        name: "pilot.mkv",
        source: { kind: "path", path: "/videos/pilot.mkv" },
      }),
    );
    await waitFor(() =>
      expect(selectCurrentMediaFileId(store.getState())).toBe("m1"),
    );
  });

  it("opens the library when From the library is clicked", async () => {
    const { store } = renderProject();
    fireEvent.click(
      await screen.findByRole("link", { name: "From the library" }),
    );
    expect(selectRoute(store.getState())).toEqual({ screen: "library" });
  });

  it("offers no import button while no media-source plugin is installed", async () => {
    renderProject();
    await screen.findByRole("button", { name: "Add media" });
    expect(screen.queryByRole("button", { name: /Add with/ })).toBeNull();
  });

  it("labels a media-source plugin's button with its title when it names no label", async () => {
    renderImport({}, [{ ...fixtureMediaSourcePlugin, import_label: null }]);
    expect(
      await screen.findByRole("button", { name: "Example plugin" }),
    ).toBeDefined();
  });

  const urlForm: PluginForm = {
    title: "Add with Example plugin",
    description: null,
    fields: [
      {
        id: "url",
        label: "URL or video ID",
        hint: null,
        control: { kind: "text", value: "", placeholder: null },
      },
    ],
    actions: [{ id: "look-up", label: "Look up", style: "primary" }],
  };

  const subtitlesForm: PluginForm = {
    ...urlForm,
    fields: [
      {
        id: "subtitles",
        label: "Subtitles",
        hint: null,
        control: {
          kind: "choose-many",
          options: [{ id: "en", label: "English (automatic)", hint: null }],
          chosen: ["en"],
        },
      },
    ],
    actions: [{ id: "add", label: "Add", style: "primary" }],
  };

  /**
   * Renders the project with a fake media-source plugin whose import interface asks for a URL,
   * then for subtitles, and then starts a fetch that the job route reports as `polled`.
   */
  function renderImport(
    polled: Partial<MediaSourceJob> = {},
    plugins: InstalledPlugin[] = [fixtureMediaSourcePlugin],
    responses: Record<string, FakeResponse> = {},
  ) {
    const job = {
      ...exampleRunningJob,
      id: "j1",
      locator: "https://videos.example.com/abc",
    };
    const client = createFakeBackendClient(
      {
        ...fixtureResponses,
        "GET /dictionaries": { dictionaries: [] },
        "GET /plugins": { plugins },
        "POST /projects/p1/media/import-form": urlForm,
        "POST /projects/p1/media/import-step": (request: BackendRequest) =>
          stepRequestOf(request).action === "look-up"
            ? { kind: "form", form: subtitlesForm }
            : { kind: "job", job },
        "GET /projects/p1/media/from-source/j1": { ...job, ...polled },
        ...responses,
      },
      directPlaybackRoutes,
    );
    const rendered = renderWithAppStore(
      <ProjectScreen projectId="p1" />,
      client,
      { server: fakeServer },
    );
    act(() =>
      rendered.store.dispatch(
        actions.navigated({ type: "openProject", projectId: "p1" }),
      ),
    );
    return { ...rendered, client };
  }

  const stepRequestOf = (request: BackendRequest) =>
    (request.body as { value: ImportStepRequest }).value;

  /** Goes through the fake plugin's forms up to the start of the fetch. */
  async function startImport() {
    fireEvent.click(
      await screen.findByRole("button", { name: "Add with Example plugin" }),
    );
    fireEvent.change(await screen.findByLabelText("URL or video ID"), {
      target: { value: "https://videos.example.com/abc" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Look up" }));
    fireEvent.click(await screen.findByRole("button", { name: "Add" }));
  }

  /** Imports media through the fake plugin, with a fetch that ends as `finished` says, and waits for the file to open. */
  async function importMedia(finished: Partial<MediaSourceJob> = {}) {
    const rendered = renderImport({
      status: "done",
      media_file: fixtureMediaFiles.media_files[0],
      ...finished,
    });
    await startImport();
    await waitFor(() =>
      expect(selectCurrentMediaFileId(rendered.store.getState())).toBe("m1"),
    );
    return rendered;
  }

  it("sends each form's input with the pressed action to the plugin", async () => {
    const { client } = await importMedia();
    const steps = client.requests
      .filter(({ path }) => path === "/projects/p1/media/import-step")
      .map(stepRequestOf);
    expect(steps).toEqual([
      {
        plugin: "example-plugin",
        action: "look-up",
        input: [{ field: "url", values: ["https://videos.example.com/abc"] }],
      },
      {
        plugin: "example-plugin",
        action: "add",
        input: [{ field: "subtitles", values: ["en"] }],
      },
    ]);
  });

  it("shows the fetch's progress while it runs", async () => {
    renderImport();
    await startImport();
    await waitFor(() =>
      expect(
        within(screen.getByRole("dialog")).getByRole("status").textContent,
      ).toContain("downloading the video and subtitles"),
    );
  });

  /** Starts a fetch, waits for its progress in the dialog, and goes to the home screen. */
  async function leaveRunningImport() {
    const rendered = renderImport();
    await startImport();
    await waitFor(() =>
      expect(
        within(screen.getByRole("dialog")).getByRole("status").textContent,
      ).toContain("downloading the video and subtitles"),
    );
    act(() => rendered.store.dispatch(actions.navigated({ type: "goHome" })));
    return rendered;
  }

  it("tells of a running fetch in the footer once the project is left", async () => {
    await leaveRunningImport();
    expect(
      screen.getByRole("button", {
        name: /downloading the video and subtitles/,
      }),
    ).toBeDefined();
  });

  it("shows the fetch's progress again when its footer activity is opened", async () => {
    await leaveRunningImport();
    fireEvent.click(
      screen.getByRole("button", {
        name: /downloading the video and subtitles/,
      }),
    );
    expect(
      within(screen.getByRole("dialog")).getByRole("progressbar", {
        name: "Fetch progress",
      }),
    ).toBeDefined();
  });

  it("starts one import when its action is pressed again before the fetch shows", async () => {
    const { client } = renderImport({}, undefined, {
      "GET /projects/p1/media/from-source/j1": () => new Promise(() => {}),
    });
    await startImport();
    await waitFor(() =>
      expect(pathsOf(client.requests, "GET")).toContain(
        "/projects/p1/media/from-source/j1",
      ),
    );
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(
      pathsOf(client.requests, "POST").filter(
        (path) => path === "/projects/p1/media/import-step",
      ),
    ).toHaveLength(2);
  });

  it("marks a file the browser no longer holds with the reason", async () => {
    renderWithAppStore(
      <ProjectScreen projectId="p1" />,
      createFakeBackendClient({
        ...fixtureResponses,
        "GET /dictionaries": { dictionaries: [] },
      }),
      { browserFileRegistry: createBrowserFileRegistry() },
    );
    expect(
      await screen.findByText(
        "This file is no longer open in the browser. Add it again to play it.",
      ),
    ).toBeDefined();
  });

  it("marks a file the server reports missing with the reason", async () => {
    renderWithAppStore(
      <ProjectScreen projectId="p1" />,
      createFakeBackendClient({
        ...fixtureResponses,
        "GET /dictionaries": { dictionaries: [] },
        "GET /projects/p1/media/availability": {
          media_files: [{ media_id: "m1", availability: "missing" }],
        },
      }),
    );
    expect(
      await screen.findByRole("link", {
        name: "Video episode.mkv",
        description:
          "This file was not found at its path. It may have been moved or deleted.",
      }),
    ).toBeDefined();
  });

  it("opens the project's settings", async () => {
    const { store } = renderProject();
    await screen.findByRole("heading", { name: "Alpha" });
    fireEvent.click(screen.getByRole("link", { name: "Project settings" }));
    expect(selectRoute(store.getState())).toEqual({
      screen: "projectSettings",
      projectId: "p1",
    });
  });
});
