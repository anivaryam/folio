import { forwardRef } from "react";
import { ToolAction, type ToolActionProps } from "./ToolAction";
import { cn } from "@/lib/utils";

/** One named, keyboard-accessible action for the converter and its dialogs. */
export const WordToHtmlAction = forwardRef<HTMLButtonElement, ToolActionProps>(
  ({ className, ...props }, ref) => (
    <ToolAction {...props} ref={ref} className={cn("w2h-action", className)} tooltipClassName="w2h-surface w2h-tooltip" />
  ),
);
WordToHtmlAction.displayName = "WordToHtmlAction";
