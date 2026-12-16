import type { AthleteRegistrationRequest, AthleteResponse, AthleteUpdateRequest, GuardianRequest, GuardianResponse, GuardianUpdateRequest, PaymentResponse, PaymentMarkRequest, DocumentResponse, DocumentType } from '../types/api';
import type { EventDto, Exercise, ExerciseRequest, SessionPlan, RosterEntry, Attendance, AttendanceStatus, GenerateTrainingRequest } from './services';
import type { TournamentResponse, TournamentRequest, TournamentEntryResponse, TournamentEntryRequest, TournamentEntryUpdateRequest } from '../types/api';
import type { EventScope, TravelPlan, TravelVehicle } from '../types/events';
import type { TournamentPhoto } from './services';
import type { BeltRank } from '../types/api';
import type { BeltExam, ExamDetail, ExamParticipant, ExamOutcome } from '../types/events';
import type { Camp, CampDetail, CampParticipant, CampRequest, CampRoom } from '../types/events';

export interface LocalMemberTransport {
  memberProfile<T>(input: Record<string, unknown>): Promise<T>;
  memberPhoto(id: string): Promise<string>;
  saveMemberPhoto(id: string, file: File): Promise<{ id: string }>;
  payments<T>(input: Record<string, unknown>): Promise<T>;
  training<T>(input: Record<string, unknown>): Promise<T>;
  tournaments<T>(input: Record<string, unknown>): Promise<T>;
  exams<T>(input: Record<string, unknown>): Promise<T>;
  camps<T>(input: Record<string, unknown>): Promise<T>;
  uploadTournamentPhoto(id: string, file: File): Promise<TournamentPhoto>;
  documents<T>(input: Record<string, unknown>): Promise<T>;
  uploadDocument<T>(input: Record<string, unknown>, file: File): Promise<T>;
  downloadDocument(input: { id: string; fileName: string }): Promise<boolean>;
}

