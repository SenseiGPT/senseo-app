interface PaginationProps {
  total: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  label: string;
}

export const PAGE_SIZE = 10;

export function pageItems<T>(items: T[], page: number): T[] {
  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const start = (Math.min(page, pageCount) - 1) * PAGE_SIZE;
  return items.slice(start, start + PAGE_SIZE);
}

export function Pagination({ total, page, pageSize, onPageChange, label }: PaginationProps) {
  const pageCount = Math.ceil(total / pageSize);
  if (pageCount <= 1) return null;

  const currentPage = Math.min(page, pageCount);
  const first = (currentPage - 1) * pageSize + 1;
  const last = Math.min(currentPage * pageSize, total);
  const firstVisible = Math.max(1, Math.min(currentPage - 2, pageCount - 4));
  const visiblePages = Array.from({ length: Math.min(5, pageCount) }, (_, index) => firstVisible + index);

  return <nav className="pagination" aria-label={`Странициране на ${label}`}>
    <span className="pagination-summary">{first}–{last} от {total}</span>
    <div className="pagination-buttons">
      <button type="button" className="pagination-button" disabled={currentPage === 1} onClick={() => onPageChange(currentPage - 1)} aria-label="Предишна страница">←</button>
      {visiblePages.map(number => <button key={number} type="button" className={`pagination-button${number === currentPage ? ' is-current' : ''}`} aria-label={`Страница ${number}`} aria-current={number === currentPage ? 'page' : undefined} onClick={() => onPageChange(number)}>{number}</button>)}
      <button type="button" className="pagination-button" disabled={currentPage === pageCount} onClick={() => onPageChange(currentPage + 1)} aria-label="Следваща страница">→</button>
    </div>
  </nav>;
}
