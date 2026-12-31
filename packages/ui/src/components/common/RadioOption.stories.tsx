import type { Meta, StoryObj } from "@storybook/react-vite";
import { fn } from "storybook/test";
import { RadioOption } from "./RadioOption.tsx";

const meta = {
  title: "Components/Common/RadioOption",
  component: RadioOption,
  args: {
    label: "Add a separate copy",
    groupName: "example",
    checked: false,
    onSelect: fn(),
    children: "Creates a new project from the file.",
  },
} satisfies Meta<typeof RadioOption>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NotChosen: Story = {};

export const Chosen: Story = { args: { checked: true } };

export const Unavailable: Story = { args: { checked: true, disabled: true } };
