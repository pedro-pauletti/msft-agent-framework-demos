import type { ReactNode } from "react";
import "@xyflow/react/dist/style.css";
import "./style.css";
import { initializeTheme } from "./theme";

export const metadata = { title: "Zava Agent Dojo", description: "Microsoft Agent Framework em ação" };

export default function Layout({ children }: { children: ReactNode }) {
  return <html lang="pt-BR" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{ __html: initializeTheme }} /></head>
    <body>{children}</body>
  </html>;
}
