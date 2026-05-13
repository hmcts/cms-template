import { createApp } from "./app.js";

const PORT = process.env.PORT || 3209;

async function startServer() {
  const app = await createApp();

  const server = app.listen(PORT, () => {
    console.log(`cms-template running on http://localhost:${PORT}`);
  });

  return server;
}

const server = await startServer();

function shutdown(signal: string) {
  console.log(`${signal} received: closing HTTP server...`);
  server.close(() => {
    console.log("HTTP server closed");
    process.exit(0);
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
