import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const address = { host: "localhost", port: 5180, strictPort: true };

// The demo and `dev:server` may run side by side (hence --bypass-lock there), so each has its own cache.
const cacheDir = process.env.VITE_TRIBEO_SERVER ? "node_modules/.vite-server" : "node_modules/.vite";

export default defineConfig({ plugins: [react()], cacheDir, server: address, preview: address });
