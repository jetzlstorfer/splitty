import type { ReceiptDraft } from "./receipt";
import { RECEIPT_ASSET_PATH, RECEIPT_CACHE, receiptAssets } from "./receiptAssets";
import { findReceiptRegion, type ReceiptRegion } from "./receiptImage";
import workerUrl from "./receipt.worker.ts?worker&url";

export type OcrProgress = { phase: "download"; progress: number } | { phase: "prepare" | "recognize" };
export type OcrMessage =
  | { type: "recognize" }
  | { type: "result"; draft: ReceiptDraft }
  | { type: "error" };

const assetUrls = [workerUrl, ...receiptAssets.map((name) => `${RECEIPT_ASSET_PATH}/${name}`)];
const validAsset = (response?: Response) => response?.ok && !response.headers.get("content-type")?.includes("text/html");
// Immutable same-origin files: a module import may send Origin where the download fetch didn't.
const matchAsset = (cache: Cache, url: string) => cache.match(url, { ignoreVary: true });

export async function receiptScannerReady(): Promise<boolean> {
  const cache = await caches.open(RECEIPT_CACHE);
  const responses = await Promise.all(assetUrls.map((url) => matchAsset(cache, url)));
  return responses.every(validAsset);
}

export async function downloadReceiptScanner(signal: AbortSignal, progress: (value: OcrProgress) => void): Promise<void> {
  const cache = await caches.open(RECEIPT_CACHE);
  for (const [index, url] of assetUrls.entries()) {
    signal.throwIfAborted();
    progress({ phase: "download", progress: index / assetUrls.length });
    if (validAsset(await matchAsset(cache, url))) continue;
    let response: Response;
    try {
      response = await fetch(url, { signal });
    } catch (cause) {
      signal.throwIfAborted();
      throw new Error("Could not download the scanner. Connect to the internet and try again; manual entry still works.", { cause });
    }
    if (!validAsset(response)) {
      throw new Error("Could not download the scanner. Connect to the internet and try again; manual entry still works.");
    }
    try {
      await cache.put(url, response);
    } catch (cause) {
      signal.throwIfAborted();
      throw new Error("Scanner storage is unavailable. Check your browser storage settings; manual entry still works.", { cause });
    }
  }
  signal.throwIfAborted();
}

async function prepareImage(file: File, signal: AbortSignal): Promise<ImageData> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    throw new Error("Choose a JPEG, PNG or WebP receipt photo.");
  }
  if (file.size > 20 * 1024 * 1024) throw new Error("The receipt photo is too large. Choose an image under 20 MB.");
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file);
  } catch (cause) {
    throw new Error("Could not read this receipt. Try a clearer photo or enter it manually.", { cause });
  }
  try {
    signal.throwIfAborted();
    const region = locateReceipt(image);
    const sourceX = region ? region.left * image.width : 0;
    const sourceY = region ? region.top * image.height : 0;
    const sourceWidth = region ? (region.right - region.left) * image.width : image.width;
    const sourceHeight = region ? (region.bottom - region.top) * image.height : image.height;
    const scale = Math.min(1, 1600 / Math.max(sourceWidth, sourceHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(sourceWidth * scale));
    canvas.height = Math.max(1, Math.round(sourceHeight * scale));
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Could not read this receipt. Try a clearer photo or enter it manually.");
    context.fillStyle = "white";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  } finally { image.close(); }
}

function locateReceipt(image: ImageBitmap): ReceiptRegion | undefined {
  const scale = Math.min(1, 400 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return undefined;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return findReceiptRegion(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
}

// Only completed, idle workers are shared. Cancellation must never terminate another scan.
let idleWorker: Worker | undefined;
let idleTimer: number | undefined;
function releaseIdleWorker() {
  clearTimeout(idleTimer);
  idleWorker?.terminate();
  idleWorker = undefined;
}

export async function scanReceipt(file: File, signal: AbortSignal, progress: (value: OcrProgress) => void): Promise<ReceiptDraft> {
  progress({ phase: "prepare" });
  const image = await prepareImage(file, signal);
  signal.throwIfAborted();
  clearTimeout(idleTimer);
  const worker = idleWorker ?? new Worker(workerUrl, { type: "module" });
  idleWorker = undefined;
  let cleanup: (() => void) | undefined;
  try {
    const draft = await new Promise<ReceiptDraft>((resolve, reject) => {
      const abort = () => reject(new DOMException("Receipt scan cancelled", "AbortError"));
      const fail = () => reject(new Error("Could not read this receipt. Try a clearer photo or enter it manually."));
      const timer = window.setTimeout(() => reject(new Error("Scanning took too long. Try a smaller, clearer photo or enter it manually.")), 120_000);
      signal.addEventListener("abort", abort, { once: true });
      cleanup = () => {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        worker.onmessage = worker.onerror = worker.onmessageerror = null;
      };
      worker.onerror = worker.onmessageerror = fail;
      worker.onmessage = ({ data }: MessageEvent<OcrMessage>) => {
        if (data.type === "recognize") progress({ phase: "recognize" });
        else if (data.type === "result") resolve(data.draft);
        else fail();
      };
      worker.postMessage(image, [image.data.buffer]);
    });
    signal.throwIfAborted();
    releaseIdleWorker();
    idleWorker = worker;
    idleTimer = window.setTimeout(releaseIdleWorker, 60_000);
    return draft;
  } catch (error) {
    worker.terminate();
    throw error;
  } finally {
    cleanup?.();
  }
}
