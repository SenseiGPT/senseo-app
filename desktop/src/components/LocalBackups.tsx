import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export interface AutomaticBackupStatus {
  folder: string | null;
  lastSuccess: string | null;
  lastAttempt: string | null;
  error: string | null;
  running: boolean;
}
export interface BackupControls {
  backupStatus(): Promise<AutomaticBackupStatus>;
  chooseBackupFolder(): Promise<AutomaticBackupStatus>;
  disableAutomaticBackups(): Promise<AutomaticBackupStatus>;
}
interface Props { controls: BackupControls; onBackup: () => Promise<void> }

export function LocalBackups({ controls, onBackup }: Props) {
  const client = useQueryClient();
  const key = ['local-automatic-backups'];
  const query = useQuery({ queryKey: key, queryFn: controls.backupStatus, refetchInterval: 30000 });
  const change = useMutation({ mutationFn: (operation: () => Promise<AutomaticBackupStatus>) => operation(),
    onSuccess: status => client.setQueryData(key, status) });
  const busy = query.isLoading || change.isPending || query.data?.running === true;
  const error = change.error ?? query.error;
  return <section className="panel settings-identity-panel workspace-settings-page local-backup-settings" aria-labelledby="local-backup-title" aria-busy={busy}>
    <p className="eyebrow">Архиви и прехвърляне</p>
    <h3 id="local-backup-title">Данните на клуба</h3>
    <p className="muted">Автоматичен архив веднъж дневно, докато приложението е отворено и профилът е отключен.</p>
    {query.isLoading && <div className="system-skeleton" aria-label="Зареждане на настройките за архивиране" />}
    {query.data && <>
      <p className="local-backup-folder">{query.data.folder ? <>Папка: <strong>{query.data.folder}</strong></> : 'Автоматичните архиви още не са включени.'}</p>
      <p className="muted">{query.data.lastSuccess ? 'Последен автоматичен архив: ' + new Date(query.data.lastSuccess).toLocaleString('bg-BG') : 'Все още няма автоматичен архив.'}</p>
      <button className="primary-button" type="button" disabled={busy} aria-disabled={busy}
        onClick={() => change.mutate(controls.chooseBackupFolder)}>{change.isPending ? 'Изчакай…' : query.data.folder ? 'Промени папката за архиви' : 'Избери папка за архиви'}</button>
      {query.data.folder && <button className="text-button-inline" type="button" disabled={busy} aria-disabled={busy}
        onClick={() => change.mutate(controls.disableAutomaticBackups)}>Спри автоматичните архиви</button>}
      {query.data.running && <p role="status">Създаване на автоматичен архив…</p>}
      {query.data.error && <p className="error-banner" role="alert">{query.data.error}</p>}
    </>}
    {error && <div className="error-banner" role="alert"><p>{error instanceof Error ? error.message : 'Настройките не се заредиха.'}</p>
      <button className="secondary-button" type="button" onClick={() => {change.reset(); void query.refetch();}}>Опитай отново</button></div>}
    <p className="muted">Можеш да избереш папка в OneDrive или Google Drive. Синхронизирането се извършва от тяхното приложение на лаптопа.</p>
    <button className="secondary-button" type="button" disabled={busy} aria-disabled={busy} onClick={() => void onBackup()}>Създай архив</button>
    <p className="muted">Пази ключа за възстановяване отделно от архивите. Той е нужен при прехвърляне на друг лаптоп.</p>
  </section>;
}
