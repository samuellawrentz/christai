import { Skeleton } from "@christianai/ui";
import { Link } from "react-router-dom";
import { Window } from "@/components/window";
import { useFigures } from "@/hooks/use-figures";
import { useSubscription } from "@/hooks/use-subscription";

export function FiguresPage() {
  const { data: figures, isLoading, error } = useFigures();
  const { data: subscription } = useSubscription();
  const userHasPro = subscription?.data?.status === "pro";

  const people = [...(figures ?? [])].sort(
    (a, b) => Number(b.slug === "jesus") - Number(a.slug === "jesus"),
  );

  return (
    <main className="mx-auto max-w-6xl overflow-x-clip px-4 py-8 lg:px-8">
      <h1 className="mb-8 font-display text-4xl font-extrabold tracking-tight">
        Who do you want to talk to?
      </h1>
      {error && <p>The list did not load. Check your connection and reload.</p>}
      <ul className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
        {isLoading &&
          Array.from({ length: 10 }, (_, i) => (
            <li key={i}>
              <Skeleton className="aspect-3/4 rounded-t-full" />
            </li>
          ))}
        {people.map((person) => {
          const locked = person.requires_pro && !userHasPro;
          const card = (
            <>
              <Window
                name={person.display_name}
                src={person.avatar_url ?? `/images/${person.slug}.webp`}
                className={locked ? "opacity-50 grayscale" : undefined}
              />
              <span className="mt-3 block font-display text-xl font-bold group-hover:underline">
                {person.display_name}
              </span>
              <span className="line-clamp-2 text-sm text-muted-foreground">
                {locked ? "Needs a Pro account" : person.description}
              </span>
            </>
          );
          return (
            <li key={person.id}>
              {locked ? (
                card
              ) : (
                <Link to={`/chats/new/${person.slug}`} className="group block">
                  {card}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </main>
  );
}
