import { describe, expect, it } from "vitest";
import { grayscalePixels } from "@/lib/pdf-client";

describe("grayscalePixels", () => {
  it("grey mode makes r=g=b and keeps alpha", () => {
    const data = new Uint8ClampedArray([255, 0, 0, 255, 0, 128, 255, 128]);
    grayscalePixels(data, "grey");
    expect(data[0]).toBe(data[1]);
    expect(data[1]).toBe(data[2]);
    expect(data[0]).toBe(54); // 0.2126 * 255
    expect(data[3]).toBe(255);
    expect(data[4]).toBe(data[5]);
    expect(data[5]).toBe(data[6]);
    expect(data[7]).toBe(128);
  });

  it("bw mode forces pure black or white", () => {
    const data = new Uint8ClampedArray([
      255, 255, 255, 255, // white stays white
      0, 0, 0, 255, // black stays black
      200, 220, 255, 255, // pale blue drops to white
      180, 30, 30, 255, // strong red goes black
    ]);
    grayscalePixels(data, "bw");
    expect([...data.slice(0, 3)]).toEqual([255, 255, 255]);
    expect([...data.slice(4, 7)]).toEqual([0, 0, 0]);
    expect([...data.slice(8, 11)]).toEqual([255, 255, 255]);
    expect([...data.slice(12, 15)]).toEqual([0, 0, 0]);
  });
});
