import { defineConfig } from "vite";

export default defineConfig({
  server: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
    cors: true,
    hmr: false,
    watch: {
      ignored: ["**/.playwright-cli/**", "**/dist/**", "**/tests/**"],
    },
  },
  preview: {
    host: "0.0.0.0",
    port: 3000,
    allowedHosts: true,
    cors: true,
  },
});
