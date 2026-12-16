import { getErrorMessage } from '../../lib/errors';

export function EventFeedback({ pending, error, retry }: {pending?: boolean; error?: unknown; retry?: () => void}) {
  return <>
    {pending && <div className="loading-state" role="status"><span>Зареждане…</span><div className="skeleton-grid"><i /><i /></div></div>}
    {!!error && <div className="error-banner" role="alert">
      {getErrorMessage(error)}
      {retry && <button type="button" className="secondary-button" onClick={retry}>Презареди</button>}
    </div>}
  </>;
}
