import { forwardRef } from "react";
import { Portal as TooltipPortal } from "@radix-ui/react-tooltip";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type ToolActionProps = ButtonProps & { title: string; tooltipClassName?: string };

/** Shared icon action: one real button, an accessible name, and a portaled hint. */
export const ToolAction = forwardRef<HTMLButtonElement, ToolActionProps>(
  ({ title, className, tooltipClassName, variant = "ghost", children, ...props }, ref) => (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          ref={ref}
          type="button"
          size="icon"
          variant={variant}
          title={title}
          aria-label={title}
          {...props}
          className={cn("tool-action", className)}
        >{children}</Button>
      </TooltipTrigger>
      <TooltipPortal>
        <TooltipContent className={cn("tool-tooltip", tooltipClassName)} collisionPadding={8}>
          {props["aria-label"] || title}
        </TooltipContent>
      </TooltipPortal>
    </Tooltip>
  ),
);
ToolAction.displayName = "ToolAction";
