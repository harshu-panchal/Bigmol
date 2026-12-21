import "./config/loadEnv.js";
import dns from "node:dns";
import http from "node:http";
import mongoose from "mongoose";

import app from "./app.js";
import connectDB from "./config/db.js";
import { validateEnv } from "./config/env.js";
import { startOrderJobs, stopOrderJobs } from "./services/orderLifecycle.service.js";
import { startShipmentJobs, stopShipmentJobs } from "./services/shipment.service.js";

const PORT = process.env.PORT || 5000;

// Force known public DNS resolvers to avoid local DNS issues (Atlas SRV lookups)
// - Enabled by default for `mongodb+srv://` URIs.
// - Set `FORCE_PUBLIC_DNS=false` to disable.
// - Set `FORCE_PUBLIC_DNS=true` to enable even for non-SRV URIs.
const PUBLIC_DNS_SERVERS = ["8.8.8.8", "8.8.4.4", "1.1.1.1"];
const mongoUri = process.env.MONGO_URI;
const isMongoSrvUri = typeof mongoUri === "string" && mongoUri.startsWith("mongodb+srv://");
const forcePublicDns =
  process.env.FORCE_PUBLIC_DNS === "true" ||
  (process.env.FORCE_PUBLIC_DNS !== "false" && isMongoSrvUri);

if (forcePublicDns) {
  try {
    dns.setServers(PUBLIC_DNS_SERVERS);
    console.log(`[dns] Using public resolvers: ${PUBLIC_DNS_SERVERS.join(", ")}`);
  } catch (error) {
    console.warn("[dns] Failed to set custom resolvers:", error?.message || error);
  }
}

let server = null;
let shuttingDown = false;

const shutdown = async (signal) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[server] Received ${signal}, shutting down gracefully...`);
  stopOrderJobs();
  stopShipmentJobs();

  const forceTimer = setTimeout(() => {
    console.error("[server] Force exiting after shutdown timeout.");
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  try {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close(false);
    }
    clearTimeout(forceTimer);
    console.log("[server] Shutdown complete.");
    process.exit(0);
  } catch (err) {
    console.error("[server] Error during shutdown:", err?.message || err);
    process.exit(1);
  }
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => {
  console.error("[process] Unhandled Rejection:", reason);
});
process.on("uncaughtException", (err) => {
  console.error("[process] Uncaught Exception:", err);
  shutdown("uncaughtException");
});

const startServer = async () => {
  try {
    validateEnv();
    await connectDB();
    // With several server instances, set RUN_BACKGROUND_JOBS=false on all but one so
    // unpaid-order expiry and Shiprocket sync run once, not once per instance.
    if (String(process.env.RUN_BACKGROUND_JOBS || "true").toLowerCase() !== "false") {
      startOrderJobs();
      startShipmentJobs();
    } else {
      console.log("[server] Background jobs disabled on this instance (RUN_BACKGROUND_JOBS=false)");
    }
    const listenPort = Number(PORT) || 5000;
    const backlog = Math.max(Number(process.env.LISTEN_BACKLOG) || 2048, 128);
    server = http.createServer(app);
    server.requestTimeout = 60000;
    server.headersTimeout = 65000;
    server.keepAliveTimeout = 62000;
    const listenOpts = {
      port: listenPort,
      backlog,
      ...(process.env.LISTEN_HOST ? { host: process.env.LISTEN_HOST } : {}),
    };
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      server.listen(listenOpts, () => {
        server.removeListener("error", reject);
        resolve();
      });
    });
    console.log(`Server running on http://localhost:${listenPort} (backlog=${backlog})`);
    console.log(`🚀 Environment: ${process.env.NODE_ENV || "development"}`);
  } catch (error) {
    console.error("📦 Server startup failed:", error?.message || error);
    process.exit(1);
  }
};

startServer();
