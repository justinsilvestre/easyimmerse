import { cleanup, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithAppStore } from "../../testSupport/renderWithAppStore.tsx";
import { ProjectExportDialog } from "./ProjectExportDialog.tsx";

afterEach(cleanup);

function renderDialog(
  props: Partial<Parameters<typeof ProjectExportDialog>[0]> = {},
) {
  const calls: string[] = [];
  renderWithAppStore(
    <ProjectExportDialog
      purpose="backup"
      onPurposeChange={(purpose) => calls.push(`purpose ${purpose}`)}
      onExport={() => calls.push("export")}
      onClose={() => calls.push("close")}
      {...props}
    />,
  );
  return calls;
}

const descriptionOf = (name: string) => {
  const hintId = screen
    .getByRole("radio", { name })
    .getAttribute("aria-describedby");
  return document.getElementById(hintId ?? "")?.textContent;
};

describe("ProjectExportDialog", () => {
  it("shows the chosen purpose", () => {
    renderDialog({ purpose: "share" });
    expect(
      screen.getByRole("radio", { name: "Share with someone" }),
    ).toHaveProperty("checked", true);
  });

  it("says that a backup includes the review history", () => {
    renderDialog();
    expect(descriptionOf("Back up my project")).toContain(
      "Includes your review history.",
    );
  });

  it("says that a file to share leaves out the review history", () => {
    renderDialog();
    expect(descriptionOf("Share with someone")).toContain(
      "Leaves out your review history",
    );
  });

  it("says that media files are not included", () => {
    renderDialog();
    expect(
      screen.getByText(/the file doesn't include your media files/),
    ).toBeDefined();
  });

  it("chooses to share", () => {
    const calls = renderDialog();
    fireEvent.click(screen.getByRole("radio", { name: "Share with someone" }));
    expect(calls).toEqual(["purpose share"]);
  });

  it("exports when Export is pressed", () => {
    const calls = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(calls).toEqual(["export"]);
  });

  it("closes on Cancel", () => {
    const calls = renderDialog();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(calls).toEqual(["close"]);
  });
});
