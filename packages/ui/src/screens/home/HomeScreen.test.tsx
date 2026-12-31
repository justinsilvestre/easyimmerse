import type { BackendClient } from "@easyimmerse/backend";
import { selectRoute } from "@easyimmerse/state";
import type { CurrentPrincipal } from "@easyimmerse/types";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { createFakeBackendClient } from "../../testSupport/createFakeBackendClient.ts";
import {
  fixtureProject,
  fixtureResponses,
} from "../../testSupport/fixtureResponses.ts";
import { renderWithAppStore } from "../../testSupport/renderWithAppStore.tsx";
import { exampleProjectFilePreview } from "./exampleProjectFilePreview.ts";
import { HomeScreen } from "./HomeScreen.tsx";

const offlineClient: BackendClient = {
  send: async () => ({ error: { status: "OFFLINE", message: "No server." } }),
};

afterEach(cleanup);

const learner = {
  kind: "account",
  user: {
    id: "u2",
    email: "someone@example.com",
    role: "library_user",
    created_at_ms: 0,
    email_confirmed_at_ms: null,
    manages_library: false,
  },
} satisfies CurrentPrincipal;

function createManagerClient() {
  return createFakeBackendClient({
    ...fixtureResponses,
    "GET /auth/me": {
      ...learner,
      user: { ...learner.user, manages_library: true },
    },
  });
}

function renderHome(client?: BackendClient) {
  return renderWithAppStore(<HomeScreen />, client);
}

/** Renders the home screen and picks a project file that holds a backup of a project the user still has. */
async function pickProjectFile() {
  const client = createFakeBackendClient({
    ...fixtureResponses,
    "POST /projects/preview-file-local": exampleProjectFilePreview,
    "POST /projects/import-local": {
      project: { ...fixtureProject, id: "p2" },
      imported_rows: 3,
      superseded_rows: 0,
    },
  });
  const { effects, store } = renderHome(client);
  fireEvent.click(
    await screen.findByRole("button", { name: "Import project file" }),
  );
  effects.resolvePickProjectFile({
    name: "Beta.easyimmerse-project",
    source: { kind: "path", path: "/files/Beta.easyimmerse-project" },
  });
  return { client, store };
}

