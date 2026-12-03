import { HttpAgent } from "@ag-ui/client";
import { CopilotRuntime, createCopilotRuntimeHandler } from "@copilotkit/runtime/v2";
import demos from "../../../../demos.json";

process.env.COPILOTKIT_TELEMETRY_DISABLED = "true";
const backend = process.env.AGENT_BACKEND_URL ?? "http://127.0.0.1:8000";
const ids = demos.flatMap(({ id }) =>
  id === "uaml" ? ["uaml-v1", "uaml-v2"] : ["fleet", "a365"].includes(id) ? [] : [id],
);
const runtime = new CopilotRuntime({
  agents: Object.fromEntries(ids.map((id) => [id, new HttpAgent({ url: `${backend}/agui/${id}` })])),
});
const handler = createCopilotRuntimeHandler({ runtime, basePath: "/api/copilotkit" });

export const GET = handler;
export const POST = handler;
export const PATCH = handler;
export const DELETE = handler;
