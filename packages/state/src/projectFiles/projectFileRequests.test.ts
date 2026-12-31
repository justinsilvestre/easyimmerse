import { describe, expect, it } from "vitest";
import { projectFileName } from "./projectFileRequests.ts";

describe("projectFileName", () => {
  it("names the file after the project", () => {
    expect(projectFileName("Korean")).toBe("Korean.easyimmerse-project");
  });

  it("replaces the characters file systems forbid", () => {
    expect(projectFileName("Deutsch: A1/B1")).toBe(
      "Deutsch_ A1_B1.easyimmerse-project",
    );
  });

  it("falls back to a generic name for a project whose name is not known", () => {
    expect(projectFileName(null)).toBe("project.easyimmerse-project");
  });
});
