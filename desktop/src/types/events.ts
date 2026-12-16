import type { BeltRank } from './api';

export interface BeltExam {
  id: string;
  clubId: string;
  title: string;
  examDate: string;
  location: string;
  revision: number;
  completedAt: string | null;
}
export type ExamOutcome = 'PASSED' | 'FAILED' | 'ABSENT';

export interface ExamParticipant {
  athleteId: string;
  name: string;
  currentRank: BeltRank;
  rankBeforeExam?: BeltRank | null;
  targetRank: BeltRank;
  examPaid: boolean;
  beltPaid: boolean;
  outcome: ExamOutcome | null;
}
export interface ExamDetail {
  exam: BeltExam;
  prices: Partial<Record<BeltRank, {examFee: number; beltPrice: number}>>;
  participants: ExamParticipant[];
}
export interface Camp {
  id: string;
  clubId: string;
  title: string;
  startDate: string;
  endDate: string;
  location: string;
  campFee: number;
  examId: string | null;
  revision: number;
}
export type CampRequest = Pick<Camp, 'title' | 'startDate' | 'endDate' | 'location' | 'campFee'>;
export interface CampParticipant {
  athleteId: string;
  name: string;
  feeAmount: number;
  feePaid: boolean;
  roomId: string | null;
  notes: string | null;
}
export interface CampRoom { id: string; name: string; capacity: number; notes: string | null }
export interface CampDetail { camp: Camp; participants: CampParticipant[]; rooms: CampRoom[] }
export interface TravelVehicle {
  driverAthleteId?: string | null;
  label: string;
  driverName: string;
  driverPhone: string | null;
  passengerSeats: number;
  departure: string | null;
  notes: string | null;
}
export interface EventPerson { athleteId: string; name: string }
export interface TravelPlan {
  revision: number;
  vehicles: Record<string, TravelVehicle>;
  assignments: Record<string, string>;
  people: EventPerson[];
}
export type EventScope = 'camps' | 'tournaments';
