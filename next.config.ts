import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Produces a self-contained Node server suitable for cPanel's Node.js App.
  output: "standalone",
};

export default nextConfig;
