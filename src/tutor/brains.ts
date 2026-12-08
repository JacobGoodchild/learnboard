import type { BrainId } from '../core/settings';
import { createDemoBrain } from './demoBrain';
import type { TutorBrain } from './types';

const cache = new Map<BrainId, TutorBrain>();

/** Brains that need loading (models) register themselves here once ready. */
export function registerBrain(id: BrainId, brain: TutorBrain) {
  cache.set(id, brain);
}

export function brainFor(id: BrainId): TutorBrain | null {
  if (id === 'demo') {
    if (!cache.has('demo')) cache.set('demo', createDemoBrain());
    return cache.get('demo')!;
  }
  return cache.get(id) ?? null;
}
