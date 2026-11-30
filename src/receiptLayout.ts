import type { OcrResultItem } from "@paddleocr/paddleocr-js";
import { extractReceipt, type ReceiptDraft } from "./receipt";

/** Paddle detects boxes, not rows: e.g. a total label and its right-aligned amount are separate boxes. */
export function extractPaddleReceipt(items: OcrResultItem[]): ReceiptDraft {
  const boxes = items.filter(({ text, poly }) => text.trim() && poly.length).map(({ text, score, poly }) => {
    const top = Math.min(...poly.map((point) => point[1]));
    const bottom = Math.max(...poly.map((point) => point[1]));
    return { text, confidence: score * 100, left: Math.min(...poly.map((point) => point[0])),
      centre: (top + bottom) / 2, height: bottom - top };
  }).sort((a, b) => a.centre - b.centre);

  const rows: (typeof boxes)[] = [];
  for (const box of boxes) {
    const row = rows.find(([first]) => Math.abs(box.centre - first.centre) < Math.min(box.height, first.height) / 2);
    if (row) row.push(box);
    else rows.push([box]);
  }
  const lines = rows.map((row) => row.sort((a, b) => a.left - b.left));
  const text = lines.map((row) => row.map((box) => box.text).join(" ")).join("\n");
  console.log("OCRRAW", JSON.stringify(boxes.map(({ text, confidence, left, centre, height }) => [text, Math.round(confidence), Math.round(left), Math.round(centre), Math.round(height)])));
  const confidence = boxes.length ? boxes.reduce((sum, box) => sum + box.confidence, 0) / boxes.length : 0;
  return extractReceipt(text, confidence, lines);
}
