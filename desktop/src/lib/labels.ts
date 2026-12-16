import { DocumentType, TournamentType } from '../types/api';

export const documentTypeLabel: Record<DocumentType, string> = {
  PHOTO: 'Снимка',
  WAIVER: 'Декларация',
  MEDICAL_CERTIFICATE: 'Медицинско свидетелство',
  ID_COPY: 'Копие на документ за самоличност',
  FEDERATION_LICENSE: 'Федерационен лиценз',
  GENERATED_REPORT: 'Генериран отчет',
  OTHER: 'Друго',
};

export const tournamentTypeLabel: Record<TournamentType, string> = {
  LOCAL: 'Местен', REGIONAL: 'Регионален', NATIONAL: 'Национален',
  INTERNATIONAL: 'Международен', WORLD: 'Световен',
};

export const attendanceLabel: Record<string, string> = {
  REGISTERED: 'Записан', PRESENT: 'Присъства', ABSENT: 'Отсъства',
  EXCUSED: 'Извинен', LATE: 'Закъснял',
};

export const eventStatusLabel: Record<string, string> = {
  SCHEDULED: 'Планирано', COMPLETED: 'Приключило', CANCELLED: 'Отменено',
  IN_PROGRESS: 'В ход', DRAFT: 'Чернова',
};

export const trainingGroupLabel: Record<string, string> = {
  BIG_GROUP: 'Голяма група', SMALL_GROUP: 'Малка група',
};

export const weekdayLabel: Record<string, string> = {
  MONDAY: 'Пон', TUESDAY: 'Вто', WEDNESDAY: 'Сря', THURSDAY: 'Чет',
  FRIDAY: 'Пет', SATURDAY: 'Съб', SUNDAY: 'Нед',
};

export const invitationRoleLabel: Record<string, string> = {
  ASSISTANT: 'Асистент', ADMIN: 'Администратор', COACH: 'Треньор',
};

export const invitationStatusLabel: Record<string, string> = {
  PENDING: 'Чакаща', ACCEPTED: 'Приета', EXPIRED: 'Изтекла', REVOKED: 'Отменена',
};
