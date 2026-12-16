import { Select } from './Select';
import { useId, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ExerciseCategory, ExerciseRequest, exercisesApi } from '../api/services';
import { getErrorMessage } from '../lib/errors';
import { Modal } from './Modal';
import { PAGE_SIZE, pageItems, Pagination } from './Pagination';
import type { localAthletes } from '../api/localAthletes';

const CATEGORIES: {value: ExerciseCategory; label: string}[] = [
  {value: 'KIHON', label: 'Кихон'}, {value: 'KATA', label: 'Ката'}, {value: 'KUMITE', label: 'Кумите'},
  {value: 'CONDITIONING', label: "Кондиция"}, {value: 'WARMUP', label: "Загрявка"},
];
const emptyExercise = (): ExerciseRequest => ({name: '', category: 'KIHON', description: ''});
const categoryLabel = (category: ExerciseCategory) => CATEGORIES.find(item => item.value === category)?.label || "Без категория";

function ExerciseFields({value, onChange, disabled = false}: {value: ExerciseRequest; onChange: (value: ExerciseRequest) => void; disabled?: boolean}) {
  const id = useId();
  return <>
    <div className="field"><label className="field-label" htmlFor={`${id}-name`}>Име на упражнението</label><input id={`${id}-name`} className="input" required maxLength={255} disabled={disabled} value={value.name} onChange={event => onChange({...value, name: event.target.value})} placeholder="Комбинации с преден ритник" /></div>
    <div className="field"><label className="field-label" htmlFor={`${id}-category`}>Категория</label><Select id={`${id}-category`} className="input" disabled={disabled} value={value.category} onChange={event => onChange({...value, category: event.target.value as ExerciseCategory})}>{CATEGORIES.map(category => <option key={category.value} value={category.value}>{category.label}</option>)}</Select></div>
    <div className="field"><label className="field-label" htmlFor={`${id}-description`}>Описание (по избор)</label><textarea id={`${id}-description`} className="input textarea compact-textarea" disabled={disabled} value={value.description} onChange={event => onChange({...value, description: event.target.value})} placeholder="Технически насоки и инструкции" /></div>
  </>;
}

