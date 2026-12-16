import { WidgetActions } from '../WidgetActions';
import { Tooltip } from '../Tooltip';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { beltExamsApi } from '../../api/beltExams';
import type { localAthletes } from '../../api/localAthletes';
import { beltRankDisplayName, formatCurrency, formatDate } from '../../lib/format';
import type { ExamDetail, ExamOutcome, ExamParticipant } from '../../types/events';
import { BeltBadge } from '../BeltBadge';
import { Modal } from '../Modal';
import { EventField } from '../events/EventField';
import { PAGE_SIZE, Pagination, pageItems } from '../Pagination';
import { ExamParticipantDetails } from './ExamParticipantDetails';
import { ExamPayments } from './ExamPayments';
import { ExamResults } from './ExamResults';
import { ExamStartingRank } from './ExamStartingRank';
import { EventFeedback } from '../events/EventFeedback';
import { ExamPriceDialog } from './ExamPriceDialog';
import { ExamParticipantDialog } from './ExamParticipantDialog';

type Rank = keyof typeof beltRankDisplayName;
interface ExamPlannerProps {
  data: ExamDetail;
  isAdmin: boolean;
  onOpenAthlete: (id: string) => void;
  local?: ReturnType<typeof localAthletes>;
}

type ExamSection = 'participants' | 'payments' | 'results' | 'prices';
const ranks = Object.keys(beltRankDisplayName) as Rank[];
const sofiaDate = () => new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Sofia'}).format(new Date());

