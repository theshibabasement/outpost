import { TitleBar } from "./TitleBar";
import { Sidebar } from "./Sidebar";
import { StatusBar } from "./StatusBar";
import { Toaster } from "@/design/Toaster";
import { useUi } from "@/store/ui";
import { ConnectionsView } from "@/features/connections/ConnectionsView";
import { TerminalView } from "@/features/terminal/TerminalView";
import { FilesView } from "@/features/files/FilesView";
import { SettingsView } from "@/features/settings/SettingsView";

const VIEWS = {
  connections: ConnectionsView,
  terminal: TerminalView,
  files: FilesView,
  settings: SettingsView,
} as const;

export function AppShell(): JSX.Element {
  const view = useUi((s) => s.view);
  const ActiveView = VIEWS[view];

  return (
    <div className="flex h-screen flex-col bg-bg text-fg">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="min-w-0 flex-1 overflow-auto bg-bg">
          <ActiveView />
        </main>
      </div>
      <StatusBar />
      <Toaster />
    </div>
  );
}
