import { useEffect } from "react";
import { TitleBar } from "./TitleBar";
import { Sidebar } from "./Sidebar";
import { StatusBar } from "./StatusBar";
import { Toaster } from "@/design/Toaster";
import { useUi } from "@/store/ui";
import { useLibrary } from "@/store/library";
import { ipc } from "@/lib/ipc";
import { connectById } from "@/lib/actions";
import { ConnectionsView } from "@/features/connections/ConnectionsView";
import { TerminalView } from "@/features/terminal/TerminalView";
import { FilesView } from "@/features/files/FilesView";
import { SettingsView } from "@/features/settings/SettingsView";
import { HostKeyDialog } from "@/features/hostkeys/HostKeyDialog";
import { CommandPalette } from "@/features/palette/CommandPalette";

const VIEWS = {
  connections: ConnectionsView,
  terminal: TerminalView,
  files: FilesView,
  settings: SettingsView,
} as const;

export function AppShell(): JSX.Element {
  const view = useUi((s) => s.view);
  const ActiveView = VIEWS[view];

  // Dados e eventos globais: perfis/snippets/identidades, túneis ativos, estado
  // do Tailscale e "conectar" vindo da bandeja.
  useEffect(() => {
    const lib = useLibrary.getState();
    void lib.load();
    void lib.refreshTailscale();
    const offs = [
      ipc.tunnels.onChanged((list) => useLibrary.getState().setTunnels(list)),
      ipc.app.onConnect((id) => void connectById(id)),
    ];
    const t = window.setInterval(
      () => void useLibrary.getState().refreshTailscale(),
      60_000,
    );
    return () => {
      for (const off of offs) off();
      window.clearInterval(t);
    };
  }, []);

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
      <CommandPalette />
      <HostKeyDialog />
    </div>
  );
}
