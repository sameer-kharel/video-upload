import { ImageResponse } from "next/og";
import { LOGO_SVG } from "@/lib/brand";

// The icon iPhones and iPads use for "Add to Home Screen" (made from the same artwork as the tab icon).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  // iOS rounds the corners itself, so fill the whole square with the gradient.
  const square = LOGO_SVG.replace('rx="16"', 'rx="0"');
  const src = `data:image/svg+xml;base64,${Buffer.from(square).toString("base64")}`;
  return new ImageResponse(
    <img src={src} width={180} height={180} alt="" />,
    size,
  );
}
