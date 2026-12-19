import logoUrl from "../assets/logo.png";

export function Logo({ className }: { className?: string }) {
  return (
    <img
      src={logoUrl}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={className}
    />
  );
}
