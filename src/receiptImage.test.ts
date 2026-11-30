import { describe, expect, it } from "vitest";
import { findReceiptRegion } from "./receiptImage";

type Colour = [number, number, number];

function photo(width: number, height: number, colour: (x: number, y: number) => Colour): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) pixels.set([...colour(x, y), 255], (y * width + x) * 4);
  }
  return pixels;
}

describe("receipt photo preprocessing", () => {
  const onPaper = (x: number, y: number) => x >= 60 && x < 140 && y >= 20 && y < 130;
  const printed = (x: number, y: number) => x >= 70 && x < 130 && y % 10 < 3;

  it.each<[string, Colour]>([["white", [235, 232, 225]], ["warm-lit", [230, 195, 150]]])(
    "crops %s paper on a wooden table", (_, paper) => {
      const pixels = photo(200, 150, (x, y) => onPaper(x, y) ? printed(x, y) ? [30, 30, 30] : paper : [120, 80, 40]);
      const region = findReceiptRegion(pixels, 200, 150);
      expect(region).toBeDefined();
      expect(region!.left).toBeCloseTo(0.3, 1);
      expect(region!.right).toBeCloseTo(0.7, 1);
      expect(region!.top).toBeCloseTo(0.13, 1);
      expect(region!.bottom).toBeCloseTo(0.87, 1);
    }
  );

  it("keeps the whole photo when no background can be told apart", () => {
    expect(findReceiptRegion(photo(100, 80, () => [240, 240, 240]), 100, 80)).toBeUndefined();
    expect(findReceiptRegion(photo(100, 80, () => [40, 30, 20]), 100, 80)).toBeUndefined();
  });

});
