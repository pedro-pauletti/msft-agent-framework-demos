import {
  Activity, ArrowLeftRight, AudioLines, BookOpen, Boxes, BrainCircuit, ChartNoAxesCombined, Cloud,
  FileCode2, GitBranch, ListChecks, MessagesSquare, PackageSearch, Route, ShieldCheck, UsersRound,
  type LucideIcon,
} from "lucide-react";

const demoIcons: Record<string, LucideIcon> = {
  chat: MessagesSquare, tools: PackageSearch, rag: BookOpen, skills: Boxes, uaml: FileCode2,
  sequential: ListChecks, concurrent: GitBranch, group: UsersRound, handoff: ArrowLeftRight, magentic: Route,
  harness: BrainCircuit, hosted: Cloud, voice: AudioLines, fleet: ChartNoAxesCombined, a365: ShieldCheck,
};

export function DemoIcon({ id, size = 17 }: { id: string; size?: number }) {
  const Icon = demoIcons[id] ?? Activity;
  return <Icon size={size} strokeWidth={1.75} aria-hidden="true" />;
}
