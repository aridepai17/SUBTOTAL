import type { Instrumentation } from "next";
import { record, serverArea } from "./lib/observability/server";
export const onRequestError: Instrumentation.onRequestError = (_error, request) => {
    record({ kind: "server_error", area: serverArea(request.path) });
};
