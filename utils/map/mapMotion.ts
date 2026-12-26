import { prefersReducedMotion } from '../preferences/motion';

/** Leaflet falls back to an immediate setView when animate is false. */
export function mapMotionOptions(duration?: number) {
  if (prefersReducedMotion()) return { animate: false };
  return duration === undefined ? {} : { duration };
}
