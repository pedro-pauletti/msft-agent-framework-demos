import type { NextConfig } from "next";

const backend = process.env.AGENT_BACKEND_URL ?? "http://127.0.0.1:8000";
const config: NextConfig = {
  agentRules: false,
  devIndicators: false,
  async rewrites() {
    return [
      { source: "/demo-api/source/:id", destination: `${backend}/source/:id` },
      { source: "/demo-api/catalog/agents", destination: `${backend}/catalog/agents` },
      { source: "/demo-api/fleet", destination: `${backend}/fleet` },
      { source: "/demo-api/fleet/agents", destination: `${backend}/fleet/agents` },
    ];
  },
};

export default config;
