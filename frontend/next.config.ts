import type { NextConfig } from "next";

const isExport = process.env.NEXT_EXPORT === "1";

const nextConfig: NextConfig = {
  ...(isExport ? { output: "export" as const } : {}),
  images: {
    unoptimized: true,
  },
  experimental: {
    webpackMemoryOptimizations: true,
    optimizePackageImports: ["antd", "@ant-design/icons", "lucide-react", "date-fns"],
  },
  ...(!isExport
    ? {
        async rewrites() {
          const target = process.env.SUBHUB_API_ORIGIN || "http://127.0.0.1:8080";
          return [
            { source: "/api/v1/:path*", destination: `${target}/api/v1/:path*` },
            { source: "/healthz", destination: `${target}/healthz` },
          ];
        },
      }
    : {}),
};

export default nextConfig;
