import type { ReactNode } from "react";
import { HelpCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ToolAction } from "./ToolAction";

export function ToolHelp({ title, children }: { title: string; children: ReactNode }) {
  return <Dialog>
    <DialogTrigger asChild>
      <ToolAction title={`${title} help`}><HelpCircle aria-hidden="true" /></ToolAction>
    </DialogTrigger>
    <DialogContent className="tool-help">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription className="sr-only">How to use this tool, file limits, and privacy.</DialogDescription>
      </DialogHeader>
      <div className="tool-help-copy">{children}</div>
    </DialogContent>
  </Dialog>;
}
