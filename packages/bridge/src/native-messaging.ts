export const NATIVE_MESSAGE_MAX_BYTES = 1024 * 1024;

export function encodeNativeMessage(payload: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  if (body.length > NATIVE_MESSAGE_MAX_BYTES) {
    throw new Error("Native message exceeds the 1 MB host limit.");
  }
  const header = Buffer.alloc(4);
  header.writeUInt32LE(body.length, 0);
  return Buffer.concat([header, body]);
}

export function decodeNativeMessages(buffer: Buffer): { messages: unknown[]; rest: Buffer } {
  const messages: unknown[] = [];
  let offset = 0;
  while (offset + 4 <= buffer.length) {
    const length = buffer.readUInt32LE(offset);
    if (length > NATIVE_MESSAGE_MAX_BYTES) {
      throw new Error("Native message exceeds the 1 MB host limit.");
    }
    if (offset + 4 + length > buffer.length) {
      break;
    }
    const raw = buffer.subarray(offset + 4, offset + 4 + length).toString("utf8");
    messages.push(JSON.parse(raw) as unknown);
    offset += 4 + length;
  }
  return { messages, rest: buffer.subarray(offset) };
}
