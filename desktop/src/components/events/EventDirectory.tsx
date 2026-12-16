import { useId, useState, type ReactNode } from 'react';
import { cn } from '../../lib/cn';
import { PAGE_SIZE, pageItems, Pagination } from '../Pagination';
import { Select } from '../Select';

interface EventDirectoryProps<T> {
  items: readonly T[];
  label: string;
  emptyMessage: string;
  onOpen: (id: string) => void;
  getStartDate: (event: T) => string;
  getEndDate?: (event: T) => string;
  renderMetadata: (event: T) => ReactNode;
}

export function EventDirectory<T extends { id: string; title: string; location: string }>({
  items, label, emptyMessage, onOpen, getStartDate, getEndDate = getStartDate, renderMetadata,
}: EventDirectoryProps<T>) {
  const id = useId();
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<'all' | 'upcoming' | 'past'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [dateOrder, setDateOrder] = useState<'asc' | 'desc'>('desc');
  const [view, setView] = useState<'grid' | 'list'>('list');
  const [page, setPage] = useState(1);
  const now = new Date();
  const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const term = search.trim().toLocaleLowerCase('bg-BG');
  const filtered = items.filter(item => {
    const start = getStartDate(item);
    const end = getEndDate(item);
    const matchesSearch = [item.title, item.location].some(value => value?.toLocaleLowerCase('bg-BG').includes(term));
    const matchesPeriod = period === 'all' || (period === 'upcoming' ? end >= today : end < today);
    const matchesDates = (!dateFrom || end >= dateFrom) && (!dateTo || start <= dateTo);
    return matchesSearch && matchesPeriod && matchesDates;
  }).sort((a, b) => dateOrder === 'asc'
    ? getStartDate(a).localeCompare(getStartDate(b))
    : getStartDate(b).localeCompare(getStartDate(a)));
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const clearFilters = () => {setSearch(''); setPeriod('all'); setDateFrom(''); setDateTo(''); setPage(1);};

  return <section className="tournament-directory" aria-label={label}>
    <div className="tournament-toolbar">
      <div className="field tournament-search">
        <label className="field-label" htmlFor={id + '-search'}>Търси {label.toLocaleLowerCase('bg-BG')}</label>
        <input id={id + '-search'} className="input" type="search" placeholder="Име или място" value={search}
          onChange={event => {setSearch(event.target.value); setPage(1);}} />
      </div>
      <div className="tournament-filter-bar">
        <div className="field compact-field">
          <label className="field-label" htmlFor={id + '-period'}>Период</label>
          <Select id={id + '-period'} className="input compact-input" value={period}
            onChange={event => {setPeriod(event.target.value as typeof period); setPage(1);}}>
            <option value="all">Всички дати</option>
            <option value="upcoming">Предстоящи</option>
            <option value="past">Минали</option>
          </Select>
        </div>
        <div className="field compact-field">
          <label className="field-label" htmlFor={id + '-from'}>От</label>
          <input id={id + '-from'} className="input compact-input" type="date" max={dateTo || undefined} value={dateFrom}
            onChange={event => {setDateFrom(event.target.value); setPage(1);}} />
        </div>
        <div className="field compact-field">
          <label className="field-label" htmlFor={id + '-to'}>До</label>
          <input id={id + '-to'} className="input compact-input" type="date" min={dateFrom || undefined} value={dateTo}
            onChange={event => {setDateTo(event.target.value); setPage(1);}} />
        </div>
        <div className="field compact-field compact-menu-field">
          <label className="field-label" htmlFor={id + '-order'}>Подредба</label>
          <Select id={id + '-order'} className="input compact-input" value={dateOrder}
            onChange={event => {setDateOrder(event.target.value as typeof dateOrder); setPage(1);}}>
            <option value="desc">Най-нови</option>
            <option value="asc">Най-стари</option>
          </Select>
        </div>
        <div className="field compact-field compact-menu-field">
          <label className="field-label" htmlFor={id + '-view'}>Изглед</label>
          <Select id={id + '-view'} className="input compact-input" value={view}
            onChange={event => setView(event.target.value as typeof view)}>
            <option value="grid">Мрежа</option>
            <option value="list">Списък</option>
          </Select>
        </div>
      </div>
    </div>
    {items.length === 0 ? <p className="empty-card">{emptyMessage}</p> : filtered.length > 0 ? <ul className={cn('tournament-directory-grid event-directory-list', view === 'list' && 'is-list')}>
      {pageItems(filtered, currentPage).map(item => <li key={item.id}>
        <button type="button" className={cn('tournament-card tournament-button tournament-directory-card', view === 'list' && 'is-list')}
          onClick={() => onOpen(item.id)}>
          <strong>{item.title}</strong>
          <span className="muted">{item.location || 'Мястото не е уточнено'}</span>
          <span className="tournament-card-footer">{renderMetadata(item)}</span>
        </button>
      </li>)}
    </ul> : <div className="empty-card" role="status">
      <p>Няма {label.toLocaleLowerCase('bg-BG')}, които отговарят на търсенето и избраните дати.</p>
      <button type="button" className="secondary-button" onClick={clearFilters}>Изчисти филтрите</button>
    </div>}
    <Pagination total={filtered.length} page={currentPage} pageSize={PAGE_SIZE} onPageChange={setPage}
      label={label.toLocaleLowerCase('bg-BG')} />
  </section>;
}
