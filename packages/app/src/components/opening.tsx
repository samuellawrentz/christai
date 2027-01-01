import { cn } from "@christianai/ui";
import { Window } from "@/components/window";

// The same six lines as the window on the landing page.
export const TO_JESUS = [
  "I’m worn out.",
  "I’m afraid of what’s coming.",
  "Can I still be forgiven?",
  "I lost someone I love.",
  "I feel alone.",
  "I don’t know how to pray.",
];
const TO_OTHERS = [
  "Tell me your story.",
  "When were you afraid?",
  "What did God ask of you?",
  "What did you get wrong?",
];

interface OpeningProps {
  name: string;
  src: string;
  sending: string;
  onPick: (line: string) => void;
}

/** What a new chat shows before the first message. */
export function Opening({ name, src, sending, onPick }: OpeningProps) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex min-h-full flex-col justify-end gap-6 py-4 lg:justify-center">
        <Window name={name} src={src} lit={!!sending} className="mx-auto w-44 lg:hidden" />
        <h1 className="text-balance text-center font-display text-4xl font-extrabold tracking-tight lg:text-left lg:text-6xl">
          {name === "Jesus" ? "What’s on your heart?" : `Talk to ${name}`}
        </h1>
        <div className="flex flex-wrap justify-center gap-2 lg:justify-start">
          {(name === "Jesus" ? TO_JESUS : TO_OTHERS).map((line) => (
            <button
              key={line}
              type="button"
              onClick={() => onPick(line)}
              disabled={!!sending}
              className={cn(
                "rounded-2xl rounded-br-none bg-secondary px-4 py-2 text-left hover:bg-lemon hover:text-ink",
                sending === line && "bg-lemon text-ink",
              )}
            >
              {line}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
