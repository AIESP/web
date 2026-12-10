export const MAX_STEP_CYCLES = 5_000_000;

export function validStepCycles(cycles) {
  return Number.isSafeInteger(cycles) && cycles > 0 && cycles <= MAX_STEP_CYCLES;
}

export function validRtcEpoch(unixMs) {
  return Number.isSafeInteger(unixMs) && unixMs >= 0 && unixMs <= 8_640_000_000_000_000;
}

export function guestClock(cycle, clockHz) {
  if (!Number.isSafeInteger(cycle) || cycle < 0 || !Number.isFinite(clockHz) || clockHz <= 0) {
    throw new RangeError('Invalid emulator clock.');
  }
  return { cycle, clockHz, time: cycle / clockHz };
}
