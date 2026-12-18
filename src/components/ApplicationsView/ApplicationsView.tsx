import { useEffect, useState } from 'react';
import ApplicationCard, { type SaveApplication } from '../ApplicationCard/ApplicationCard.tsx';
import type { ApplicationsViewData } from '@/api/attendanceApi.ts';
import type { ActionState, ViewMode } from '@/hooks/useDirectorDashboard.ts';
import StatusMessage from '../StatusMessage/StatusMessage.tsx';
import '@/App.scss'; // .tab, reused here for the sync button's base look
import '@/styles/CardGrid.scss';
import './ApplicationsView.scss';

interface ApplicationsViewProps {
  data: ApplicationsViewData | null;
  loading: boolean;
  error: string | null;
  syncState: ActionState;
  onSync: () => void;
  onUpdateApplication: SaveApplication;
  offerLettersState: ActionState;
  onSendOfferLetters: (trainingDate: string) => void;
  offerRepliesState: ActionState;
  onCheckOfferReplies: () => void;
  viewMode: ViewMode;
}

// "2027-06-18" -> "6/18 (Friday)", the same wording the offer
// letter uses. Parsed as UTC so the weekday never shifts with the
// viewer's timezone.
export function formatTrainingDatePreview(isoDate: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);

  if (!match) {
    return null;
  }

  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  const weekday = date.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

  return `${Number(match[2])}/${Number(match[3])} (${weekday})`;
}

export default function ApplicationsView({
  data,
  loading,
  error,
  syncState,
  onSync,
  onUpdateApplication,
  offerLettersState,
  onSendOfferLetters,
  offerRepliesState,
  onCheckOfferReplies,
  viewMode,
}: ApplicationsViewProps) {
  // The director picks the training date here before sending; the
  // backend derives its weekday for the letter. Prefilled with the
  // last date used, once the view data loads.
  const [trainingDate, setTrainingDate] = useState('');

  useEffect(() => {
    if (data?.trainingDate) {
      setTrainingDate((current) => current || data.trainingDate || '');
    }
  }, [data?.trainingDate]);

  const trainingPreview = formatTrainingDatePreview(trainingDate);
  const canSend = Boolean(trainingPreview) && !offerLettersState.loading;

  function handleSend() {
    if (!trainingPreview) {
      return;
    }

    if (window.confirm(`Send offer letters with training on ${trainingPreview} from 10:00am to 4:00pm?`)) {
      onSendOfferLetters(trainingDate);
    }
  }

  return (
    <div className="applications-view">
      <div className="applications-view-toolbar">
        <button type="button" className="tab" onClick={onSync} disabled={syncState.loading}>
          {syncState.loading ? 'Syncing...' : 'Sync Scheduled Times'}
        </button>
        <label className="applications-training-date">
          Training date
          <input
            type="date"
            value={trainingDate}
            onChange={(event) => setTrainingDate(event.target.value)}
            aria-label="Training date"
          />
          {trainingPreview && <span className="applications-training-preview">{trainingPreview}</span>}
        </label>
        <button type="button" className="tab" onClick={handleSend} disabled={!canSend}>
          {offerLettersState.loading ? 'Sending...' : 'Send Offer Letters'}
        </button>
        <button type="button" className="tab" onClick={onCheckOfferReplies} disabled={offerRepliesState.loading}>
          {offerRepliesState.loading ? 'Checking...' : 'Check Replies'}
        </button>
      </div>

      <div className="applications-view-toolbar-messages">
        {syncState.message && <p className="applications-sync-message success">{syncState.message}</p>}
        {syncState.error && <p className="applications-sync-message error">{syncState.error}</p>}
        {offerLettersState.message && <p className="applications-sync-message success">{offerLettersState.message}</p>}
        {offerLettersState.error && <p className="applications-sync-message error">{offerLettersState.error}</p>}
        {offerRepliesState.message && <p className="applications-sync-message success">{offerRepliesState.message}</p>}
        {offerRepliesState.error && <p className="applications-sync-message error">{offerRepliesState.error}</p>}
      </div>

      {error && <StatusMessage text={error} type="error" />}

      {data?.tabMissing && (
        <StatusMessage
          text={`No "${data.tabName}" tab yet. Create it in the Applications spreadsheet when the new year's data is ready.`}
          type=""
        />
      )}

      {loading ? (
        <StatusMessage text="Loading..." type="" />
      ) : (
        data && (
          <div className={viewMode === 'list' ? 'entry-list' : 'card-grid'}>
            {data.applications.map((entry) => (
              <ApplicationCard
                key={entry.email || `${entry.firstName}-${entry.lastName}`}
                entry={entry}
                onSave={onUpdateApplication}
                viewMode={viewMode}
              />
            ))}
          </div>
        )
      )}
    </div>
  );
}
