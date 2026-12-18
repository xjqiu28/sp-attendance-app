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
  onSendOfferLetters: (trainingDate: string, replyDeadline: string, w4Deadline: string, referenceDeadline: string) => void;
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
  const [replyDeadline, setReplyDeadline] = useState('');
  const [w4Deadline, setW4Deadline] = useState('');
  const [referenceDeadline, setReferenceDeadline] = useState('');

  useEffect(() => {
    if (data?.trainingDate) {
      setTrainingDate((current) => current || data.trainingDate || '');
    }
    if (data?.replyDeadline) {
      setReplyDeadline((current) => current || data.replyDeadline || '');
    }
    if (data?.w4Deadline) {
      setW4Deadline((current) => current || data.w4Deadline || '');
    }
    if (data?.referenceDeadline) {
      setReferenceDeadline((current) => current || data.referenceDeadline || '');
    }
  }, [data?.trainingDate, data?.replyDeadline, data?.w4Deadline, data?.referenceDeadline]);

  const trainingPreview = formatTrainingDatePreview(trainingDate);
  const replyPreview = formatTrainingDatePreview(replyDeadline);
  const w4Preview = formatTrainingDatePreview(w4Deadline);
  const referencePreview = formatTrainingDatePreview(referenceDeadline);
  const replyAfterTraining = Boolean(trainingDate && replyDeadline && replyDeadline > trainingDate);
  const canSend =
    Boolean(trainingPreview && replyPreview && w4Preview && referencePreview) &&
    !replyAfterTraining &&
    !offerLettersState.loading;

  function handleSend() {
    if (!trainingPreview || !replyPreview || !w4Preview || !referencePreview) {
      return;
    }

    if (
      window.confirm(
        `Send offer letters with training on ${trainingPreview} from 10:00am to 4:00pm, reply by ${replyPreview}, W-4/SS by ${w4Preview}, references by ${referencePreview}?`
      )
    ) {
      onSendOfferLetters(trainingDate, replyDeadline, w4Deadline, referenceDeadline);
    }
  }

  return (
    <div className="applications-view">
      <div className="applications-view-toolbar">
        <button type="button" className="tab" onClick={onSync} disabled={syncState.loading}>
          {syncState.loading ? 'Syncing...' : 'Sync Scheduled Times'}
        </button>
        <div className="applications-date-pickers">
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
        <label className="applications-training-date">
          Reply by
          <input
            type="date"
            value={replyDeadline}
            onChange={(event) => setReplyDeadline(event.target.value)}
            aria-label="Reply by date"
          />
          {replyPreview && <span className="applications-training-preview">{replyPreview}</span>}
        </label>
        <label className="applications-training-date">
          W-4/SS by
          <input
            type="date"
            value={w4Deadline}
            onChange={(event) => setW4Deadline(event.target.value)}
            aria-label="W-4/SS deadline"
          />
          {w4Preview && <span className="applications-training-preview">{w4Preview}</span>}
        </label>
        <label className="applications-training-date">
          References by
          <input
            type="date"
            value={referenceDeadline}
            onChange={(event) => setReferenceDeadline(event.target.value)}
            aria-label="Reference deadline"
          />
          {referencePreview && <span className="applications-training-preview">{referencePreview}</span>}
        </label>
        </div>
        <button type="button" className="tab" onClick={handleSend} disabled={!canSend}>
          {offerLettersState.loading ? 'Sending...' : 'Send Offer Letters'}
        </button>
        <button type="button" className="tab" onClick={onCheckOfferReplies} disabled={offerRepliesState.loading}>
          {offerRepliesState.loading ? 'Checking...' : 'Check Replies'}
        </button>
      </div>

      {replyAfterTraining && (
        <p className="applications-sync-message error">Reply-by date is after the training date.</p>
      )}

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
