import { cn } from "@christianai/ui";

interface WindowProps {
  name: string;
  /** Any picture; Jesus has his own, cut for the window. */
  src?: string;
  /** Light moves through the glass while an answer is on its way. */
  lit?: boolean;
  className?: string;
}

export function Window({ name, src, lit, className }: WindowProps) {
  return (
    <div
      className={cn(
        "relative aspect-3/4 overflow-hidden rounded-t-full border-4 border-ink bg-ink",
        className,
      )}
    >
      <img
        src={name === "Jesus" ? "/images/jesus-window.webp" : src}
        alt={name}
        className="absolute inset-0 size-full object-cover"
      />
      <svg viewBox="0 0 480 640" aria-hidden="true" className="absolute inset-0 size-full">
        <g
          className={cn("stroke-ink stroke-[5] mix-blend-hard-light", lit && "glass-lit")}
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
    </div>
  );
}
