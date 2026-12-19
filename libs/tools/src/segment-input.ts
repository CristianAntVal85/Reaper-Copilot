import { z } from "zod";

/** Shortest segment the analyzer accepts, in seconds. */
export const MIN_SEGMENT_SEC = 0.5;

/** Optional time segment: both ends or neither. */
export const segmentShape = {
  startSec: z.number().finite().min(0).optional(),
  endSec: z.number().finite().optional(),
};

export function refineSegment(
  value: { startSec?: number | undefined; endSec?: number | undefined },
  ctx: z.RefinementCtx,
): void {
  const { startSec, endSec } = value;
  if ((startSec === undefined) !== (endSec === undefined)) {
    ctx.addIssue({
      code: "custom",
      message: "startSec and endSec go together: give both or neither",
    });
    return;
  }
  if (
    startSec !== undefined &&
    endSec !== undefined &&
    endSec - startSec < MIN_SEGMENT_SEC
  ) {
    ctx.addIssue({
      code: "custom",
      message: `the segment must last at least ${MIN_SEGMENT_SEC} s`,
    });
  }
}

export function segmentOptions(value: {
  startSec?: number | undefined;
  endSec?: number | undefined;
}): { startSec: number; endSec: number } | Record<string, never> {
  return value.startSec !== undefined && value.endSec !== undefined
    ? { startSec: value.startSec, endSec: value.endSec }
    : {};
}