export function localAthletes(transport: LocalMemberTransport) {
  const photoContent = async (photoId: string, operation: 'photo-content' | 'photo-thumbnail') => {
    const result = await transport.tournaments<{ data: string; contentType: string }>({ operation, photoId });
    return new Blob([Uint8Array.from(atob(result.data), character => character.charCodeAt(0))], { type: result.contentType });
  };
  const eventInput = (scope: EventScope, id: string) => ({ [scope === 'camps' ? 'campId' : 'tournamentId']: id });
  return {
    camps: {
      list: () => transport.camps<Camp[]>({ operation: 'list' }),
      detail: (id: string) => transport.camps<CampDetail>({ operation: 'detail', id }),
      create: (input: CampRequest) => transport.camps<CampDetail>({ ...input, operation: 'create' }),
      participant: (id: string, revision: number, row: Omit<CampParticipant, 'name'>) => transport.camps<CampDetail>({ ...row, id, revision, operation: 'participant' }),
      removeParticipant: (id: string, revision: number, athleteId: string) => transport.camps<CampDetail>({ id, revision, athleteId, operation: 'remove-participant' }),
      room: (id: string, revision: number, row: CampRoom) => transport.camps<CampDetail>({ ...row, id, revision, roomId: row.id, operation: 'room' }),
      removeRoom: (id: string, revision: number, roomId: string) => transport.camps<CampDetail>({ id, revision, roomId, operation: 'remove-room' }),
      exam: (id: string, revision: number, examId: string | null) => transport.camps<CampDetail>({ id, revision, examId, operation: 'exam' }),
      createExam: (id: string, revision: number, input: {title: string; examDate: string; location: string}) => transport.camps<CampDetail>({ ...input, id, revision, operation: 'create-exam' }),
    },
    exams: {
      list: () => transport.exams<BeltExam[]>({ operation: 'list' }),
      detail: (id: string) => transport.exams<ExamDetail>({ operation: 'detail', id }),
      create: (input: Pick<BeltExam, 'title' | 'examDate' | 'location'>) => transport.exams<ExamDetail>({ ...input, operation: 'create' }),
      price: (id: string, rank: BeltRank, revision: number, examFee: number, beltPrice: number) => transport.exams<ExamDetail>({ operation: 'price', id, rank, revision, examFee, beltPrice }),
      participant: (id: string, athleteId: string, revision: number, targetRank: BeltRank) => transport.exams<ExamDetail>({ operation: 'participant', id, athleteId, revision, targetRank }),
      remove: (id: string, athleteId: string, revision: number) => transport.exams<ExamDetail>({ operation: 'remove', id, athleteId, revision }),
      payment: (id: string, row: ExamParticipant, revision: number, payment: 'examPaid' | 'beltPaid') => transport.exams<ExamDetail>({ operation: 'payment', id, athleteId: row.athleteId, revision, examPaid: row.examPaid, beltPaid: row.beltPaid, [payment]: !row[payment] }),
      complete: (id: string, revision: number, results: {athleteId: string; outcome: ExamOutcome}[]) => transport.exams<ExamDetail>({ operation: 'complete', id, revision, results }),
    },
    tournamentPhotos: {
      list: (id: string) => transport.tournaments<TournamentPhoto[]>({ operation: 'photos', id }),
      content: (photoId: string) => photoContent(photoId, 'photo-content'),
      thumbnail: (photoId: string) => photoContent(photoId, 'photo-thumbnail'),
      upload: (id: string, file: File) => {
        if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 16 * 1024 * 1024) throw new Error('Избери JPG или PNG снимка до 16 MB.');
        return transport.uploadTournamentPhoto(id, file);
      },
    },
    eventPlanning: {
      travel: (scope: EventScope, id: string) => transport[scope]<TravelPlan>({ id, operation: 'travel' }),
      vehicle: (scope: EventScope, id: string, vehicleId: string, revision: number, vehicle: TravelVehicle) =>
        transport[scope]<TravelPlan>({ id, ...vehicle, vehicleId, revision, operation: 'vehicle' }),
      assign: (scope: EventScope, id: string, athleteId: string, revision: number, vehicleId: string | null) =>
        transport[scope]<TravelPlan>({ id, athleteId, revision, vehicleId, operation: 'assign' }),
      removeVehicle: (scope: EventScope, id: string, vehicleId: string, revision: number) =>
        transport[scope]<TravelPlan>({ id, vehicleId, revision, operation: 'remove-vehicle' }),
      documents: (scope: EventScope, id: string) => {
        return transport.documents<DocumentResponse[]>({ operation: 'list', ...eventInput(scope, id) });
      },
      upload: (scope: EventScope, id: string, title: string, file: File, athleteId: string, note: string) => {
        return transport.uploadDocument<DocumentResponse>({ title, type: 'OTHER', ...eventInput(scope, id), member: athleteId || undefined, note }, file);
      },
    },
    async getAll() {
      const members: AthleteResponse[] = [];
      for (let page = 0; ; page++) {
        const result = await transport.memberProfile<{ items: AthleteResponse[]; hasNext: boolean }>({ operation: 'list', page });
        members.push(...result.items);
        if (!result.hasNext) return members;
      }
    },
    getById: (id: string) => transport.memberProfile<AthleteResponse>({ operation: 'get', id }),
    create: (input: AthleteRegistrationRequest) => transport.memberProfile<AthleteResponse>({ ...input, operation: 'save' }),
    update: (id: string, input: AthleteUpdateRequest) => transport.memberProfile<AthleteResponse>({ ...input, operation: 'save', id }),
    getGuardians: (id: string) => transport.memberProfile<GuardianResponse[]>({ operation: 'guardians', id }),
    addGuardian: (id: string, input: GuardianRequest) => transport.memberProfile<GuardianResponse>({ ...input, operation: 'save-guardian', id }),
    updateGuardian: (id: string, guardianId: string, input: GuardianUpdateRequest) => transport.memberProfile<GuardianResponse>({ ...input, operation: 'save-guardian', id, guardianId }),
    getPayments: (id: string) => transport.payments<PaymentResponse[]>({ operation: 'history', member: id }),
    getDocuments: (id: string) => transport.documents<DocumentResponse[]>({ operation: 'list', member: id }),
    getTournaments: (member: string) => transport.tournaments<TournamentEntryResponse[]>({ operation: 'history', member }),
    tournaments: {
      getAll: () => transport.tournaments<TournamentResponse[]>({ operation: 'list' }),
      getById: (id: string) => transport.tournaments<TournamentResponse>({ operation: 'get', id }),
      create: (input: TournamentRequest) => transport.tournaments<TournamentResponse>({ ...input, operation: 'create' }),
      getEntries: (id: string) => transport.tournaments<TournamentEntryResponse[]>({ operation: 'entries', id }),
      addEntry: (id: string, input: TournamentEntryRequest) => transport.tournaments<TournamentEntryResponse>({ ...input, operation: 'add-entry', id }),
      updateEntry: (id: string, entryId: string, input: TournamentEntryUpdateRequest) => transport.tournaments<TournamentEntryResponse>({ ...input, operation: 'update-entry', id, entryId }),
      removeEntry: async (id: string, entryId: string) => { await transport.tournaments({ operation: 'remove-entry', id, entryId }); },
    },
    documents: {
      getAll: () => transport.documents<DocumentResponse[]>({ operation: 'list' }),
      upload: (input: { athleteId?: string; type: DocumentType; file: File; title?: string; category?: string; expiresAt?: string; note?: string }) => {
        const { file, athleteId, ...fields } = input;
        return transport.uploadDocument<DocumentResponse>({ ...fields, member: athleteId }, file);
      },
      download: async (document: DocumentResponse) => { await transport.downloadDocument(document); },
      delete: async (id: string, revision: number) => { await transport.documents({ operation: 'archive', id, revision }); },
    },
    training: {
      getAll: () => transport.training<EventDto[]>({ operation: 'sessions' }),
      generate: (input: GenerateTrainingRequest) => transport.training<{ createdSessions: number; skippedExistingSessions: number }>({ ...input, operation: 'generate' }),
      getPlan: (id: string) => transport.training<SessionPlan>({ operation: 'plan', id }),
      getRoster: (id: string) => transport.training<RosterEntry[]>({ operation: 'roster', id }),
      getAttendance: (id: string) => transport.training<Attendance[]>({ operation: 'roster', id }),
      record: (id: string, athleteId: string, status: AttendanceStatus, revision?: number) => transport.training<Attendance>({ operation: 'record', id, athleteId, status, revision }),
    },
    exercises: {
      getAll: () => transport.training<Exercise[]>({ operation: 'exercises' }),
      create: (input: ExerciseRequest) => transport.training<Exercise>({ ...input, operation: 'create-exercise' }),
      addToSession: (id: string, input: { revision: number; exerciseId: string; durationMin?: number; notes?: string }) => transport.training<SessionPlan>({ ...input, operation: 'add-item', id }),
    },
    payments: {
      getByMonth: (month: string) => transport.payments<PaymentResponse[]>({ operation: 'month', month }),
      generate: (month: string) => transport.payments<number>({ operation: 'generate', month }),
      mark: (input: PaymentMarkRequest) => transport.payments<PaymentResponse>({ operation: 'mark', member: input.athleteId, month: input.payMonth, paid: input.paid }),
    },
    photos: {
      async get(id: string): Promise<Blob | null> {
        const encoded = await transport.memberPhoto(id);
        if (!encoded) return null;
        return new Blob([Uint8Array.from(atob(encoded), character => character.charCodeAt(0))], { type: 'image/jpeg' });
      },
      async upload(id: string, file: File) {
        if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 16 * 1024 * 1024) {
          throw new Error('Избери JPG или PNG снимка до 16 MB.');
        }
        return transport.saveMemberPhoto(id, file);
      },
    },
  };
}
