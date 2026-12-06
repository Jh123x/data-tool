import {
  closeSync,
  createReadStream,
  openSync,
  statSync,
  writeSync,
} from "node:fs";
import { Readable } from "node:stream";
import type { ByteSource, OutputSink, SinkCloseResult } from "../core/types";

export class NullSink implements OutputSink {
  bytes = 0;

  write(chunk: string): void {
    this.bytes += chunk.length;
  }

  close(): SinkCloseResult {
    return { kind: "none", size: this.bytes, mime: "text/plain" };
  }

  abort(): void {
    this.bytes = 0;
  }
}

export const makeSource = (path: string): ByteSource => ({
  size: statSync(path).size,
  stream: () =>
    Readable.toWeb(createReadStream(path)) as unknown as ReadableStream<Uint8Array>,
});

export const generateCsv = (path: string, targetBytes: number): number => {
  const fd = openSync(path, "w");
  const header = "id,name,email,city,status,amount,note,created_at\r\n";
  writeSync(fd, header);

  let bytes = Buffer.byteLength(header);
  let rows = 0;
  const blockRows = 2000;
  const block: string[] = [];

  while (bytes < targetBytes) {
    block.length = 0;
    for (let index = 0; index < blockRows; index += 1) {
      const id = rows + index;
      block.push(
        `${id},Person ${id},person${id}@example.com,City ${id % 97},${id % 3 === 0 ? "active" : "pending"},${(id * 1.25).toFixed(2)},"note, with comma ${id}",2026-01-01T00:00:00Z\r\n`,
      );
    }
    const text = block.join("");
    writeSync(fd, text);
    bytes += Buffer.byteLength(text);
    rows += blockRows;
  }

  closeSync(fd);
  return rows;
};

export const generateJson = (path: string, targetBytes: number): number => {
  const fd = openSync(path, "w");
  writeSync(fd, "[");
  let bytes = 1;
  let rows = 0;
  const blockRows = 2000;

  while (bytes < targetBytes) {
    const block: string[] = [];
    for (let index = 0; index < blockRows; index += 1) {
      const id = rows + index;
      block.push(
        `${rows + index === 0 ? "" : ","}{"id":${id},"name":"Person ${id}","email":"person${id}@example.com","city":"City ${id % 97}","status":"${id % 3 === 0 ? "active" : "pending"}","amount":${(id * 1.25).toFixed(2)},"note":"note, with comma ${id}","created_at":"2026-01-01T00:00:00Z"}`,
      );
    }
    const text = block.join("");
    writeSync(fd, text);
    bytes += Buffer.byteLength(text);
    rows += blockRows;
  }

  writeSync(fd, "]");
  closeSync(fd);
  return rows;
};

export const formatMb = (bytes: number): string =>
  `${(bytes / 1024 / 1024).toFixed(1)} MB`;
