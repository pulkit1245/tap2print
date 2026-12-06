import { File } from "expo-file-system";

/** Reads a local file:// URI into memory, falling back to fetch for content://. */
export async function readUriBytes(uri: string): Promise<Uint8Array> {
  try {
    const file = new File(uri);
    if (file.exists) {
      return await file.bytes();
    }
  } catch {
    // Fall through to fetch for content:// and other providers.
  }
  const response = await fetch(uri);
  if (!response.ok) {
    throw new Error("Unable to read file");
  }
  return new Uint8Array(await response.arrayBuffer());
}
