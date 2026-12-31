import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { withAppStore } from "../../storybook/withAppStore.tsx";
import { exampleProjectFilePreview } from "./exampleProjectFilePreview.ts";
import { ProjectImportDialog } from "./ProjectImportDialog.tsx";

const meta = {
  title: "Screens/Home/ProjectImportDialog",
  component: ProjectImportDialog,
  parameters: { layout: "fullscreen" },
  decorators: [withAppStore],
  args: {
    preview: exampleProjectFilePreview,
    options: { target: "original", includes_review_history: true },
    isBusy: false,
    onTargetChange: fn(),
    onReviewHistoryChange: fn(),
    onImport: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof ProjectImportDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const UpdatingMyProject: Story = {};

export const UpdatingWithoutReviewHistory: Story = {
  args: { options: { target: "original", includes_review_history: false } },
};

export const AddingACopy: Story = {
  args: { options: { target: "copy", includes_review_history: false } },
};

export const RestoringADeletedProject: Story = {
  args: { preview: { ...exampleProjectFilePreview, standing: "deleted" } },
};

export const ProjectNotSeenBefore: Story = {
  args: { preview: { ...exampleProjectFilePreview, standing: "unknown" } },
};

export const ProjectOfAnotherAccount: Story = {
  args: {
    preview: { ...exampleProjectFilePreview, standing: "of_another_account" },
    options: { target: "copy", includes_review_history: false },
  },
};

export const BackupWithoutReviewHistory: Story = {
  args: {
    preview: {
      ...exampleProjectFilePreview,
      review_count: 0,
      has_review_history: false,
    },
    options: { target: "original", includes_review_history: false },
  },
};

export const SharedFile: Story = {
  args: {
    preview: {
      ...exampleProjectFilePreview,
      purpose: "share",
      review_count: 0,
      has_review_history: false,
      standing: "unknown",
    },
    options: { target: "copy", includes_review_history: false },
  },
};

export const Importing: Story = { args: { isBusy: true } };
