import { expect, test } from 'vitest';
import { formatSimulationTopic, SIMULATIONS, simulationPath } from '../src/lib/simulations.ts';
import { isTopicCode } from '../src/lib/syllabus.ts';

test('the simulation registry has unique slugs, valid syllabus topics, and card copy', () => {
  const slugs = SIMULATIONS.map(sim => sim.slug);
  expect(slugs).toContain('orbit');
  expect(new Set(slugs).size).toBe(slugs.length);
  for (const sim of SIMULATIONS) {
    expect(isTopicCode(sim.topicCode)).toBe(true);
    expect(sim.name.trim()).not.toBe('');
    expect(sim.description.trim()).not.toBe('');
  }
});

test('simulation topics and routes use the syllabus name and Resources path', () => {
  expect(formatSimulationTopic('D1')).toBe('D1: Gravitational Fields');
  expect(simulationPath('orbit')).toBe('/resources/simulations/orbit');
});
