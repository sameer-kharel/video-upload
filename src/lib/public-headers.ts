// Headers for everything served through a public photo link.
export const PUBLIC_PHOTO_HEADERS = {
  // Anyone with the link may see these, so browsers and Vercel's CDN may keep a copy
  // for 5 minutes. Turning the link off reaches those copies within that time.
  "Cache-Control": "public, max-age=300, s-maxage=300",
  // Other websites can't embed (hot-link) these photos in their own pages.
  "Cross-Origin-Resource-Policy": "same-origin",
  // A file is only ever what its type says, and never runs as a page on this site.
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "sandbox",
} as const;
