import { describe, expect, it } from "vitest";
import { DEFAULT_PARTICLES, PARTICLE_PRESETS, sampleParticles } from "./particles";

describe("partículas na linha do tempo", () => {
  it("gera a quantidade escolhida e permite desligar a emissão", () => {
    expect(sampleParticles({ ...DEFAULT_PARTICLES, count: 35 }, 1, 640, 480)).toHaveLength(35);
    expect(sampleParticles({ ...DEFAULT_PARTICLES, count: 0 }, 1, 640, 480)).toEqual([]);
  });
  it("repete a mesma pose depois de voltar na linha do tempo", () => {
    const before = structuredClone(sampleParticles(DEFAULT_PARTICLES, 1, 640, 480));
    expect(sampleParticles(DEFAULT_PARTICLES, 2, 640, 480)).not.toEqual(before);
    expect(sampleParticles(DEFAULT_PARTICLES, 1, 640, 480)).toEqual(before);
  });
  it("velocidade zero e gravidade zero mantêm as posições", () => {
    const settings = { ...DEFAULT_PARTICLES, count: 1, speed: 0, gravity: 0 };
    const a = sampleParticles(settings, 0, 640, 480)[0];
    const b = sampleParticles(settings, 1, 640, 480)[0];
    expect(a).toBeDefined();
    expect(b?.x).toBe(a?.x);
    expect(b?.y).toBe(a?.y);
  });
  it("neve cai e faíscas sobem", () => {
    const snow = { ...PARTICLE_PRESETS.snow, count: 1, spread: 0, gravity: 0 };
    const sparks = { ...DEFAULT_PARTICLES, count: 1, spread: 0, gravity: 0 };
    const falling = sampleParticles(snow, 1, 640, 480)[0];
    const rising = sampleParticles(sparks, 1, 640, 480)[0];
    expect(falling?.y ?? -Infinity).toBeGreaterThan(-240);
    expect(rising?.y ?? Infinity).toBeLessThan(232);
  });
});