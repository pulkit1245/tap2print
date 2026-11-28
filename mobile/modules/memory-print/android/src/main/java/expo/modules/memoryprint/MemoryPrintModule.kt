package expo.modules.memoryprint

import android.content.Context
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.FileOutputStream
import java.util.Base64

/**
 * Prints a PDF directly from a decoded in-memory byte array. There is no file
 * URI, content:// handoff, or share intent in this path.
 */
class MemoryPrintModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MemoryPrint")

    AsyncFunction("printPdf") { base64: String, jobName: String, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("E_NO_ACTIVITY", "No foreground activity to host the print dialog", null)
        return@AsyncFunction
      }
      val bytes = try {
        Base64.getDecoder().decode(base64)
      } catch (error: Exception) {
        promise.reject("E_DECODE", "Unable to decode document", error)
        return@AsyncFunction
      }
      if (bytes.isEmpty()) {
        promise.reject("E_EMPTY", "Document is empty", null)
        return@AsyncFunction
      }

      activity.runOnUiThread {
        try {
          val printManager = activity.getSystemService(Context.PRINT_SERVICE) as PrintManager
          val adapter = MemoryPdfAdapter(jobName, bytes)
          printManager.print(jobName, adapter, PrintAttributes.Builder().build())
          promise.resolve(null)
        } catch (error: Exception) {
          promise.reject("E_PRINT", "Unable to open the print dialog", error)
        }
      }
    }
  }
}

private class MemoryPdfAdapter(
  private val jobName: String,
  private val bytes: ByteArray
) : PrintDocumentAdapter() {
  override fun onLayout(
    oldAttributes: PrintAttributes?,
    newAttributes: PrintAttributes?,
    cancellationSignal: CancellationSignal?,
    callback: LayoutResultCallback?,
    extras: Bundle?
  ) {
    if (cancellationSignal?.isCanceled == true) {
      callback?.onLayoutCancelled()
      return
    }
    val info = PrintDocumentInfo.Builder(jobName)
      .setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT)
      .setPageCount(PrintDocumentInfo.PAGE_COUNT_UNKNOWN)
      .build()
    callback?.onLayoutFinished(info, true)
  }

  override fun onWrite(
    pages: Array<out PageRange>?,
    destination: ParcelFileDescriptor?,
    cancellationSignal: CancellationSignal?,
    callback: WriteResultCallback?
  ) {
    if (destination == null) {
      callback?.onWriteFailed("No print destination")
      return
    }
    Thread {
      try {
        FileOutputStream(destination.fileDescriptor).use { output ->
          output.write(bytes)
          output.flush()
        }
        if (cancellationSignal?.isCanceled == true) {
          callback?.onWriteCancelled()
        } else {
          callback?.onWriteFinished(arrayOf(PageRange.ALL_PAGES))
        }
      } catch (error: Exception) {
        callback?.onWriteFailed(error.message)
      }
    }.start()
  }
}
