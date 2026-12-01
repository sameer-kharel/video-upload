// The app mark: a play button on a card, in front of a second card (a shared
// video), on the brand gradient. Used for the header logo, the browser tab icon
// (src/app/icon.svg — keep it in sync), the iPhone icon and the manifest.

export const BRAND_COLORS = { from: "#6366f1", via: "#8b5cf6", to: "#d946ef" } as const;

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${BRAND_COLORS.from}"/>
      <stop offset="0.55" stop-color="${BRAND_COLORS.via}"/>
      <stop offset="1" stop-color="${BRAND_COLORS.to}"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="16" fill="url(#g)"/>
  <rect x="12" y="15" width="31" height="24" rx="6" fill="#fff" fill-opacity="0.38"/>
  <rect x="20" y="24" width="32" height="25" rx="6.5" fill="#fff"/>
  <path d="M32.5 30.6v11.8l9.4-5.9z" fill="${BRAND_COLORS.via}" stroke="${BRAND_COLORS.via}" stroke-width="2.4" stroke-linejoin="round"/>
</svg>`;
