import type { ProjectFilePreview } from "@easyimmerse/types";

/** A preview, for tests, of a backup of a project the user still has. */
export const exampleProjectFilePreview: ProjectFilePreview = {
  project_name: "Korean",
  purpose: "backup",
  exported_at_ms: new Date(2026, 11, 30, 18, 5).getTime(),
  media_file_count: 5,
  flashcard_count: 62,
  review_count: 340,
  has_review_history: true,
  standing: "present",
};