describe("HomeScreen", () => {
  describe("when projects load", () => {
    it("lists each project, most recently opened first", async () => {
      renderHome();
      const list = await screen.findByRole("list", { name: "Projects" });
      expect(
        within(list)
          .getAllByRole("listitem")
          .map((item) => item.textContent?.includes("Alpha")),
      ).toEqual([true, false]);
    });

    it("links each project to its screen", async () => {
      renderHome();
      const link = await screen.findByRole("link", { name: /Beta/ });
      expect(link.getAttribute("href")).toBe("/projects/p2");
    });

    it("opens a project when its card is clicked", async () => {
      const { store } = renderHome();
      fireEvent.click(await screen.findByRole("link", { name: /Beta/ }));
      expect(selectRoute(store.getState())).toEqual({
        screen: "project",
        projectId: "p2",
      });
    });

    it("opens the review of a project whose Review is clicked", async () => {
      const client = createFakeBackendClient({
        ...fixtureResponses,
        "GET /review/counts": {
          projects: [
            { project_id: "p1", due_count: 8, learning_count: 0, new_count: 0 },
          ],
        },
      });
      const { store } = renderHome(client);
      fireEvent.click(await screen.findByRole("link", { name: /^Review/ }));
      expect(selectRoute(store.getState())).toEqual({
        screen: "review",
        projectId: "p1",
      });
    });

    it("opens the new project form when New project is clicked", async () => {
      const { store } = renderHome();
      fireEvent.click(await screen.findByRole("link", { name: "New project" }));
      expect(selectRoute(store.getState())).toEqual({ screen: "newProject" });
    });
  });

  describe("when importing a project file", () => {
    it("asks for a project file when Import project file is clicked", async () => {
      const { effects } = renderHome();
      fireEvent.click(
        await screen.findByRole("button", { name: "Import project file" }),
      );
      expect(effects.calls).toContainEqual({
        type: "pickProjectFile",
        accept: [".easyimmerse-project"],
      });
    });

    it("shows the import as under way until the file is picked", async () => {
      renderHome();
      fireEvent.click(
        await screen.findByRole("button", { name: "Import project file" }),
      );
      expect(
        screen.getByRole("button", { name: "Importing project file…" }),
      ).toHaveProperty("disabled", true);
    });

    it("shows what the picked file holds", async () => {
      await pickProjectFile();
      expect(await screen.findByText("Included (340 reviews)")).toBeDefined();
    });

    it("clears the review history when a separate copy is chosen", async () => {
      await pickProjectFile();
      fireEvent.click(
        await screen.findByRole("radio", { name: "Add a separate copy" }),
      );
      expect(
        screen.getByRole("checkbox", { name: /Include review history/ }),
      ).toHaveProperty("checked", false);
    });

    it("closes the dialog on Cancel", async () => {
      await pickProjectFile();
      fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("sends the options chosen with the file", async () => {
      const { client } = await pickProjectFile();
      fireEvent.click(
        await screen.findByRole("radio", { name: "Add a separate copy" }),
      );
      fireEvent.click(screen.getByRole("button", { name: "Import" }));
      await waitFor(() =>
        expect(client.requests).toContainEqual(
          expect.objectContaining({
            path: "/projects/import-local",
            body: {
              kind: "json",
              value: {
                path: "/files/Beta.easyimmerse-project",
                options: { target: "copy", includes_review_history: false },
              },
            },
          }),
        ),
      );
    });

    it("opens the imported project", async () => {
      const { store } = await pickProjectFile();
      fireEvent.click(await screen.findByRole("button", { name: "Import" }));
      await waitFor(() =>
        expect(selectRoute(store.getState())).toEqual({
          screen: "project",
          projectId: "p2",
        }),
      );
    });
  });

  describe("when no server is configured", () => {
    it("offers to continue offline", async () => {
      const { store } = renderHome(offlineClient);
      fireEvent.click(
        await screen.findByRole("link", { name: "Continue offline" }),
      );
      expect(selectRoute(store.getState())).toEqual({ screen: "offline" });
    });
  });

  it("tells that the projects are loading until they arrive", () => {
    renderHome();
    expect(
      screen.getByRole("status", { name: "Loading projects" }),
    ).toBeDefined();
  });

  it("shows the card about backing up above the projects once a flashcard is kept only on this computer", async () => {
    const client = createFakeBackendClient({
      ...fixtureResponses,
      "GET /projects": {
        projects: [{ ...fixtureProject, flashcard_count: 1 }],
      },
    });
    renderWithAppStore(<HomeScreen />, client, {
      server: {
        serverUrl: "http://127.0.0.1:1",
        token: "t",
        bundledIn: "desktop",
      },
    });
    const card = await screen.findByRole("region", {
      name: "Saved only on this computer",
    });
    const title = screen.getByRole("heading", { name: "Projects" });
    expect(
      card.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  describe("for someone who manages the library", () => {
    it("opens the library when Browse the library is clicked", async () => {
      const { store } = renderHome(createManagerClient());
      fireEvent.click(
        await screen.findByRole("link", { name: "Browse the library" }),
      );
      expect(selectRoute(store.getState())).toEqual({ screen: "library" });
    });

    it("shows the library above the projects", async () => {
      renderHome(createManagerClient());
      const library = await screen.findByRole("region", { name: "Library" });
      const projects = await screen.findByRole("list", { name: "Projects" });
      expect(
        library.compareDocumentPosition(projects) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it("opens library management when Manage library is clicked", async () => {
      const { store } = renderHome(createManagerClient());
      fireEvent.click(
        await screen.findByRole("link", { name: "Manage library" }),
      );
      expect(selectRoute(store.getState())).toEqual({
        screen: "libraryManage",
      });
    });
  });

  it("shows no library section to someone who cannot manage the library", async () => {
    renderHome(
      createFakeBackendClient({ ...fixtureResponses, "GET /auth/me": learner }),
    );
    await screen.findByRole("list", { name: "Projects" });
    expect(screen.queryByRole("region", { name: "Library" })).toBeNull();
  });
});
