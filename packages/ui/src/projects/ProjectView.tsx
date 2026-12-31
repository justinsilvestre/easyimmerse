import { FileDown, Settings } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../components/Button.tsx";
import { ScreenLayout } from "../components/ScreenLayout.tsx";

/**
 * The project screen's frame: its name, the way back, the project's settings, and the export of the project to a project file.
 * Work is saved as it happens, so there is nothing to save by hand.
 * The sections below the name, such as the media list and the flashcards panel, come in as children.
 */
export function ProjectView({
  name,
  isExportingFile,
  onBack,
  onEditSettings,
  onExportFile,
  children,
}: {
  name: string;
  /** Whether the project is being exported to a project file, from the choice of where to save it until it is saved. */
  isExportingFile: boolean;
  onBack: () => void;
  onEditSettings: () => void;
  onExportFile: () => void;
  children: ReactNode;
}) {
  return (
    <ScreenLayout onBack={onBack} backLabel="Projects">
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
          <Button variant="subtle" onClick={onEditSettings}>
            <Settings className="size-4" aria-hidden />
            Project settings
          </Button>
        </div>
      </div>
      {children}
    </ScreenLayout>
  );
}
