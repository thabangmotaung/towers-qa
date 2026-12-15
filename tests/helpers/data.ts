import { test } from '@playwright/test';

export interface Tower {
  id: number;
  name: string;
  height_m: number;
  status: string;
}

export interface Summary {
  total: number;
  tallCount: number;
  activeCount: number;
  avgHeight: number;
}

/** Unique tower name so tests never collide on UNIQUE(name). */
export const uniqueName = (prefix = 'T'): string =>
  `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;

/**
 * Known-defect marker.
 * Default: test.fail(), so the suite is green while the bug exists and turns
 * RED when someone fixes it (prompting removal of the marker).
 * STRICT=1: runs as a normal test, so every defect shows as a failure.
 */
export const defect: typeof test = process.env.STRICT
  ? test
  : (test.fail as unknown as typeof test);