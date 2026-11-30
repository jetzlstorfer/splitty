// Bump together when changing the OCR runtime or models.
export const RECEIPT_ASSET_PATH = "/receipt-ocr-v2";
export const RECEIPT_CACHE = "splitty-receipt-ocr-v2";
export const detectionModel = "PP-OCRv6_tiny_det";
export const recognitionModel = "PP-OCRv6_tiny_rec";
export const ortFiles = ["ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"] as const;
export const receiptAssets = [`${detectionModel}.tar`, `${recognitionModel}.tar`, ...ortFiles];
