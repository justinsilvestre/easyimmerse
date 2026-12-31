import { pathOfRoute } from "@easyimmerse/state";
import { FileDown, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { Button, ButtonLink } from "../../components/common/Button.tsx";
import { ScreenLayout } from "../../layout/ScreenLayout.tsx";

/**
 * The project screen's frame: its name, the way back, the project's settings, and the export of the project to a project file.
 * Work is saved as it happens, so there is nothing to save by hand.
 * The sections below the name, such as the media list and the flashcards panel, come in as children.
 */
export function ProjectView({
  projectId,
  name,
  isExportingFile,
  onExportFile,
  children,
}: {
  projectId: string;
  name: string;
  /** Whether the project is being exported to a project file, from the choice of where to save it until it is saved. */
  isExportingFile: boolean;
  onExportFile: () => void;
  children: ReactNode;
}) {
  return (
    <ScreenLayout
      backHref={pathOfRoute({ screen: "home" })}
      backLabel="Projects"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="min-w-0 truncate text-xl font-semibold">{name}</h1>
        <div className="flex flex-wrap items-center gap-1">
          <Button
            variant="subtle"
            disabled={isExportingFile}
            onClick={onExportFile}
          >
            <FileDown className="size-4" aria-hidden />
            {isExportingFile
              ? "Exporting project file…"
              : "Export project file"}
          </Button>
          <ButtonLink
            variant="subtle"
            href={pathOfRoute({ screen: "projectSettings", projectId })}
          >
            <Settings className="size-4" aria-hidden />
            Project settings
          </ButtonLink>
        </div>
      </div>
      {children}
    </ScreenLayout>
  );
}
