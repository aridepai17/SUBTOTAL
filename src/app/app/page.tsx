"use client";
import { Screen } from "../../components/shell/Shell";
import Calendar from "../../components/calendar/Calendar";
export default function CalendarPage() {
    return (
        <Screen title="Calendar" restoreDay>
            <Calendar />
        </Screen>
    );
}
