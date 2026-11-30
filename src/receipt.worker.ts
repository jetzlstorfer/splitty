import { PaddleOCR } from "@paddleocr/paddleocr-js";
import cv from "@techstark/opencv-js";
import { detectionModel, recognitionModel, RECEIPT_ASSET_PATH } from "./receiptAssets";
import { extractPaddleReceipt } from "./receiptLayout";
import type { OcrMessage } from "./receiptOcr";

const send = (message: OcrMessage) => self.postMessage(message);
const base = new URL(`${RECEIPT_ASSET_PATH}/`, self.location.origin).href;
let engine: ReturnType<typeof PaddleOCR.create> | undefined;

self.onmessage = async ({ data }: MessageEvent<ImageData>) => {
  try {
    engine ??= PaddleOCR.create({
      textDetectionModelName: detectionModel, textDetectionModelAsset: { url: `${base}${detectionModel}.tar` },
      textRecognitionModelName: recognitionModel, textRecognitionModelAsset: { url: `${base}${recognitionModel}.tar` },
      ortOptions: { backend: "wasm", wasmPaths: base, numThreads: 1 }
    });
    const ocr = await engine;
    send({ type: "recognize" });
    // A Mat skips the SDK's DOM canvas adapter and uses the OpenCV instance it just initialized.
    const image = cv.matFromImageData(data);
    try {
      const [result] = await ocr.predict(image);
      send({ type: "result", draft: extractPaddleReceipt(result.items) });
    } finally { image.delete(); }
  } catch {
    send({ type: "error" });
  }
};
