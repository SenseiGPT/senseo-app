import { AgeCategory, DocumentType, TournamentType, WeightCategory } from '../types/api';

export const ageCategoryLabel: Record<AgeCategory, string> = {
  U8: 'до 8 год.', U10: 'до 10 год.', U12: 'до 12 год.', U14: 'до 14 год.',
  U16: 'до 16 год.', U18: 'до 18 год.', MEN: 'Мъже', WOMEN: 'Жени',
  VETERAN: 'Ветерани', SECOND_DIVISION: '2-ра дивизия',
  U21: 'до 21 год.', SENIOR: 'Над 18 години (стара категория)', MASTER: 'Мастъри (стара категория)',
};

export const weightCategoryLabel: Record<WeightCategory, string> = {
  U20: 'до 20 килограма', U25: 'до 25 килограма', U30: 'до 30 килограма',
  U35: 'до 35 килограма', U40: 'до 40 килограма', U45: 'до 45 килограма',
  U50: 'до 50 килограма', U55: 'до 55 килограма',
  U48: 'до 48 килограма', U53: 'до 53 килограма', U58: 'до 58 килограма',
  U60: 'до 60 килограма', U63: 'до 63 килограма', U65: 'до 65 килограма',
  U70: 'до 70 килограма', U70W: 'до 70 килограма (жени)', U75: 'до 75 килограма',
  U80: 'до 80 килограма', U85: 'до 85 килограма', U90: 'до 90 килограма',
  OVER70W: 'над 70 килограма (жени)', OVER90: 'над 90 килограма', OPEN: 'Без ограничение в теглото',
};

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
