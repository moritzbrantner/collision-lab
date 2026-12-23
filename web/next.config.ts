import path from "node:path";

import type { NextConfig } from "next";

const isGitHubActions = process.env.GITHUB_ACTIONS === "true";

const nextConfig: NextConfig = {
  output: "export",
  // The git-pinned package ships source only; tsconfig "paths" points its entry at src/.
  transpilePackages: ["@moritzbrantner/tables"],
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
