import { useState, type KeyboardEvent, type MouseEvent, type SyntheticEvent } from 'react';
import type { Result, WeeklyEntry } from '@/api/attendanceApi.ts';
import type { StatusText, ViewMode } from '@/hooks/useDirectorDashboard.ts';
import StatusMessage from '../StatusMessage/StatusMessage.tsx';
import WorkHoursNotes from '../WorkHoursNotes/WorkHoursNotes.tsx';
import { formatTimeOnly } from '../../utils/dateTimeFormat.ts';
import '@/components/AttendanceCard/AttendanceCard.scss';
import './WeeklyTotalCard.scss';

type ApprovalAction = (targetName: string, weekStart: string) => Promise<Result<object>>;

// maxWeeklyHours is the input's text — '' clears the cap.
export type SaveMaxWeeklyHours = (targetName: string, maxWeeklyHours: string) => Promise<Result<object>>;

interface WeeklyTotalCardProps {
  entry: WeeklyEntry;
  viewMode: ViewMode;
  weekStart: string;
  onApprove: ApprovalAction;
  onUnapprove: ApprovalAction;
  onSaveMaxWeeklyHours: SaveMaxWeeklyHours;
}

export default function WeeklyTotalCard({
  entry,
  viewMode,
  weekStart,
  onApprove,
  onUnapprove,
  onSaveMaxWeeklyHours,
}: WeeklyTotalCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [approving, setApproving] = useState(false);
  const [approveStatus, setApproveStatus] = useState<StatusText | null>(null);
  const [editingMax, setEditingMax] = useState(false);
  const [maxDraft, setMaxDraft] = useState('');
  const [savingMax, setSavingMax] = useState(false);
  const [maxStatus, setMaxStatus] = useState<StatusText | null>(null);

  const maxFieldId = `max-hours-${entry.name.replace(/\s+/g, '-').toLowerCase()}`;

  // Approving/unapproving live inside the same clickable card that
  // toggles the day breakdown open/closed — stopPropagation keeps a
  // click on either button from also expanding/collapsing it.
  async function handleApprove(event: MouseEvent) {
    event.stopPropagation();
    await runApprovalAction(() => onApprove(entry.name, weekStart));
  }

  async function handleUnapprove(event: MouseEvent) {
    event.stopPropagation();
    await runApprovalAction(() => onUnapprove(entry.name, weekStart));
  }

  // The Max Hours editor sits inside the clickable card too — clicks
  // and key presses there (typing a space, pressing Enter) mustn't
  // also expand/collapse it.
  function stopCardToggle(event: SyntheticEvent) {
    event.stopPropagation();
  }

  function startEditingMax() {
    setMaxDraft(entry.maxWeeklyHours === null ? '' : String(entry.maxWeeklyHours));
    setMaxStatus(null);
    setEditingMax(true);
  }

  async function saveMax() {
    setSavingMax(true);
    setMaxStatus(null);

    const result = await onSaveMaxWeeklyHours(entry.name, maxDraft.trim());

    if (result.success) {
      setEditingMax(false);
    } else {
      setMaxStatus({ text: result.error, type: 'error' });
    }

    setSavingMax(false);
  }

  function handleMaxKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      saveMax();
    } else if (event.key === 'Escape') {
      setEditingMax(false);
    }
  }

  async function runApprovalAction(action: () => Promise<Result<object>>) {
    setApproving(true);
    setApproveStatus(null);

    const result = await action();

    // On success, the badge/detail itself (entry.approval, updated by
    // the parent) already reflects the new state — no separate status
    // line needed. Only show one for a failure.
    setApproveStatus(result.success ? null : { text: result.error, type: 'error' });
    setApproving(false);
  }

  return (
    <div
      className={`${viewMode === 'list' ? 'attendance-row' : 'attendance-card'} weekly-card`}
      onClick={() => setExpanded((previous) => !previous)}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          setExpanded((previous) => !previous);
        }
      }}
    >
      <div className="attendance-card-header">
        <span className="attendance-card-name">{entry.name}</span>
        <div className="attendance-card-badges">
          {entry.overCap &&
            (entry.approval ? (
              <span className="badge status-approved">Approved</span>
            ) : (
              <span className="badge status-needs-approval">Needs Approval</span>
            ))}
          <span className="expand-indicator">{expanded ? '▲' : '▼'}</span>
        </div>
      </div>

      <div className="attendance-card-fields">
        {entry.workHours && (
          <div className="attendance-card-row">
            <span className="attendance-card-label">Work Hours</span>
            <span>{entry.workHours}</span>
          </div>
        )}

        <div className="attendance-card-row">
          <span className="attendance-card-label">Total Hours</span>
          <span className="attendance-card-total">{entry.weekTotalFormatted}</span>
        </div>

        <div className="attendance-card-row weekly-max" onClick={stopCardToggle} onKeyDown={stopCardToggle}>
          <label className="attendance-card-label" htmlFor={maxFieldId}>
            Max Hours
          </label>

          {editingMax ? (
            <span className="weekly-max-edit">
              <input
                type="number"
                id={maxFieldId}
                min="0"
                step="0.5"
                placeholder="No cap"
                value={maxDraft}
                onChange={(event) => setMaxDraft(event.target.value)}
                onKeyDown={handleMaxKeyDown}
                disabled={savingMax}
                autoFocus
              />
              <button type="button" onClick={saveMax} disabled={savingMax}>
                {savingMax ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                className="weekly-max-cancel"
                onClick={() => setEditingMax(false)}
                disabled={savingMax}
              >
                Cancel
              </button>
            </span>
          ) : (
            <span className="weekly-max-view">
              <span>{entry.maxWeeklyHours === null ? 'Not set' : `${entry.maxWeeklyHours} hrs/week`}</span>
              <button type="button" className="weekly-max-edit-button" onClick={startEditingMax}>
                Edit
              </button>
            </span>
          )}
        </div>

        {maxStatus && (
          <div onClick={stopCardToggle}>
            <StatusMessage text={maxStatus.text} type={maxStatus.type} />
          </div>
        )}
      </div>

      {entry.overCap && (
        <div className="weekly-approval">
          {entry.approval ? (
            <>
              <span className="weekly-approval-detail">
                Approved by {entry.approval.approvedBy} on {entry.approval.approvedAt}
              </span>
              <button type="button" className="weekly-approval-undo" onClick={handleUnapprove} disabled={approving}>
                {approving ? 'Undoing...' : 'Unapprove'}
              </button>
            </>
          ) : (
            <button type="button" onClick={handleApprove} disabled={approving}>
              {approving ? 'Approving...' : 'Approve'}
            </button>
          )}

          <StatusMessage text={approveStatus?.text} type={approveStatus?.type} />
        </div>
      )}

      {expanded && (
        <div className="weekly-breakdown">
          {entry.days.map((day) => (
            <div key={day.date} className="weekly-breakdown-row">
              <div className="weekly-breakdown-top">
                <span className="weekly-breakdown-day">{day.label}</span>
                <span>
                  {day.signInTime
                    ? `${formatTimeOnly(day.signInTime)} - ${
                        day.signOutTime ? formatTimeOnly(day.signOutTime) : '—'
                      }`
                    : 'Not signed in'}
                </span>
              </div>

              {day.hoursFormatted && <div className="weekly-breakdown-hours">{day.hoursFormatted}</div>}
              <WorkHoursNotes notes={day.workHoursNotes} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
