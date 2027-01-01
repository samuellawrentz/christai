import {
  Avatar,
  AvatarFallback,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@christianai/ui";
import { MessageCircle, Moon, Plus, Settings, Sun, Users, Volume2, VolumeX } from "lucide-react";
import { useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { Brand } from "@/components/layout/brand";
import { useConversations } from "@/hooks/use-conversations";
import { useMusic } from "@/hooks/use-music";
import { usePreferences } from "@/hooks/use-preferences";
import { useTheme } from "@/hooks/use-theme";
import { useAuth } from "@/shared/hooks/use-auth";
import { groupConversationsByDate } from "@/utils/chat-utils";

export function AppSidebar() {
  const { signOut } = useAuth();
  const { user, preferences, savePreference } = usePreferences();
  const location = useLocation();
  const { data: conversations = [] } = useConversations();
  const { resolvedTheme, setTheme } = useTheme(preferences);

  const { on: musicOn, setOn: setMusicOn } = useMusic();

  // On a phone the sidebar covers the page that was just opened.
  const { isMobile, setOpenMobile } = useSidebar();
  useEffect(() => {
    if (location.key) setOpenMobile(false);
  }, [location.key, setOpenMobile]);

  const handleSignOut = async () => {
    await signOut();
  };

  const groupedChats = groupConversationsByDate(conversations.slice(0, 20));

  return (
    <Sidebar side={isMobile ? "right" : "left"}>
      <SidebarHeader className="gap-3 p-4">
        <Brand />
        <Button asChild className="justify-start text-base">
          <Link to="/home">
            <Plus /> New chat
          </Link>
        </Button>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            {conversations.length === 0 ? (
              <p className="px-2 py-4 text-sm text-muted-foreground">Your chats will show here.</p>
            ) : (
              <SidebarMenu>
                {Object.entries(groupedChats).map(([dateGroup, chats]) => (
                  <div key={dateGroup}>
                    <div className="px-2 pb-1 pt-3 text-sm text-muted-foreground">{dateGroup}</div>
                    {chats.map((chat) => {
                      const isActive = location.pathname === `/chats/${chat.id}`;
                      const figureName = chat.figures?.display_name || "Unknown";
                      const title = chat.title || `Talk with ${figureName}`;

                      return (
                        <SidebarMenuItem key={chat.id}>
                          <SidebarMenuButton asChild isActive={isActive}>
                            <Link to={`/chats/${chat.id}`} className="flex items-center gap-2">
                              <span className="truncate">{title}</span>
                            </Link>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </div>
                ))}
              </SidebarMenu>
            )}
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild isActive={location.pathname === "/chats"}>
              <Link to="/chats">
                <MessageCircle />
                All chats
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton asChild isActive={location.pathname === "/figures"}>
              <Link to="/figures">
                <Users />
                Talk to someone else
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              onClick={() => {
                const theme = resolvedTheme === "dark" ? "light" : "dark";
                setTheme(theme);
                if (user) savePreference({ theme });
              }}
              className="w-full"
            >
              {resolvedTheme === "dark" ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
              <span>{resolvedTheme === "dark" ? "Light colours" : "Dark colours"}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={() => setMusicOn(!musicOn)}>
              {musicOn ? <Volume2 /> : <VolumeX />}
              {musicOn ? "Turn music off" : "Turn music on"}
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton className="w-full">
                  <Avatar className="w-6 h-6">
                    <AvatarFallback className="bg-lemon text-ink">
                      {user?.email?.[0]?.toUpperCase() || "U"}
                    </AvatarFallback>
                  </Avatar>
                  <span className="truncate">{user?.email || "User"}</span>
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem asChild>
                  <Link to="/profile" className="flex items-center gap-2">
                    <Settings className="w-4 h-4" />
                    Preferences
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleSignOut}>Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
