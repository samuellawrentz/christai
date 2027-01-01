import { Button, SidebarInset, SidebarProvider, SidebarTrigger } from "@christianai/ui";
import { Volume2, VolumeX } from "lucide-react";
import { Outlet } from "react-router-dom";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Brand } from "@/components/layout/brand";
import { useMusic, useMusicPlayer } from "@/hooks/use-music";
import { useFreshNote } from "@/hooks/use-user";

export function AppLayout() {
  useMusicPlayer();
  useFreshNote();
  const { on, setOn } = useMusic();

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset className="h-dvh overflow-hidden">
        <header className="flex h-14 shrink-0 items-center gap-2 px-4 md:hidden">
          <Brand />
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto"
            aria-label={on ? "Turn music off" : "Turn music on"}
            onClick={() => setOn(!on)}
          >
            {on ? <Volume2 /> : <VolumeX />}
          </Button>
          <SidebarTrigger className="-mr-2 size-9 [&_svg]:-scale-x-100" />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
