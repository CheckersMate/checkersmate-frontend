import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The SDK ships TypeScript source inside the workspace.
  transpilePackages: ["@checkersmate/sdk"],
};

export default nextConfig;
