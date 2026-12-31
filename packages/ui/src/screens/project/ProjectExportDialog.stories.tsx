import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { withAppStore } from "../../storybook/withAppStore.tsx";
import { ProjectExportDialog } from "./ProjectExportDialog.tsx";

const meta = {
  title: "Screens/Project/ProjectExportDialog",
  component: ProjectExportDialog,
  parameters: { layout: "fullscreen" },
  decorators: [withAppStore],
  args: {
    purpose: "backup",
    onPurposeChange: fn(),
    onExport: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof ProjectExportDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const BackingUp: Story = {};

export const Sharing: Story = { args: { purpose: "share" } };
