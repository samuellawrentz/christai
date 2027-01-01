import type { ReactNode } from "react";
import { Window } from "@/components/window";

interface ChatLayoutProps {
  name: string;
  src?: string;
  lit?: boolean;
  children: ReactNode;
}

/** The window stays in place from the first question to the last answer. */
export function ChatLayout({ name, src, lit, children }: ChatLayoutProps) {
  return (
    <main className="mx-auto grid h-full min-h-0 w-full max-w-6xl grid-cols-1 gap-12 px-4 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:px-8">
      <Window name={name} src={src} lit={lit} className="hidden w-full self-center lg:block" />
      <section className="flex min-h-0 flex-col">{children}</section>
    </main>
  );
}
