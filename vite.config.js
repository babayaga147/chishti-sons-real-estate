import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  // Electron loads the production bundle from file://, not from a web server.
  // Relative asset URLs keep JS, CSS and other build assets inside dist/.
  base: "./",
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  build: { outDir: "dist", emptyOutDir: true }
});
