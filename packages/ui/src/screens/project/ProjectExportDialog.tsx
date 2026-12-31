import type { ProjectFilePurpose } from "@easyimmerse/types";
import { useId } from "react";
import { Button } from "../../components/common/Button.tsx";
import { ModalDialog } from "../../components/common/ModalDialog.tsx";
import { RadioOption } from "../../components/common/RadioOption.tsx";

/** Asks what an exported project file is for, a backup or a file to share, telling what each holds and what importing it does. */
export function ProjectExportDialog({
  purpose,
  onPurposeChange,
  onExport,
  onClose,
}: {
  purpose: ProjectFilePurpose;
  onPurposeChange: (purpose: ProjectFilePurpose) => void;
  onExport: () => void;
  onClose: () => void;
}) {
  const groupName = useId();
  return (
    <ModalDialog
      title="Export project file"
      onCancel={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={onExport}>
            Export
          </Button>
        </>
      }
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="pb-2 text-sm font-medium">
          What is this file for?
        </legend>
        <RadioOption
          label="Back up my project"
          groupName={groupName}
          checked={purpose === "backup"}
          onSelect={() => onPurposeChange("backup")}
        >
          <strong>Includes your review history.</strong> Importing the file
          restores this project, or updates it if you still have it. The project
          counts as backed up until you next change it.
        </RadioOption>
        <RadioOption
          label="Share with someone"
          groupName={groupName}
          checked={purpose === "share"}
          onSelect={() => onPurposeChange("share")}
        >
          <strong>Leaves out your review history</strong>, so every card starts
          as new for them. Importing the file adds a separate copy of the
          project. This file doesn't count as a backup.
        </RadioOption>
      </fieldset>
      <p className="text-sm text-fg-muted">
        Either way, the file doesn't include your media files, such as videos
        and ebooks. Keep or share those separately.
      </p>
    </ModalDialog>
  );
}
