"use client";
import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { AddDialog } from "../calendar/AddDialog";
import { Button, IconButton } from "../ui/controls";
import { useWorkspace } from "../shell/Workspace";
import type { Plan } from "../../domain/schema";
import { PlanForm } from "./PlanForm";
export function EditPlan({
    plan,
    priceOnly = false,
    onDraft,
}: {
    plan: Plan;
    priceOnly?: boolean;
    onDraft?: (text: string) => void;
}) {
    const [open, setOpen] = useState(false);
    const { workspace, today } = useWorkspace();
    const title = priceOnly ? "Add price change" : "Edit subscription";
    return (
        <AddDialog
            open={open}
            onOpenChange={(next) => {
                if (!next) onDraft?.("");
                setOpen(next);
            }}
        >
            <Dialog.Trigger asChild>
                <Button>{title}</Button>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="ui-shade" />
                <Dialog.Content className="ui-modal ui-editor cal-detail">
                    <div className="flex justify-between">
                        <Dialog.Title>{title}</Dialog.Title>
                        <Dialog.Close asChild>
                            <IconButton label="Close">×</IconButton>
                        </Dialog.Close>
                    </div>
                    <Dialog.Description>
                        Changes apply to your {workspace.context.kind} workspace.
                    </Dialog.Description>
                    <PlanForm
                        workspace={workspace}
                        date={today}
                        today={today}
                        old={plan}
                        priceOnly={priceOnly}
                        onDraft={onDraft}
                        done={() => {
                            onDraft?.("");
                            setOpen(false);
                        }}
                    />
                </Dialog.Content>
            </Dialog.Portal>
        </AddDialog>
    );
}
