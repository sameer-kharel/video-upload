import { BRAND_COLORS } from "@/lib/brand";
import { cn } from "@/lib/utils";

/** The app mark as inline SVG (same artwork as the browser tab icon). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={cn("shrink-0", className)}>
      <defs>
        <linearGradient id="logo-mark-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={BRAND_COLORS.from} />
          <stop offset="0.55" stopColor={BRAND_COLORS.via} />
          <stop offset="1" stopColor={BRAND_COLORS.to} />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#logo-mark-gradient)" />
      <rect x="12" y="15" width="31" height="24" rx="6" fill="#fff" fillOpacity="0.38" />
      <rect x="20" y="24" width="32" height="25" rx="6.5" fill="#fff" />
      <path
        d="M32.5 30.6v11.8l9.4-5.9z"
        fill={BRAND_COLORS.via}
        stroke={BRAND_COLORS.via}
        strokeWidth="2.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}
