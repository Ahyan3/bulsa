import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // Utang and Bills became one screen, Payments. sw.js has the same list.
  redirects: async () => [
    { source: "/utang", destination: "/payments#utang", permanent: false },
    { source: "/bills", destination: "/payments#bills", permanent: false },
  ],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
