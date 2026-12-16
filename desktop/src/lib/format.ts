import { BeltRank, TournamentType } from '../types/api';

export function formatMonth(month: string): string {
  const [year, mon] = month.split('-');
  return new Date(Number(year), Number(mon) - 1).toLocaleDateString('bg-BG', {
    month: 'long',
    year: 'numeric',
  });
}

export function formatDate(dateStr?: string): string {
  if (!dateStr) return 'Няма данни';
  return new Date(dateStr).toLocaleDateString('bg-BG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(dateStr?: string): string {
  if (!dateStr) return 'Няма данни';
  return new Date(dateStr).toLocaleString('bg-BG', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatCurrency(amount?: number): string {
  if (typeof amount !== 'number') return 'Не е зададена';
  return new Intl.NumberFormat('bg-BG', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDaysUntil(dateStr: string): string {
  const days = Math.ceil((new Date(dateStr).getTime() - Date.now()) / 86_400_000);
  if (days === 0) return 'Днес';
  if (days === 1) return 'Утре';
  if (days === -1) return 'Вчера';
  if (days < 0) return `Преди ${Math.abs(days)} дни`;
  return `След ${days} дни`;
}

export function getMonthKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  return `${year}-${month}`;
}

export function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Добро утро';
  if (hour < 18) return 'Добър ден';
  return 'Добър вечер';
}

export const beltRankDisplayName: Record<BeltRank, string> = {
  WHITE: 'Бял колан',
  ORANGE_8: 'Оранжев · 8 кю',
  ORANGE_7: 'Оранжев · 7 кю',
  BLUE_6: 'Син · 6 кю',
  BLUE_5: 'Син · 5 кю',
  YELLOW_4: 'Жълт · 4 кю',
  YELLOW_3: 'Жълт · 3 кю',
  GREEN_2: 'Зелен · 2 кю',
  GREEN_1: 'Зелен · 1 кю',
  BROWN_2: 'Кафяв · 2 кю',
  BROWN_1: 'Кафяв · 1 кю',
  BLACK_1: 'Черен · 1 дан',
  BLACK_2: 'Черен · 2 дан',
  BLACK_3: 'Черен · 3 дан',
  BLACK_4: 'Черен · 4 дан',
  BLACK_5: 'Черен · 5 дан',
};

export const tournamentTypeColors: Record<TournamentType, string> = {
  LOCAL: '#627089',
  REGIONAL: '#2b6cb0',
  NATIONAL: '#b7791f',
  INTERNATIONAL: '#c53030',
  WORLD: '#e63946',
};
