import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv } from "vite";
import { wasp } from "wasp/client/vite";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "REACT_APP_");
  const apiUrl = env.REACT_APP_API_URL ? new URL(env.REACT_APP_API_URL) : null;
  // When REACT_APP_API_URL points at a public host (the Cloudflare tunnel,
  // e.g. https://marina.beready.agency/api), only port 3000 is reachable from
  // outside. So the browser calls /api on the same host and Vite forwards it
  // to the Wasp server on localhost:3001.
  const isTunnel = apiUrl !== null && apiUrl.hostname !== "localhost";
  // Wasp runs the server on client port + 1 (3000 → 3001) unless told otherwise.
  const serverPort = Number(process.env.PORT ?? 3000) + 1;

  return {
    plugins: [wasp(), tailwindcss()],
    server: {
      open: false,
      allowedHosts: isTunnel ? [apiUrl.hostname] : undefined,
      proxy: isTunnel
        ? {
            "/api": {
              target: `http://localhost:${serverPort}`,
              changeOrigin: true,
              rewrite: (path) => path.replace(/^\/api/, ""),
            },
          }
        : undefined,
      // Hot reload over the tunnel: the websocket comes in on 443.
      hmr: isTunnel ? { clientPort: 443, protocol: "wss" } : undefined,
    },
  };
});
