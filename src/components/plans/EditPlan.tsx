"use client";
import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AddDialog } from "../calendar/AddDialog";
import { Button, IconButton } from "../ui/controls";
import { useWorkspace } from "../shell/Workspace";
import type { Plan } from "../../domain/schema";
import { PlanForm } from "./PlanForm";
export function EditPlan({ plan }: { plan: Plan }) {
    const [open, setOpen] = useState(false);
    const { workspace, today } = useWorkspace();
    return (
        <AddDialog open={open} onOpenChange={setOpen}>
            <Dialog.Trigger asChild>
                <Button>Edit subscription</Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="ui-shade" />
                <Dialog.Content className="ui-modal ui-editor cal-detail">
                    <div className="flex justify-between">
                        <Dialog.Title>Edit subscription</Dialog.Title>
                        <Dialog.Close asChild>
                            <IconButton label="Close">×</IconButton>
                        </Dialog.Close>
                    </div>
                    <Dialog.Description>
                        Changes apply to your guest workspace.
                    </Dialog.Description>
                    <PlanForm
                        workspace={workspace}
                        date={today}
                        today={today}
                        old={plan}
                        done={() => setOpen(false)}
                    />
                </Dialog.Content>
            </Dialog.Portal>
        </AddDialog>
    );
}
