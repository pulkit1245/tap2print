import { requireNativeModule } from "expo-modules-core";

export interface MemoryPrintModule {
  /**
   * Opens the Android system print dialog with a PDF held only in memory.
   * The base64 string is decoded inside the native module; it is never written
   * to a file, shared, or handed to another app.
   */
  printPdf(base64: string, jobName: string): Promise<void>;
}

const MemoryPrint = requireNativeModule<MemoryPrintModule>("MemoryPrint");

export default MemoryPrint;
