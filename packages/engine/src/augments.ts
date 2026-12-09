import type { AugmentDefinition } from './types.js';

const registry = new Map<string, AugmentDefinition>();

export function registerAugment(def: AugmentDefinition): void {
  registry.set(def.id, def);
}

export function unregisterAugment(id: string): boolean {
  return registry.delete(id);
}

export function getAugment(id: string): AugmentDefinition | undefined {
  return registry.get(id);
}

export function listAugments(): AugmentDefinition[] {
  return Array.from(registry.values()).sort((a, b) => a.id.localeCompare(b.id));
}
