import { PDFDocument } from "pdf-lib";
import { readUriBytes } from "./readBytes";

/** Reads just the page count of a picked PDF, without uploading it. */
export async function readPdfPageCount(uri: string): Promise<number> {
  const bytes = await readUriBytes(uri);
  const document = await PDFDocument.load(bytes, { ignoreEncryption: true });
  return document.getPageCount();
}
