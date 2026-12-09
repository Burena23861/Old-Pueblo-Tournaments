export function Mark({ className = "size-16" }: { className?: string }) {
  return (
    <img
      src="/logo.png"
      alt=""
      width={512}
      height={512}
      className={`shrink-0 rounded-full ${className}`}
    />
  );
}
