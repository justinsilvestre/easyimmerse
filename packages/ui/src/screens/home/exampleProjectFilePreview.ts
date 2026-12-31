import type { ProjectFilePreview } from "@easyimmerse/types";

/** What a backup of a project the user still has holds, for stories and tests. */
export const exampleProjectFilePreview: ProjectFilePreview = {
  project_name: "German",
  purpose: "backup",
  exported_at_ms: new Date(2026, 11, 30, 18, 5).getTime(),
  media_file_count: 5,
  flashcard_count: 62,
  review_count: 340,
  has_review_history: true,
  standing: "present",
};
