import { Link } from "react-router-dom";

export function Brand() {
  return (
    <Link to="/home" className="flex items-center gap-2 font-display text-xl font-extrabold">
      <svg viewBox="0 0 16 16" aria-hidden="true" className="size-7">
        <path
          className="fill-blue dark:fill-lemon"
          d="M4 0h8a4 4 0 0 1 4 4v5a4 4 0 0 1-4 4H8l-5 3v-3.13A4 4 0 0 1 0 9V4a4 4 0 0 1 4-4z"
        />
        <path className="fill-lemon dark:fill-ink" d="M7 2h2v2h3v2H9v5H7V6H4V4h3z" />
      </svg>
      Talk to Jesus
    </Link>
  );
}
