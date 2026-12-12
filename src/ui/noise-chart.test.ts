import { expect, test, vi } from "vitest";
import { drawNoiseCurve } from "./charts";
import type { ChartColors } from "./canvas";

test("an unobserved result at the cap is a cross, while an observed result there is a circle", () => {
  const ctx = {
    beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), fillRect: vi.fn(), fillText: vi.fn(),
    moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn(), save: vi.fn(), restore: vi.fn(),
    translate: vi.fn(), rotate: vi.fn(),
  };
  const colors: ChartColors = {
    surface: "white", grid: "gray", axis: "black", text: "black", muted: "black",
    accent: "black", accentText: "black", danger: "black", ok: "black", warn: "black",
  };
  drawNoiseCurve(ctx as unknown as CanvasRenderingContext2D, 400, 240, colors, [
    { noise: 1, traces: 100, cap: 100 },
    { noise: 2, traces: null, cap: 100 },
  ]);

  expect(ctx.arc).toHaveBeenCalledTimes(1);
  expect(ctx.fill).toHaveBeenCalledTimes(1);
  const [circleX, capY] = ctx.arc.mock.calls[0] as number[];
  const cross = [...ctx.moveTo.mock.calls.slice(-2), ...ctx.lineTo.mock.calls.slice(-2)] as number[][];
  const [oneStart, twoStart, oneEnd, twoEnd] = cross;
  expect(oneStart[0]).toBeGreaterThan(circleX);
  expect(twoStart).toEqual([oneStart[0] + 8, capY - 4]);
  expect(oneEnd).toEqual([twoStart[0], capY + 4]);
  expect(twoEnd).toEqual([oneStart[0], capY + 4]);
});
