import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export interface LocalUpdateStatus {
  phase: 'idle' | 'unconfigured' | 'unpublished' | 'checking' | 'available' | 'current' | 'downloading' | 'downloaded' | 'backing-up' | 'installing' | 'error';
  currentVersion: string;
  message: string;
  version?: string;
  percent?: number;
}
export interface LocalUpdateControls {
  updateStatus(): Promise<LocalUpdateStatus>;
  checkUpdate(): Promise<LocalUpdateStatus>;
  downloadUpdate(): Promise<LocalUpdateStatus>;
  installUpdate(): Promise<LocalUpdateStatus>;
}
interface Props { controls: LocalUpdateControls; banner?: boolean }

export function LocalUpdates({ controls, banner = false }: Props) {
  const client = useQueryClient();
  const key = ['local-app-update'];
  const query = useQuery({ queryKey: key, queryFn: controls.updateStatus, refetchInterval: 3000 });
  const [dismissed, setDismissed] = useState<string>();
  const mutation = useMutation({ mutationFn: (operation: () => Promise<LocalUpdateStatus>) => operation(),
    onSuccess: state => client.setQueryData(key, state), onSettled: () => { void client.invalidateQueries({queryKey:key}); } });
  const state = query.data;
  const busy = mutation.isPending || !!state && ['checking','downloading','backing-up','installing'].includes(state.phase);
  if (banner && (!state || !['available','downloading','downloaded','backing-up','installing'].includes(state.phase) || state.phase === 'available' && dismissed === state.version)) return null;
  const feedback = <>
    {state && <p role="status">{state.message}</p>}
    {state?.phase === 'downloading' && <progress max={100} value={state.percent ?? 0} aria-label="Изтегляне на новата версия" />}
    {(mutation.error || query.error) && <p className="error-banner" role="alert">{(mutation.error || query.error) instanceof Error ? (mutation.error || query.error)?.message : 'Обновяването не завърши.'}</p>}
    <div className="local-update-actions">
      {state?.phase === 'available' && <button className="primary-button" type="button" disabled={busy} aria-disabled={busy} onClick={() => mutation.mutate(controls.downloadUpdate)}>Изтегли новата версия</button>}
      {state?.phase === 'downloaded' && <button className="primary-button" type="button" disabled={busy} aria-disabled={busy} onClick={() => mutation.mutate(controls.installUpdate)}>Архивирай и обнови</button>}
      {!banner && <button className="secondary-button" type="button" disabled={busy || state?.phase === 'unconfigured'} aria-disabled={busy || state?.phase === 'unconfigured'} onClick={() => mutation.mutate(controls.checkUpdate)}>Провери за обновяване</button>}
      {banner && state?.phase === 'available' && <button className="secondary-button" type="button" onClick={() => setDismissed(state.version)}>По-късно</button>}
    </div>
  </>;
  if (banner) return <aside className="system-update-notice local-update-panel" aria-label="Нова версия на приложението">{feedback}</aside>;
  return <section className="panel settings-identity-panel workspace-settings-page local-update-panel" aria-labelledby="local-update-title" aria-busy={busy}>
    <p className="eyebrow">Приложение</p><h3 id="local-update-title">Обновявания</h3>
    {state && <p className="muted">Инсталирана версия: {state.currentVersion}</p>}
    {query.isLoading && <div className="system-skeleton" aria-label="Зареждане на обновяванията" />}
    {feedback}<p className="muted">Приложението и локалният сървър се обновяват заедно. Преди инсталиране се създава архив и приложението се затваря.</p>
  </section>;
}
