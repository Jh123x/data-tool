export const spawnStreamingWorker = (): Worker =>
  new Worker(new URL("../../Worker/streaming.ts", import.meta.url), {
    type: "module",
  });