export function ExerciseLibrary({ local }: { local?: ReturnType<typeof localAthletes>['exercises'] }) {
  const source = local ?? exercisesApi;
  const client = useQueryClient();
  const exercises = useQuery({queryKey: ['exercises'], queryFn: source.getAll});
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState(emptyExercise);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState('');
  const create = useMutation({mutationFn: () => source.create(form), onSuccess: exercise => {
    void client.invalidateQueries({queryKey: ['exercises']});
    setShowAdd(false);setForm(emptyExercise());setNotice(`„${exercise.name}“ е добавено в библиотеката с упражнения.`);
  }});
  const rows = (exercises.data || []).filter(exercise => `${exercise.name} ${exercise.category} ${exercise.description || ''}`.toLowerCase().includes(search.toLowerCase()));
  return <section className="page-stack">
    <div className="section-heading"><div><h3>Библиотека с упражнения</h3><p className="muted">Създавайте упражнения за тренировъчните планове.</p></div><button type="button" className="primary-button" aria-haspopup="dialog" onClick={() => {create.reset();setShowAdd(true);}}>Добави упражнение +</button></div>
    {showAdd && <Modal title="Добави упражнение" busy={create.isPending} onClose={() => setShowAdd(false)}><form className="form-grid" onSubmit={event => {event.preventDefault();create.mutate();}}><ExerciseFields value={form} onChange={setForm} disabled={create.isPending} />{create.error && <p role="alert" className="error-banner">{getErrorMessage(create.error)}</p>}<button type="submit" className="primary-button" disabled={create.isPending}>{create.isPending ? "Запазване…" : "Създай упражнение"}</button></form></Modal>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    <div className="field"><label htmlFor="exercise-library-search" className="field-label">Търси упражнения</label><input id="exercise-library-search" className="input" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Име, категория или описание" /></div>
    {exercises.isLoading ? <div className="state-card loading-state" role="status">Зареждане на упражненията…<div className="skeleton-grid"><i/><i/></div></div> : exercises.isError ? <div className="error-banner" role="alert"><p>{getErrorMessage(exercises.error)}</p><button type="button" className="secondary-button" onClick={() => void exercises.refetch()}>Опитай отново</button></div> : <div className="panel"><div className="data-list">{pageItems(rows, page).map(exercise => <article key={exercise.id} className="list-row"><div className="athlete-row-name"><strong>{exercise.name}</strong><p className="muted exercise-description">{exercise.description || "Няма добавени инструкции."}</p></div><span className="soft-badge">{categoryLabel(exercise.category)}</span></article>)}</div><Pagination total={rows.length} page={page} pageSize={PAGE_SIZE} onPageChange={setPage} label="упражненията" />{!rows.length && <div className="empty-card"><h3>{search ? "Няма съвпадащи упражнения" : "Създайте библиотека с упражнения"}</h3><p>{search ? "Опитайте с друго име или категория." : "Добавете първото си упражнение и го използвайте в тренировка."}</p><button type="button" className="secondary-button" onClick={() => { if (search) { setSearch(''); setPage(1); } else setShowAdd(true); }}>{search ? "Изчисти търсенето" : "Добави първото упражнение"}</button></div>}</div>}
  </section>;
}

export function SessionExercisePopup({sessionId, revision, onClose, onAdded, local}: {sessionId: string; revision: number; onClose: () => void; onAdded: () => void; local?: ReturnType<typeof localAthletes>['exercises']}) {
  const source = local ?? exercisesApi;
  const client = useQueryClient();
  const exercises = useQuery({queryKey: ['exercises'], queryFn: source.getAll});
  const [mode, setMode] = useState<'existing' | 'new'>('existing');
  const [exerciseId, setExerciseId] = useState('');
  const [form, setForm] = useState(emptyExercise);
  const [duration, setDuration] = useState('');
  const [notes, setNotes] = useState('');
  // If creation succeeds but adding to the session fails, retry the same exercise.
  const created = useRef<{id: string; form: string} | null>(null);
  const add = useMutation({mutationFn: async () => {
    const durationMin = duration ? Number(duration) : undefined;
    if (durationMin !== undefined && (!Number.isInteger(durationMin) || durationMin < 1)) throw new Error("Продължителността трябва да е цяло число минути, по-голямо от нула.");
    let id = exerciseId;
    if (mode === 'new') {
      const key = JSON.stringify(form);
      if (created.current?.form === key) id = created.current.id;
      else {
        const exercise = await source.create(form);id = exercise.id;created.current = {id, form: key};
        void client.invalidateQueries({queryKey: ['exercises']});
      }
    }
    if (!id) throw new Error("Изберете упражнение или създайте ново.");
    return source.addToSession(sessionId, {revision, exerciseId: id, durationMin, notes: notes || undefined});
  }, onSuccess: plan => {client.setQueryData(['training','plan',sessionId],plan);onAdded();}, onError: () => {void client.invalidateQueries({queryKey: ['training','plan',sessionId]});}});
  return <Modal title="Добави упражнение към тренировка" busy={add.isPending} onClose={onClose}><form className="form-grid" onSubmit={event => {event.preventDefault();add.mutate();}}>
    <div className="segmented-control" role="group" aria-label="Източник на упражнението"><button type="button" className="secondary-button" aria-pressed={mode === 'existing'} disabled={add.isPending} onClick={() => setMode('existing')}>От библиотеката</button><button type="button" className="secondary-button" aria-pressed={mode === 'new'} disabled={add.isPending} onClick={() => setMode('new')}>Създай ново</button></div>
    {mode === 'new' ? <ExerciseFields value={form} onChange={setForm} disabled={add.isPending}/> : <>
      {exercises.isLoading ? <p role="status" className="muted">Зареждане на упражненията…</p> : exercises.isError ? <div className="error-banner" role="alert"><p>{getErrorMessage(exercises.error)}</p><button className="secondary-button" type="button" onClick={() => void exercises.refetch()}>Опитай отново</button></div> : exercises.data?.length ? <div className="field"><label htmlFor="session-exercise" className="field-label">Упражнение</label><Select id="session-exercise" className="input" required disabled={add.isPending} value={exerciseId} onChange={event => setExerciseId(event.target.value)}><option value="">Изберете упражнение</option>{exercises.data.map(exercise => <option key={exercise.id} value={exercise.id}>{exercise.name}</option>)}</Select></div> : <div className="empty-card"><p>Все още няма упражнения в библиотеката.</p><button className="secondary-button" type="button" onClick={() => setMode('new')}>Създай упражнение</button></div>}
    </>}
    <div className="field"><label htmlFor="session-exercise-duration" className="field-label">Продължителност в минути (по избор)</label><input id="session-exercise-duration" className="input" type="number" min="1" step="1" disabled={add.isPending} value={duration} onChange={event => setDuration(event.target.value)} placeholder="15" /></div>
    <div className="field"><label htmlFor="session-exercise-notes" className="field-label">Бележки за тренировката (по избор)</label><textarea id="session-exercise-notes" className="input textarea compact-textarea" disabled={add.isPending} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Акцент на тренировката" /></div>
    {add.error && <p className="error-banner" role="alert">{getErrorMessage(add.error)}{created.current && mode === 'new' ? " Упражнението е запазено в библиотеката. Опитайте отново да го добавите към тренировката." : ''}</p>}
    <button className="primary-button" type="submit" disabled={add.isPending || (mode === 'existing' && (!exerciseId || exercises.isLoading || exercises.isError))}>{add.isPending ? 'Adding…' : mode === 'new' ? "Създай и добави упражнение" : "Добави към тренировката"}</button>
  </form></Modal>;
}
