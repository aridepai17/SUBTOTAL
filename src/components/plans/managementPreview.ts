import { displayDate } from "../../domain/preferences";
import { applyLocal } from "../../data/mutations";
import { planDetail } from "../../domain/detail";
import type { Management } from "../../domain/manage";
import type { Workspace } from "../../domain/schema";
import { money } from "../shell/Views";

export function managementPreview(w: Workspace, command: Management) {
    const { action, date, ids } = command;
    const after = applyLocal(w, command);
    const lines = w.plans
        .filter((p) => ids.includes(p.id))
        .map((p) => {
            const target =
                action === "Resume" ? after.plans.find((x) => x.id === p.id)! : p;
            const info = planDetail(w, target, date);
            const event = info.date
                ? displayDate(info.date, w.preferences.dateFormat) +
                  " · " +
                  money(info.next!, w.currency)
                : "None";
            const history =
                action === "Delete"
                    ? info.rows.length +
                      " past estimates (" +
                      money(info.total, w.currency) +
                      "). "
                    : "";
            return (
                p.name +
                " — " +
                history +
                (action === "Resume"
                    ? "Next scheduled charge"
                    : "First excluded charge") +
                " · " +
                event
            );
        });
    const warning =
        action === "Delete"
            ? "This permanently removes the selected subscriptions and their charge history."
            : action === "Pause"
              ? "Tracking stops from " +
                displayDate(date, w.preferences.dateFormat) +
                " until resume. Your provider may still charge you."
              : "Tracking resumes from " +
                displayDate(date, w.preferences.dateFormat) +
                " without filling in skipped payments.";
    return [warning, "This does not change billing with the provider.", ...lines].join(
        "\n",
    );
}
