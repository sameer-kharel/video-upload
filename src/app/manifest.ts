import type { MetadataRoute } from "next";
import { BRAND_COLORS } from "@/lib/brand";
import { APP_NAME, APP_TAGLINE } from "@/lib/config";

// Lets phones "Add to Home Screen" with the app's name and icon.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${APP_NAME} · ${APP_TAGLINE}`,
    short_name: APP_NAME,
    description: "Private workspaces for sharing videos, photos, music and any other file.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: BRAND_COLORS.from,
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
