import type { OutputDescriptor } from "./streaming/core/types";

interface StorageLike {
  getDirectory?: () => Promise<FileSystemDirectoryHandle>;
}

const getOpfsRoot = async (): Promise<FileSystemDirectoryHandle> => {
  const storage = (navigator as unknown as { storage?: StorageLike }).storage;
  if (!storage?.getDirectory) {
    throw new Error("This browser cannot open the streamed output");
  }
  return storage.getDirectory();
};

export const removeOpfsFile = async (name: string): Promise<void> => {
  try {
    const root = await getOpfsRoot();
    await root.removeEntry(name);
  } catch {
    // The file may already be gone.
  }
};

const removeOpfsFileLater = (name: string): void => {
  // The download manager has its own reference to the file, so removing the
  // OPFS entry after a delay frees quota without interrupting the download.
  window.setTimeout(() => {
    void removeOpfsFile(name);
  }, 10 * 60 * 1000);
};

export const readBlobText = (blob: Blob): Promise<string> => {
  if (typeof blob.text === "function") return blob.text();
  if (typeof FileReader !== "undefined") {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
  }
  return Promise.reject(new Error("This browser cannot read the output"));
};

const triggerDownload = (blob: Blob, fileName: string): void => {
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // Keep the URL alive long enough for the download manager to start reading,
  // which matters for multi-gigabyte file-backed blobs.
  window.setTimeout(() => window.URL.revokeObjectURL(url), 5 * 60 * 1000);
};

export const downloadBlob = (blob: Blob, fileName: string): void => {
  triggerDownload(blob, fileName);
};

export default function DownloadAsFile(
  fileType: string,
  fileName: string,
  fileContents: string,
) {
  if (fileContents.length === 0) return;
  const mimeTypes: Record<string, string> = {
    json: "application/json",
    csv: "text/csv",
    tsv: "text/tab-separated-values",
  };
  const blob = new Blob([fileContents], {
    type: mimeTypes[fileType] ?? "text/plain",
  });
  triggerDownload(blob, `${fileName}.${fileType}`);
}

/**
 * Hands an already-converted large output to the browser. OPFS files are
 * file-backed Blobs, so the download streams from disk without the tab reading
 * the output into JavaScript memory.
 */
export const downloadLargeOutput = async (
  output: OutputDescriptor,
): Promise<void> => {
  const fileName = `data-tool-output.${output.extension}`;

  if (output.kind === "blob" && output.blob) {
    triggerDownload(output.blob, fileName);
    return;
  }

  if (output.kind === "opfs" && output.name) {
    const root = await getOpfsRoot();
    const handle = await root.getFileHandle(output.name);
    const file = await handle.getFile();
    triggerDownload(file, fileName);
    removeOpfsFileLater(output.name);
    return;
  }

  throw new Error("The converted output is not available");
};