export function ExamPlanner({ data, isAdmin, onOpenAthlete, local }: ExamPlannerProps) {
  const source = local?.exams ?? beltExamsApi;
  const { exam, prices, participants } = data;
  const client = useQueryClient();
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [editorRevision, setEditorRevision] = useState(exam.revision);
  const [section, setSection] = useState<ExamSection>('participants');
  const [editor, setEditor] = useState<'participants' | 'prices' | null>(null);
  const [editingParticipant, setEditingParticipant] = useState<ExamParticipant>();
  const [draft, setDraft] = useState<Partial<Record<string, ExamOutcome>>>({});
  const [confirming, setConfirming] = useState(false);
  const planning = isAdmin && !exam.completedAt;
  const canComplete = planning && exam.examDate <= sofiaDate() && participants.length > 0;
  const mutation = useMutation({
    mutationFn: (save: () => Promise<ExamDetail>) => save(),
    onSuccess: updated => {
      client.setQueryData(['belt-exams', exam.id], updated);
      setEditorRevision(updated.exam.revision);
      void client.invalidateQueries({queryKey: ['belt-exams'], exact: true});
      if (!updated.exam.completedAt) {
        setDraft(current => Object.fromEntries(updated.participants
          .filter(row => participants.some(previous => previous.athleteId === row.athleteId
            && previous.targetRank === row.targetRank))
          .map(row => [row.athleteId, current[row.athleteId]])));
        setConfirming(false);
      }
      if (updated.exam.completedAt && !exam.completedAt) {
        void client.invalidateQueries({queryKey: ['athletes']});
        setDraft({});
        setConfirming(false);
      }
    },
  });
  const busy = mutation.isPending;
  const reloadExam = () => {
    setDraft({});
    mutation.reset(); setEditor(null); setDetailsId(null);
    void client.invalidateQueries({queryKey: ['belt-exams', exam.id]});
  };
  const visible = participants.filter(row => row.name.toLocaleLowerCase('bg').includes(search.trim().toLocaleLowerCase('bg')));
  const detailPerson = participants.find(row => row.athleteId === detailsId);
  const ready = participants.length > 0 && participants.every(row => draft[row.athleteId]);
  const complete = () => {
    const results = participants.flatMap(row => {
      const outcome = draft[row.athleteId];
      return outcome ? [{athleteId: row.athleteId, outcome}] : [];
    });
    if (results.length === participants.length) {
      mutation.mutate(() => source.complete(exam.id, exam.revision, results));
    }
  };
  const paidExams = participants.filter(row => row.examPaid).length;
  const paidBelts = participants.filter(row => row.beltPaid).length;
  const openParticipant = (participant?: ExamParticipant) => {
    mutation.reset();
    setDetailsId(null); setEditorRevision(exam.revision);
    setEditingParticipant(participant);
    setEditor('participants');
  };
  return <article className="panel tournament-detail-page detail-stack exam-planner">
    <header className="profile-block planning-header"><div><p className="eyebrow">План на изпита</p>
      <h2>{exam.title}</h2>
      <p className="muted">{formatDate(exam.examDate)} · {exam.location} · {exam.completedAt ? 'Приключен' : 'Планиран'}</p></div>
    </header>
    <dl className="exam-summary planning-summary">
      <div><dt>Участници</dt><dd>{participants.length}</dd></div>
      <div><dt>Платени изпити</dt><dd>{paidExams} / {participants.length}</dd></div>
      <div><dt>Платени колани</dt><dd>{paidBelts} / {participants.length}</dd></div>
    </dl>
    <nav className="tournament-tabs planning-tabs" aria-label="Раздели на изпита">
      {([{key: 'participants', label: 'Участници'}, {key: 'payments', label: 'Плащания'}, {key: 'results', label: 'Резултати'}, {key: 'prices', label: 'Цени'}] as const).map(item =>
        <button key={item.key} type="button" className="tournament-tab" aria-current={section === item.key ? 'page' : undefined}
          onClick={() => setSection(item.key)}>{item.label}</button>)}
    </nav>
    {!editor && !confirming && <EventFeedback error={mutation.error} retry={reloadExam} />}
    {busy && <p role="status">Записване…</p>}
    {mutation.isSuccess && !busy && <p className="success-message" role="status">Промените са записани.</p>}

    {section === 'prices' && <section className="detail-section" aria-label="Цени по степен">
      <div className="section-heading">
        <h4>Цени по степен</h4>
        {planning && <button type="button" className="primary-button" aria-haspopup="dialog"
          onClick={() => { mutation.reset(); setEditorRevision(exam.revision); setEditor('prices'); }}>Задай цени</button>}
      </div>
      {ranks.some(rank => prices[rank]) ? <ul className="club-price-list">{ranks.map(rank => {
        const price = prices[rank];
        return price && <li key={rank}><BeltBadge rank={rank} compact />
          <span>Изпит {formatCurrency(price.examFee)}</span><span>Колан {formatCurrency(price.beltPrice)}</span>
        </li>;
      })}</ul> : <p className="muted">Все още няма въведени цени.</p>}
      {editor === 'prices' && <ExamPriceDialog prices={prices} busy={busy} error={mutation.error}
        onClose={() => setEditor(null)} onReload={reloadExam}
        onSave={(rank, examFee, beltPrice) => mutation.mutate(
          () => source.price(exam.id, rank, editorRevision, examFee, beltPrice),
          {onSuccess: () => setEditor(null)})} />}
    </section>}

    {section === 'participants' && <section className="planning-section" aria-label="Участници в изпита">
      <header className="section-heading"><div><h3>Участници</h3><p className="muted">Отвори участник за степени, плащания и резултат.</p></div>
        {planning && <button type="button" className="primary-button" aria-haspopup="dialog" onClick={() => openParticipant()}>Добави участник +</button>}
      </header>
      <EventField label="Търси участник"><input className="input" type="search" value={search} onChange={event => {setSearch(event.target.value); setPage(1);}} /></EventField>
      {!participants.length && <p className="empty-card">Все още няма участници. Добави член и степен за защита.</p>}
      {participants.length > 0 && !visible.length && <p className="empty-card">Няма съвпадения. <button type="button" className="secondary-button" onClick={() => setSearch('')}>Изчисти търсенето</button></p>}
      <ul className="planning-rows exam-roster">{pageItems(visible, page).map(row => <li key={row.athleteId} className="exam-roster-row">
        <button type="button" className="camper-entry exam-participant-entry" aria-haspopup="dialog" onClick={() => setDetailsId(row.athleteId)}>
          <strong>{row.name}</strong><span><span>Преди изпита</span><ExamStartingRank person={row} completed={!!exam.completedAt} /></span>
          <span><span>За защита</span><BeltBadge rank={row.targetRank} compact /></span>
          <span>{row.examPaid && row.beltPaid ? 'Платено' : 'Има неплатени суми'} →</span>
        </button>
        {planning && <WidgetActions label={row.name} busy={busy} editDisabled={row.examPaid || row.beltPaid} removeDisabled={row.examPaid || row.beltPaid}
          removeHint="Първо изчисти плащанията за изпита и колана." onEdit={() => openParticipant(row)}
          onRemove={() => mutation.mutateAsync(() => source.remove(exam.id, row.athleteId, exam.revision))} />}
      </li>)}</ul>
      <Pagination total={visible.length} page={page} pageSize={PAGE_SIZE} onPageChange={setPage} label="Участници" />
    </section>}
    {section === 'payments' && <ExamPayments data={data} isAdmin={isAdmin} busy={busy} onOpen={setDetailsId}
      onPayment={(row, payment) => mutation.mutate(() => source.payment(exam.id, row, exam.revision, payment))} />}
    {section === 'results' && <>
      <ExamResults data={data} draft={draft} editable={canComplete} busy={busy} onOpen={setDetailsId}
        onAdd={() => setSection('participants')} onDraftChange={updated => {setDraft(updated); setConfirming(false);}} />
      {canComplete && <div className="club-completion"><Tooltip focusable={!ready} label="Приключи изпита" content={!ready ? 'Избери резултат за всеки участник.' : undefined}>
        <button type="button" className="primary-button" disabled={!ready || busy} aria-disabled={!ready || busy} aria-haspopup="dialog"
          onClick={() => {mutation.reset(); setConfirming(true);}}>Приключи изпита</button>
      </Tooltip></div>}
    </>}
    {editor === 'participants' && <ExamParticipantDialog membersApi={local} exam={data} participant={editingParticipant} busy={busy} error={mutation.error}
      onClose={() => setEditor(null)} onReload={reloadExam}
      onSave={(id, rank) => mutation.mutate(() => source.participant(exam.id, id, editorRevision, rank), {onSuccess: () => setEditor(null)})}
      onSavePrice={(rank, examFee, beltPrice) => mutation.mutate(() => source.price(exam.id, rank, editorRevision, examFee, beltPrice))} />}
    {detailPerson && <ExamParticipantDetails data={data} person={detailPerson} busy={busy} onClose={() => setDetailsId(null)} onOpenAthlete={onOpenAthlete} />}
    {confirming && <Modal title="Потвърди резултатите" busy={busy} onClose={() => setConfirming(false)}>
      <p>Ще се обновят коланите на {participants.filter(row => draft[row.athleteId] === 'PASSED').length} издържали участници.</p>
      <EventFeedback error={mutation.error} retry={() => {
        setConfirming(false);
        reloadExam();
      }} />
      <button type="button" className="primary-button" disabled={busy} aria-disabled={busy}
        onClick={complete}>Потвърди резултатите</button>
    </Modal>}
  </article>;
}
