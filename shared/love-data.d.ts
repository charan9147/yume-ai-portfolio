export type TierId =
  | 'friendship'
  | 'cute'
  | 'detectives'
  | 'anniversary'
  | 'perfect'
  | 'soulmate';

export interface Question {
  id: string;
  emoji: string;
  question: string;
  options: string[];
}

export interface ActivityDef {
  id: string;
  emoji: string;
  title: string;
  text: string;
  seconds?: number;
}

export interface Tier {
  id: TierId;
  min: number;
  max: number;
  emoji: string;
  title: string;
  badge: string;
  tagline: string;
  unlocks: boolean;
  accent: string;
  message: string;
}

export const TOTAL_QUESTIONS: number;
export const OPTIONS_PER_QUESTION: number;
export const POINTS_PER_MATCH: number;
export const CAKE_MIN_SCORE: number;
export const ROOM_CODE_LENGTH: number;
export const MAX_NAME_LENGTH: number;
export const ROOM_EXPIRY_DAYS: number;
export const QUESTIONS: Question[];
export const ACTIVITIES: ActivityDef[];
export const TIERS: Tier[];
export function tierForScore(score: number): Tier;
export function activityById(id: string): ActivityDef | undefined;
