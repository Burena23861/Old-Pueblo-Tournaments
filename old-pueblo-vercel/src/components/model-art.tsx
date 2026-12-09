import pale from "@/assets/miniatures/pale.jpg";
import locust from "@/assets/miniatures/locust.jpg";
import dread from "@/assets/miniatures/dread.jpg";
import mystic from "@/assets/miniatures/mystic.jpg";
import vanguard from "@/assets/miniatures/vanguard.jpg";
import brute from "@/assets/miniatures/brute.jpg";

const ART: Record<string, string> = { pale, locust, dread, mystic, vanguard, brute };

export function ModelArt({
  imageKey,
  photos = [],
  name,
  className = "",
}: {
  imageKey: string;
  photos?: string[];
  name: string;
  className?: string;
}) {
  const src = photos[0] || ART[imageKey];
  if (src) {
    return (
      <img
        src={src}
        alt=""
        className={`h-full w-full object-cover outline outline-1 -outline-offset-1 outline-white/10 ${className}`}
      />
    );
  }
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
  return (
    <div className={`grid h-full w-full place-items-center bg-raised ${className}`}>
      <span className="font-display text-5xl text-fg">{initials || "OP"}</span>
    </div>
  );
}
