import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") || "localhost:3000";
  const protocol = host.startsWith("localhost") ? "http" : "https";
  const imageUrl = `${protocol}://${host}/og.png`;

  return {
    title: "Soro Game",
    applicationName: "Soro Game",
    creator: "Tavek Technologies Ltd",
    publisher: "Tavek Technologies Ltd",
    description:
      "Play SORO locally: lift, sow, relay and capture across a traditional four-row Lugbara board.",
    icons: {
      icon: "/icon.svg",
    },
    openGraph: {
      title: "Soro Game",
      description: "A traditional Lugbara board game, rebuilt for multiplayer.",
      images: [{ url: imageUrl, width: 1536, height: 1024, alt: "SORO board game" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "Soro Game",
      description: "Lift the beads. Follow your left.",
      images: [imageUrl],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // The day/night table follows prefers-color-scheme in CSS; an explicit
  // choice is restored onto <html data-theme> from the client.
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
