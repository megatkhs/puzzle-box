import { defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "puzzle-box",
		compatibilityDate: "2026-12-01",
		workersDev: false,
		previewUrls: false,
		domains: [
			"games.megatkhs.com",
		],
	},
});
