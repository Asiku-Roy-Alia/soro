import type { Metadata } from "next";
import { DM_Sans, Fraunces } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";

const sans = DM_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
});

const heading = Fraunces({
  variable: "--font-heading",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("host") || "localhost:3000";
  const protocol = host.startsWith("localhost") ? "http" : "https";
  const imageUrl = `${protocol}://${host}/og.png`;

  return {
    title: "Sente — Sow, Relay & Capture",
    description:
      "Play an omweso-inspired Ugandan board game and explore a safe Silicon Pay mobile-money integration demo.",
    openGraph: {
      title: "Sente — Sow, Relay & Capture",
      description: "A Ugandan classic, rebuilt for the web.",
      images: [{ url: imageUrl, width: 1672, height: 941, alt: "Sente game board" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "Sente — Sow, Relay & Capture",
      description: "Pick. Sow left. Capture across.",
      images: [imageUrl],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${sans.variable} ${heading.variable}`}>{children}</body>
    </html>
  );
}
