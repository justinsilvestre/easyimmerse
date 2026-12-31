import type { ProjectFilePreview } from "@easyimmerse/types";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithAppStore } from "../../testSupport/renderWithAppStore.tsx";
import { exampleProjectFilePreview } from "./exampleProjectFilePreview.ts";
import { ProjectImportDialog } from "./ProjectImportDialog.tsx";

afterEach(cleanup);

function renderDialog(
  preview: Partial<ProjectFilePreview> = {},
  props: Partial<Parameters<typeof ProjectImportDialog>[0]> = {},
) {
  const calls: string[] = [];
  renderWithAppStore(
    <ProjectImportDialog
      preview={{ ...exampleProjectFilePreview, ...preview }}
      options={{ target: "original", includes_review_history: true }}
      isBusy={false}
      onTargetChange={(target) => calls.push(`target ${target}`)}
      onReviewHistoryChange={(includes) => calls.push(`history ${includes}`)}
      onImport={() => calls.push("import")}
      onClose={() => calls.push("close")}
      {...props}
    />,
  );
  return calls;
}

const asCopy = {
  options: { target: "copy", includes_review_history: false },
} as const;

const sharedFile = {
  purpose: "share",
  standing: "unknown",
  review_count: 0,
  has_review_history: false,
} as const;

/** The text beside the given term in the summary of the file. */
const factOf = (term: string) =>
  screen.getByText(term, { selector: "dt" }).nextElementSibling?.textContent;

const optionLabels = () =>
  screen
    .queryAllByRole("radio")
    .map((radio) => radio.closest("label")?.querySelector("[id]")?.textContent);

const historyBox = () =>
  screen.queryByRole("checkbox", { name: /Include review history/ });

describe("ProjectImportDialog", () => {
  describe("when it tells what the file holds", () => {
    it("names the project", () => {
      renderDialog();
      expect(factOf("Project")).toBe("German");
    });

    it("tells when the file was exported", () => {
      renderDialog();
      expect(factOf("Exported")).toMatch(/^Dec 30, 2026, 6:05\sPM$/);
    });

    it("counts the flashcards", () => {
      renderDialog();
      expect(factOf("Flashcards")).toBe("62");
    });

    it("counts the media files", () => {
      renderDialog();
      expect(factOf("Media files")).toBe("5");
    });

    it("counts the reviews in the review history", () => {
      renderDialog();
      expect(factOf("Review history")).toBe("Included (340 reviews)");
    });

    it("tells that a restored project's cards start as new without it", () => {
      renderDialog(
        { standing: "deleted" },
        { options: { target: "original", includes_review_history: false } },
      );
      expect(screen.getByText(/every card starts as new/)).toBeDefined();
    });

    it("tells when the file has no review history", () => {
      renderDialog(sharedFile, asCopy);
      expect(factOf("Review history")).toBe("Not included");
    });
  });

  it("offers to update a project that is still there", () => {
    renderDialog();
    expect(optionLabels()).toEqual([
      "Update my project",
      "Add a separate copy",
    ]);
  });

  it("offers to restore a deleted project", () => {
    renderDialog({ standing: "deleted" });
    expect(optionLabels()).toEqual([
      "Restore my project",
      "Add a separate copy",
    ]);
  });

  it("asks whether a project it does not know is one's own", () => {
    renderDialog({ standing: "unknown" });
    expect(optionLabels()).toEqual([
      "This is my project",
      "Add a separate copy",
    ]);
  });

  it("says that it cannot tell whose an unknown project is", () => {
    renderDialog({ standing: "unknown" });
    expect(screen.getByText(/can't tell whose project this is/)).toBeDefined();
  });

  it("chooses a separate copy", () => {
    const calls = renderDialog();
    fireEvent.click(screen.getByRole("radio", { name: "Add a separate copy" }));
    expect(calls).toEqual(["target copy"]);
  });

  it("offers no choice for the project of another account", () => {
    renderDialog({ standing: "of_another_account" }, asCopy);
    expect(optionLabels()).toEqual([]);
  });

  it("says why the project of another account can only be copied", () => {
    renderDialog({ standing: "of_another_account" }, asCopy);
    expect(
      screen.getByText(/belongs to another account on this server/),
    ).toBeDefined();
  });

  it("offers no choice for a shared file", () => {
    renderDialog(sharedFile, asCopy);
    expect(optionLabels()).toEqual([]);
  });

  it("says that a shared file will be added as a new project", () => {
    renderDialog(sharedFile, asCopy);
    expect(screen.getByText(/will be added as a new project/)).toBeDefined();
  });

  it("offers no review history when the file has none", () => {
    renderDialog(sharedFile, asCopy);
    expect(historyBox()).toBeNull();
  });

  it("leaves the review history out when its box is cleared", () => {
    const calls = renderDialog();
    fireEvent.click(historyBox() as HTMLElement);
    expect(calls).toEqual(["history false"]);
  });

  it("says that the reviews already here are kept when updating without the review history", () => {
    renderDialog(
      {},
      { options: { target: "original", includes_review_history: false } },
    );
    expect(
      screen.getByText(/the reviews already in your project are kept/),
    ).toBeDefined();
  });

  it("says that the cards of a copy without the review history start as new", () => {
    renderDialog({}, asCopy);
    expect(screen.getByText(/every card starts as new/)).toBeDefined();
  });

  it("imports when Import is pressed", () => {
    const calls = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Import" }));
    expect(calls).toEqual(["import"]);
  });

  it("closes on Cancel", () => {
    const calls = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(calls).toEqual(["close"]);
  });

  describe("while the file is being imported", () => {
    it("offers no second import", () => {
      renderDialog({}, { isBusy: true });
      expect(screen.getByRole("button", { name: "Importing…" })).toHaveProperty(
        "disabled",
        true,
      );
    });

    it("offers no way to cancel", () => {
      renderDialog({}, { isBusy: true });
      expect(screen.getByRole("button", { name: "Cancel" })).toHaveProperty(
        "disabled",
        true,
      );
    });

    it("lets no other way to import be chosen", () => {
      renderDialog({}, { isBusy: true });
      expect(
        screen.getByRole("radio", { name: "Add a separate copy" }),
      ).toHaveProperty("disabled", true);
    });

    it("keeps the choice about the review history", () => {
      renderDialog({}, { isBusy: true });
      expect(historyBox()).toHaveProperty("disabled", true);
    });
  });
});
