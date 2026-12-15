import type { NextConfig } from "next";

const nextConfig: NextConfig = {
	output: "export",
	trailingSlash: true,
	basePath: process.env.GITHUB_PAGES === "true" ? "/Yhills-sheet-manager" : "",
	images: { unoptimized: true },
	turbopack: { root: process.cwd() },
};

export default nextConfig;
