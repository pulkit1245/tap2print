import { bytesToBase64 } from "@/lib/base64";
import MemoryPrint from "../../modules/memory-print";

export interface Printer {
  print(bytes: Uint8Array, jobName: string): Promise<void>;
}

/**
 * Android system print dialog fed from memory. The PDF is base64-encoded only
 * for the native bridge; it never touches a file, share sheet, or open-with
 * intent.
 */
export const systemPrinter: Printer = {
  async print(bytes: Uint8Array, jobName: string): Promise<void> {
    await MemoryPrint.printPdf(bytesToBase64(bytes), jobName);
  }
};
