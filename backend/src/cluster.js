/**
 * Multi-core cluster launcher for production deployments (`npm run start:cluster`).
 * Spawns multiple Node workers sharing the HTTP port, elects only worker 0 for
 * background lifecycle jobs, and relays in-memory cache invalidations across workers.
 */
import "./config/loadEnv.js";
import cluster from "node:cluster";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const cpuCount = typeof os.availableParallelism === "function"
  ? os.availableParallelism()
  : os.cpus().length;
const requestedWorkers = Number(process.env.CLUSTER_WORKERS);
const workerCount = Number.isFinite(requestedWorkers) && requestedWorkers > 0
  ? Math.min(Math.round(requestedWorkers), 16)
  : Math.max(1, Math.min(cpuCount, 8));

if (cluster.isPrimary) {
  let shuttingDown = false;
  let cronOwnerId = null;

  cluster.setupPrimary({
    exec: path.join(__dirname, "server.js"),
  });

  const forkWorker = (isCronOwner) => {
    const worker = cluster.fork({
      ...process.env,
      CLUSTER_IPC: "true",
      RUN_BACKGROUND_JOBS: isCronOwner
        ? (process.env.RUN_BACKGROUND_JOBS ?? "true")
        : "false",
    });
    if (isCronOwner) cronOwnerId = worker.id;

    worker.on("message", (msg) => {
      if (msg?.type !== "CACHE_INVALIDATE") return;
      for (const other of Object.values(cluster.workers || {})) {
        if (other && other.id !== worker.id && other.isConnected()) {
          try {
            other.send(msg);
          } catch {}
        }
      }
    });
    return worker;
  };

  console.log(`[cluster] Primary PID ${process.pid} starting ${workerCount} workers...`);
  for (let i = 0; i < workerCount; i += 1) {
    forkWorker(i === 0);
  }

  cluster.on("exit", (worker, code, signal) => {
    if (shuttingDown) return;
    const wasCronOwner = worker.id === cronOwnerId;
    console.warn(
      `[cluster] Worker ${worker.process.pid} exited (code=${code}, signal=${signal}); restarting...`
    );
    forkWorker(wasCronOwner);
  });

  const shutdownCluster = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[cluster] Received ${signal}; shutting down workers gracefully...`);
    const forceTimer = setTimeout(() => {
      console.error("[cluster] Force exiting after shutdown timeout.");
      process.exit(1);
    }, 12000);
    forceTimer.unref();

    const active = Object.values(cluster.workers || {}).filter(Boolean);
    if (!active.length) {
      clearTimeout(forceTimer);
      process.exit(0);
    }

    let remaining = active.length;
    for (const worker of active) {
      worker.once("exit", () => {
        remaining -= 1;
        if (remaining <= 0) {
          clearTimeout(forceTimer);
          console.log("[cluster] All workers shut down.");
          process.exit(0);
        }
      });
      worker.process.kill(signal);
    }
  };

  process.on("SIGINT", () => shutdownCluster("SIGINT"));
  process.on("SIGTERM", () => shutdownCluster("SIGTERM"));
  process.on("message", (msg) => {
    if (msg === "CLUSTER_SHUTDOWN") shutdownCluster("SIGTERM");
  });
}
