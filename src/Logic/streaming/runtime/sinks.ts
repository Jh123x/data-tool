import type { OutputSink, SinkCloseResult } from "../core/types";

const OPFS_PREFIX = "data-tool-output-";
const OPFS_MAX_AGE_MS = 30 * 60 * 1000;

/**
 * Keeps output chunks as strings and turns them into a Blob at the end. Used
 * for tests and as a fallback when the Origin Private File System is not
 * available. Large outputs in this mode do consume memory, which is why OPFS is
 * preferred in the browser.
 */
export const createMemorySink = (mime: string): OutputSink => {
  let parts: BlobPart[] = [];

  return {
    write(chunk: string): void {
      parts.push(chunk);
    },
    close(): SinkCloseResult {
      const text = parts.join("");
      const blob = new Blob([text], { type: mime });
      parts = [];
      return { kind: "blob", blob, size: blob.size, mime, text };
    },
    abort(): void {
      parts = [];
    },
  };
};

interface DirectoryHandleLike {
  entries?: () => AsyncIterable<[string, FileSystemHandle]>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean },
  ) => Promise<FileSystemFileHandle>;
  removeEntry?: (name: string) => Promise<void>;
}

interface StorageManagerLike {
  getDirectory?: () => Promise<DirectoryHandleLike>;
}

const randomId = (): string => {
  const cryptoObject = globalThis.crypto;
  if (cryptoObject && typeof cryptoObject.randomUUID === "function") {
    return cryptoObject.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
};

const parseTimestamp = (name: string): number | null => {
  if (!name.startsWith(OPFS_PREFIX)) return null;
  const rest = name.slice(OPFS_PREFIX.length);
  const dash = rest.indexOf("-");
  if (dash <= 0) return null;
  const timestamp = Number(rest.slice(0, dash));
  return Number.isFinite(timestamp) ? timestamp : null;
};

const cleanupOldOutputs = async (root: DirectoryHandleLike): Promise<void> => {
  if (!root.entries) return;
  const cutoff = Date.now() - OPFS_MAX_AGE_MS;
  try {
    for await (const [name] of root.entries()) {
      const timestamp = parseTimestamp(name);
      if (timestamp !== null && timestamp < cutoff && root.removeEntry) {
        await root.removeEntry(name).catch(() => undefined);
      }
    }
  } catch {
    // Cleanup is best-effort.
  }
};

/**
 * Streams converted output to a private file on disk instead of holding a
 * multi-gigabyte string in memory. The worker keeps only the browser's write
 * buffer, and the main thread can later hand the file to the download manager
 * without reading it into JavaScript.
 */
export const createOpfsSink = async (
  extension: string,
  mime: string,
): Promise<OutputSink | null> => {
  try {
    if (typeof navigator === "undefined") return null;
    const storage = (navigator as unknown as { storage?: StorageManagerLike })
      .storage;
    if (!storage?.getDirectory) return null;

    const root = await storage.getDirectory();
    await cleanupOldOutputs(root);

    const name = `${OPFS_PREFIX}${Date.now()}-${randomId()}.${extension}`;
    const handle = await root.getFileHandle(name, { create: true });
    const writable = await handle.createWritable();

    let closed = false;

    return {
      name,
      async write(chunk: string): Promise<void> {
        await writable.write(chunk);
      },
      async close(): Promise<SinkCloseResult> {
        if (closed) {
          throw new Error("Output is already closed");
        }
        closed = true;
        await writable.close();
        const file = await handle.getFile();
        return { kind: "opfs", name, size: file.size, mime };
      },
      async abort(): Promise<void> {
        if (closed) return;
        closed = true;
        try {
          await writable.abort();
        } catch {
          // Ignore: the stream may already be closed.
        }
        if (root.removeEntry) {
          await root.removeEntry(name).catch(() => undefined);
        }
      },
    };
  } catch {
    return null;
  }
};

export const createOutputSink = async (
  extension: string,
  mime: string,
): Promise<{ sink: OutputSink; streamingToDisk: boolean }> => {
  const opfs = await createOpfsSink(extension, mime);
  if (opfs) return { sink: opfs, streamingToDisk: true };
  return { sink: createMemorySink(mime), streamingToDisk: false };
};
