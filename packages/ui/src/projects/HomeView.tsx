import type { Project, ReviewCounts } from "@easyimmerse/types";
import { BookOpen, FileUp, FolderOpen, Plus } from "lucide-react";
import { Button } from "../components/Button.tsx";
import { EmptyState } from "../components/EmptyState.tsx";
import { HelpLink } from "../components/HelpLink.tsx";
import { ScreenLayout } from "../components/ScreenLayout.tsx";
import { LoadingStatus } from "../components/Skeleton.tsx";
import { ProjectCard, ProjectCardSkeleton } from "./ProjectCard.tsx";

/** How the project list is coming along: `offline` means no server answers, so only local work can continue. */
export type ProjectListStatus = "loading" | "ready" | "failed" | "offline";

/** The home screen: the recent projects, most recently opened first, the way to a new one, and the import of a project file. */
export function HomeView({
  status,
  projects,
  reviewCounts,
  isImportingFile,
  onOpenProject,
  onReviewProject,
  onCreateProject,
  onImportFile,
  onContinueOffline,
  onOpenDictionaries,
}: {
  status: ProjectListStatus;
  projects: readonly Project[];
  /** What waits in each project's review today. A project left out shows no way to review it. */
  reviewCounts: readonly ReviewCounts[];
  /** Whether a project file is being imported, from the choice of the file until the project opens. */
  isImportingFile: boolean;
  onOpenProject: (projectId: string) => void;
  /** Opens a project's review directly, without its screen. */
  onReviewProject: (projectId: string) => void;
  onCreateProject: () => void;
  onImportFile: () => void;
  onContinueOffline: () => void;
  onOpenDictionaries: () => void;
}) {
  return (
    <ScreenLayout
      headerActions={
        <>
          <Button
            variant="subtle"
            aria-label="Dictionaries"
            onClick={onOpenDictionaries}
          >
            <BookOpen className="size-4" aria-hidden />
            <span className="hidden sm:inline">Dictionaries</span>
          </Button>
          <HelpLink />
        </>
      }
    >
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">Projects</h1>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {status === "ready" && (
            <Button
              variant="subtle"
              disabled={isImportingFile}
              onClick={onImportFile}
            >
              <FileUp className="size-4" aria-hidden />
              {isImportingFile
                ? "Importing project file…"
                : "Import project file"}
            </Button>
          )}
          {projects.length > 0 && (
            <Button variant="primary" onClick={onCreateProject}>
              <Plus className="size-4" aria-hidden />
              New project
            </Button>
          )}
        </div>
      </div>
      <Projects
        status={status}
        projects={projects}
        reviewCounts={reviewCounts}
        onOpenProject={onOpenProject}
        onReviewProject={onReviewProject}
        onCreateProject={onCreateProject}
        onContinueOffline={onContinueOffline}
      />
    </ScreenLayout>
  );
}

function Projects({
  status,
  projects,
  reviewCounts,
  onOpenProject,
  onReviewProject,
  onCreateProject,
  onContinueOffline,
}: {
  status: ProjectListStatus;
  projects: readonly Project[];
  reviewCounts: readonly ReviewCounts[];
  onOpenProject: (projectId: string) => void;
  onReviewProject: (projectId: string) => void;
  onCreateProject: () => void;
  onContinueOffline: () => void;
}) {
  switch (status) {
    case "loading":
      return (
        <LoadingStatus label="Loading projects" className="flex flex-col gap-2">
          <ProjectCardSkeleton />
          <ProjectCardSkeleton />
          <ProjectCardSkeleton />
        </LoadingStatus>
      );
    case "failed":
      return <p role="alert">Could not load the projects.</p>;
    case "offline":
      return (
        <EmptyState
          title="No server to load projects from"
          description="You can keep working with the files on this device."
          actions={
            <Button onClick={onContinueOffline}>Continue offline</Button>
          }
        />
      );
    case "ready":
      if (projects.length === 0)
        return (
          <EmptyState
            icon={<FolderOpen className="size-8" />}
            title="No projects yet"
            description="A project collects the media you learn from, in one language, and the flashcards you make from it."
            actions={
              <Button variant="primary" onClick={onCreateProject}>
                <Plus className="size-4" aria-hidden />
                Create a project
              </Button>
            }
          />
        );
      return (
        <ul aria-label="Projects" className="flex flex-col gap-2">
          {projects.map((project) => (
            <li key={project.id}>
              <ProjectCard
                project={project}
                review={
                  reviewCounts.find(
                    ({ project_id }) => project_id === project.id,
                  ) ?? null
                }
                onOpen={onOpenProject}
                onReview={onReviewProject}
              />
            </li>
          ))}
        </ul>
      );
  }
}
