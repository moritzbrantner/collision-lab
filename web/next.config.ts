import path from "node:path";

import type { NextConfig } from "next";

const isGitHubActions = process.env.GITHUB_ACTIONS === "true";

const nextConfig: NextConfig = {
  output: "export",
  // Both are used from source, which needs no build when they are installed.
  transpilePackages: ["@moritzbrantner/charts", "@moritzbrantner/tables"],
  trailingSlash: true,
  // The committed work counts live next to web/, in .performance.
  turbopack: { root: path.join(import.meta.dirname, "..") },
  images: {
    unoptimized: true,
  },
  basePath: isGitHubActions ? "/collision-lab" : "",
  assetPrefix: isGitHubActions ? "/collision-lab/" : undefined,
};

export default nextConfig;
