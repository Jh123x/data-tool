export const spawnLargeFileWorker = (): Worker =>
  new Worker(new URL("../Worker/largeFile.ts", import.meta.url), {
    type: "module",
  });
