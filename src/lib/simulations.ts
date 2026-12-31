import { TOPIC_BY_CODE } from './syllabus';
import type { TopicCode } from './syllabus';

export type SimulationIconId = 'orbit';

export interface SimulationEntry {
  readonly slug: string;
  readonly name: string;
  readonly topicCode: TopicCode;
  readonly icon: SimulationIconId;
  readonly description: string;
}

export const SIMULATIONS = Object.freeze<SimulationEntry[]>([
  Object.freeze({
    slug: 'orbit',
    name: 'Orbital Motion',
    topicCode: 'D1',
    icon: 'orbit',
    description: 'Adjust initial radius and velocity to simulate elliptical, parabolic, and hyperbolic orbits around a central mass.',
  }),
]);

export function simulationPath(slug: string): string {
  return `/resources/simulations/${slug}`;
}

export function formatSimulationTopic(topicCode: TopicCode): string {
  const topic = TOPIC_BY_CODE[topicCode];
  return `${topic.code}: ${topic.name}`;
}
