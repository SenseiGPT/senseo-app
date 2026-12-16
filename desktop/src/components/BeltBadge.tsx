import { beltRankDisplayName } from '../lib/format';
import type { BeltRank } from '../types/api';

export function BeltBadge({ rank, compact = false }: { rank: BeltRank; compact?: boolean }) {
  return (
    <span className={`belt-badge${compact ? ' belt-badge-compact' : ''}`}>
      <img src={`${import.meta.env.BASE_URL}belts/${rank.toLowerCase()}.svg`} alt="" aria-hidden="true" width="120" height="50" />
      <span>{beltRankDisplayName[rank]}</span>
    </span>
  );
}
