import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";
import { wasp } from "wasp/client/vite";

// Dev server setup. (Production/staging builds only use `plugins`; the
// `server` options below apply to `wasp start` only.)
//
// `npm run dev`         → http://localhost:3000, API directly on :3001.
// `npm run dev:remote`  → http://<tailscale-ip>:3100 for testing from other
//                         devices on the tailnet. The browser calls /api on the
//                         same host and port, and Vite forwards it to the Wasp
//                         server (client port + 1), so only one port is needed.
//
// Don't put the dev server behind the public Cloudflare tunnel: it serves
// ~130 unbundled files and restarts on every change, which makes phones show a
// blank page. The public URL serves the staging build (deploy/staging).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "REACT_APP_");
  const apiUrl = env.REACT_APP_API_URL ? new URL(env.REACT_APP_API_URL) : null;
  const isRemote = apiUrl !== null && apiUrl.hostname !== "localhost";
  const serverPort = Number(process.env.PORT ?? 3000) + 1;

  return {
    plugins: [wasp(), tailwindcss()],
    server: {
      open: false,
      allowedHosts: isRemote ? [apiUrl.hostname] : undefined,
      proxy: isRemote
        ? {
            "/api": {
              target: `http://localhost:${serverPort}`,
              changeOrigin: true,
              rewrite: (path) => path.replace(/^\/api/, ""),
            },
          }
        : undefined,
    },
  };
});
