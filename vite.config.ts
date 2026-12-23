import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "path";

/**
 * Emits sw.js with the exact list of built files, so the whole app is available offline.
 * A new version waits until every tab is closed: the app never changes mid-session.
 */
const offline = (): Plugin => ({
	name: "offline-service-worker",
	apply: "build",
	generateBundle(_options, bundle) {
		const publicDir = path.resolve(import.meta.dirname, "public");
		const publicFiles = readdirSync(publicDir);
		const files = ["/", ...Object.keys(bundle).filter((f) => f !== "index.html").map((f) => `/${f}`), ...publicFiles.map((f) => `/${f}`)];
		const hash = createHash("sha256");
		for (const item of Object.values(bundle)) hash.update(item.type === "chunk" ? item.code : item.source);
		for (const f of publicFiles) hash.update(readFileSync(path.join(publicDir, f)));
		const source = readFileSync(path.resolve(import.meta.dirname, "src/sw.template.js"), "utf8")
			.replace("__CACHE__", `code-leader-${hash.digest("hex").slice(0, 12)}`)
			.replace("__FILES__", JSON.stringify(files));
		this.emitFile({ type: "asset", fileName: "sw.js", source });
	},
});

// https://vite.dev/config/
export default defineConfig({
	plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss(), offline()],
	resolve: {
		alias: {
			"@": path.resolve(import.meta.dirname, "./src"),
		},
	},
	test: {
		environment: "node",
		include: ["tests/**/*.test.{ts,tsx}"],
		restoreMocks: true,
	},
});
