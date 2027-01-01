import { PEOPLE, type PersonSlug } from "@christianai/shared/constants/people.ts";
import { cn } from "@christianai/ui";
import type { PointerEvent } from "react";

interface WindowProps {
  name: string;
  src?: string;
  /** Light moves through the glass while an answer is on its way. */
  lit?: boolean;
  className?: string;
}

/** People cut out of their picture. They stand in front of the glass. */
const IN_FRONT = Object.keys(PEOPLE) as PersonSlug[];

const SLUGS = Object.keys(PEOPLE) as PersonSlug[];

/** A chat knows only the name ("King David") and the picture address. The address is exact, so it goes first. */
const personOf = (name: string, src?: string) => {
  const person =
    SLUGS.find((slug) => src?.endsWith(`/${slug}.webp`)) ??
    SLUGS.find((slug) => name.includes(PEOPLE[slug]));
  return IN_FRONT.find((slug) => slug === person);
};

const Glass = ({ lit, className }: { lit?: boolean; className?: string }) => (
  <svg
    viewBox="0 0 480 640"
    preserveAspectRatio="none"
    aria-hidden="true"
    className={cn("absolute inset-0 size-full", className)}
  >
    <g
      className={cn("stroke-ink stroke-[5]", lit && "glass-lit")}
      fillOpacity={0.72}
      strokeLinejoin="round"
    >
      <path className="fill-blue" d="M166 118 0 195V60L170 84Z" />
      <path className="fill-lemon" d="M170 84 0 60V0H100L200 46Z" />
      <path className="fill-bottle" d="M200 46 100 0H240V34Z" />
      <path className="fill-blue" d="M280 46 380 0H240V34Z" />
      <path className="fill-lemon" d="M310 84 480 60V0H380L280 46Z" />
      <path className="fill-bottle" d="M314 118 480 195V60L310 84Z" />
      <path className="fill-bottle" d="M0 265 95 262 150 300 155 410 0 400Z" />
      <path className="fill-lemon" d="M480 265 400 262 332 300 327 410 480 400Z" />
      <path className="fill-blue" d="M0 400 155 410 148 562 0 520Z" />
      <path className="fill-blue" d="M480 400 327 410 334 562 480 520Z" />
      <path className="fill-bottle" d="M0 520 148 562 240 575V640H0Z" />
      <path className="fill-lemon" d="M480 520 334 562 240 575V640H480Z" />
    </g>
  </svg>
);

/** The glass follows the pointer a little, the person more: that makes the depth. */
const follow = (e: PointerEvent<HTMLDivElement>) => {
  if (e.pointerType !== "mouse") return;
  const box = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--x", `${((e.clientX - box.left) / box.width) * 2 - 1}`);
  e.currentTarget.style.setProperty("--y", `${((e.clientY - box.top) / box.height) * 2 - 1}`);
};
const rest = (e: PointerEvent<HTMLDivElement>) => {
  e.currentTarget.style.removeProperty("--x");
  e.currentTarget.style.removeProperty("--y");
};

export function Window({ name, src, lit, className }: WindowProps) {
  const person = personOf(name, src);
  if (!person)
    return (
      <div
        className={cn(
          "relative aspect-3/4 overflow-hidden rounded-t-full border-4 border-ink bg-ink",
          className,
        )}
      >
        <img src={src} alt={name} className="absolute inset-0 size-full object-cover" />
        <Glass lit={lit} className="mix-blend-hard-light" />
      </div>
    );

  return (
    <div
      onPointerMove={follow}
      onPointerLeave={rest}
      className={cn("window-3d relative aspect-3/4", className, "border-0")}
    >
      <div className="window-shine" />
      <div className="window-dome">
        <div className="window-view" />
        <div className="window-sun" />
        <Glass lit={lit} className="mix-blend-hard-light" />
        <div className="window-rays" />
        <div className="window-shade" />
      </div>
      <div className="window-person">
        <div className="window-ground" />
        <img
          loading="lazy"
          src={`/images/${person}-person.webp`}
          alt={name}
          className="absolute inset-0 size-full"
        />
      </div>
    </div>
  );
}
