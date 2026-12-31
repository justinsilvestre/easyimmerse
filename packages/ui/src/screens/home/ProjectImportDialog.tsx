import { isImportedOnlyAsCopy } from "@easyimmerse/state";
import type {
  ProjectFilePreview,
  ProjectImportOptions,
  ProjectImportTarget,
  ProjectStanding,
} from "@easyimmerse/types";
import type { ReactNode } from "react";
import { useId } from "react";
import { Button } from "../../components/common/Button.tsx";
import { CheckboxField } from "../../components/common/CheckboxField.tsx";
import { ModalDialog } from "../../components/common/ModalDialog.tsx";
import { RadioOption } from "../../components/common/RadioOption.tsx";
import { pluralize } from "../../lib/formatting/pluralize.ts";

/**
 * Shows what a picked project file holds and asks how to import it: into the project it was exported from, or as a separate copy,
 * with its review history or without. A file that can only become a copy says so instead of asking.
 * While the file is being imported nothing can be changed or cancelled.
 */
export function ProjectImportDialog({
  preview,
  options,
  isBusy,
  onTargetChange,
  onReviewHistoryChange,
  onImport,
  onClose,
}: {
  preview: ProjectFilePreview;
  options: ProjectImportOptions;
  isBusy: boolean;
  onTargetChange: (target: ProjectImportTarget) => void;
  onReviewHistoryChange: (includesReviewHistory: boolean) => void;
  onImport: () => void;
  onClose: () => void;
}) {
  return (
    <ModalDialog
      title="Import project file"
      onCancel={onClose}
      footer={
        <>
          <Button disabled={isBusy} onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={isBusy} onClick={onImport}>
            {isBusy ? "Importing…" : "Import"}
          </Button>
        </>
      }
    >
      <FileContents preview={preview} />
      {isImportedOnlyAsCopy(preview) ? (
        <p className="text-sm">{copyOnlyReason(preview)}</p>
      ) : (
        <TargetChoice
          standing={preview.standing}
          target={options.target}
          isDisabled={isBusy}
          onTargetChange={onTargetChange}
        />
      )}
      {preview.has_review_history && (
        <CheckboxField
          label="Include review history"
          hint={reviewHistoryHint(preview.standing, options)}
          checked={options.includes_review_history}
          disabled={isBusy}
          onChange={(event) => onReviewHistoryChange(event.target.checked)}
        />
      )}
    </ModalDialog>
  );
}

function FileContents({ preview }: { preview: ProjectFilePreview }) {
  return (
    <div className="flex flex-col gap-2 rounded-md bg-surface-muted p-3 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <Fact term="Project">{preview.project_name}</Fact>
        <Fact term="Exported">
          {new Date(preview.exported_at_ms).toLocaleString("en", {
            dateStyle: "medium",
            timeStyle: "short",
          })}
        </Fact>
        <Fact term="Flashcards">{preview.flashcard_count}</Fact>
        <Fact term="Media files">{preview.media_file_count}</Fact>
        <Fact term="Review history">
          {preview.has_review_history
            ? `Included (${pluralize(preview.review_count, "review")})`
            : "Not included"}
        </Fact>
      </dl>
      {preview.media_file_count > 0 && (
        <p className="text-xs text-fg-muted">
          The project file only lists the media files. It doesn't contain them.
        </p>
      )}
    </div>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-fg-muted">{term}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}

function copyOnlyReason({ purpose }: ProjectFilePreview): string {
  return purpose === "share"
    ? "This file was made to share. It will be added as a new project."
    : "This project belongs to another account on this server, so you can only add it as a separate copy. The other account's project stays as it is.";
}

type OptionTexts = { label: string; hint: string };

/** How each way to import a backup is worded, by how its project stands on the server. */
const targetTexts: Record<
  Exclude<ProjectStanding, "of_another_account">,
  { note?: string } & Record<ProjectImportTarget, OptionTexts>
> = {
  present: {
    original: {
      label: "Update my project",
      hint: "Brings the changes in the file into the project you already have. If something was changed in both, the later change is kept.",
    },
    copy: {
      label: "Add a separate copy",
      hint: "Creates a new project from the file. The project you already have stays as it is.",
    },
  },
  deleted: {
    original: {
      label: "Restore my project",
      hint: "Brings back the project you deleted.",
    },
    copy: {
      label: "Add a separate copy",
      hint: "Creates a new project from the file. The one you deleted stays deleted.",
    },
  },
  unknown: {
    note: "easyImmerse can't tell whose project this is. If you got the file from someone else, add a separate copy.",
    original: {
      label: "This is my project",
      hint: "Choose this if you exported the file yourself, for example on another device. You can update the project from a later backup.",
    },
    copy: {
      label: "Add a separate copy",
      hint: "Choose this if the project is someone else's. Creates a new project of your own, with no connection to theirs.",
    },
  },
};

function TargetChoice({
  standing,
  target,
  isDisabled,
  onTargetChange,
}: {
  standing: ProjectStanding;
  target: ProjectImportTarget;
  isDisabled: boolean;
  onTargetChange: (target: ProjectImportTarget) => void;
}) {
  const groupName = useId();
  if (standing === "of_another_account") return null;
  const { note, ...texts } = targetTexts[standing];
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="pb-2 text-sm font-medium">
        How do you want to import it?
      </legend>
      {note && <p className="text-sm text-fg-muted">{note}</p>}
      {importTargets.map((option) => (
        <RadioOption
          key={option}
          label={texts[option].label}
          groupName={groupName}
          checked={target === option}
          disabled={isDisabled}
          onSelect={() => onTargetChange(option)}
        >
          {texts[option].hint}
        </RadioOption>
      ))}
    </fieldset>
  );
}

const importTargets = ["original", "copy"] as const;

/** Says what leaving out the review history means, while it is left out. */
function reviewHistoryHint(
  standing: ProjectStanding,
  { target, includes_review_history }: ProjectImportOptions,
): string | undefined {
  if (includes_review_history) return undefined;
  return target === "original" && standing === "present"
    ? "Without it, the reviews already in your project are kept."
    : "Without it, every card starts as new.";
}
