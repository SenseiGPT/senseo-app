import { nativeApi } from './native';
export interface EventDto {
  id: string; clubId: string; title: string; eventDate: string; location?: string;
  description?: string; status: string; participantCount: number; createdAt: string; startTime?: string; endTime?: string;
}
export interface MediaPhoto { id: string; mediaKind: string; createdAt: string }
export interface TournamentPhoto extends MediaPhoto { title: string; caption?: string; capturedAt?: string }
export type AttendanceStatus = 'REGISTERED' | 'PRESENT' | 'ABSENT' | 'EXCUSED' | 'LATE';
export interface RosterEntry { athleteId: string; firstName: string; lastName: string; attendanceStatus: AttendanceStatus; revision: number | null }
export interface SessionPlan { revision: number; programGroup: string; sessionType: string; items: {id: string; exerciseName: string; durationMin?: number; notes?: string; sequenceOrder: number}[] }
export interface Attendance { athleteId: string; attendanceStatus: AttendanceStatus; revision: number }
export interface GenerateTrainingRequest { year: number; month: number; programGroup: string; trainingDays: string[]; startTime: string; endTime: string; location: string }
export type ExerciseCategory = 'KIHON' | 'KATA' | 'KUMITE' | 'CONDITIONING' | 'WARMUP';
export interface ExerciseRequest { name: string; category: ExerciseCategory; description: string }
export interface Exercise extends ExerciseRequest { id: string; clubId: string; createdAt: string }
export const athletesApi = nativeApi(services => services);
export const paymentsApi = nativeApi(services => services.payments);
export const tournamentsApi = nativeApi(services => services.tournaments);
export const documentsApi = nativeApi(services => services.documents);
export const tournamentPhotosApi = nativeApi(services => services.tournamentPhotos);
export const photosApi = nativeApi(services => services.photos);
export const exercisesApi = nativeApi(services => services.exercises);
export const trainingApi = nativeApi(services => services.training);
