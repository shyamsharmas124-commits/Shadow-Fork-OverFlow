import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// https://vite.dev/config/
// Same-origin proxy used by both `vite dev` and `vite preview`.
// In production, serve `dist/` and proxy `/api` the same way (see docs/PRODUCTION.md).
const apiProxy = {
  "/api": {
    target: process.env.DURABLE_API_URL ?? "http://127.0.0.1:3000",
    // Host is rewritten to the target so the API's DNS-rebinding check accepts it
    changeOrigin: true,
    rewrite: (path: string) => path.replace(/^\/api/, ""),
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { port: 5173, proxy: apiProxy },
  preview: { port: 4173, proxy: apiProxy },
  build: {
    target: "es2022",
    sourcemap: false,
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        // Long-lived vendor chunks cache across deploys
        manualChunks: {
          react: ["react", "react-dom"],
          query: ["@tanstack/react-query"],
          flow: ["@xyflow/react"],
        },
      },
    },
  },
});
