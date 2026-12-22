import { useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { supabase } from '../../lib/supabase';
import { track } from '../../services/analyticsService';
import { PrivacyNote } from '../Privacy/PrivacyNote';
import '../ShareModal/ShareModal.css';
import '../Privacy/PrivacyNote.css';

const MAX_LENGTH = 2000;

/** Short "what happened?" form that writes to `public.feedback`. */
export function FeedbackModal({ boardId, onClose }: { boardId?: string | null; onClose: () => void }) {
  const { user } = useAuth();
  const [message, setMessage] = useState('');
  const [includeBoard, setIncludeBoard] = useState(false);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'copied'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const canSend = Boolean(supabase && user);
  // Local boards ("board-…") don't exist in the database, so their IDs can't be attached.
  const cloudBoardId = boardId && !boardId.startsWith('board-') ? boardId : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !privacyOpen && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, privacyOpen]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const text = message.trim();
    if (!text) return;
    setError(null);
    if (!supabase || !user) {
      try {
        await navigator.clipboard.writeText(text);
        setStatus('copied');
      } catch {
        setError('Could not copy. Select the text and copy it yourself.');
      }
      return;
    }
    setStatus('sending');
    const sentBoardId = includeBoard ? cloudBoardId : null;
    const { error: insertError } = await supabase.from('feedback').insert({ message: text, board_id: sentBoardId });
    if (insertError) {
      setStatus('idle');
      setError('Could not send feedback. Try again in a moment.');
      return;
    }
    track('feedback_sent', sentBoardId);
    setStatus('sent');
    setMessage('');
  };

  return (
    <>
    <div className="share-modal-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="feedback-title">
      <form className="share-modal-card" onClick={e => e.stopPropagation()} onSubmit={handleSubmit}>
        <div className="share-header">
          <h2 className="share-header-title" id="feedback-title">Send feedback</h2>
          <button type="button" className="share-close-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="share-modal-body feedback-body">
          {error && <div className="share-alert error">{error}</div>}
          {status === 'sent' && <div className="share-alert success">Thanks, the maintainers will read it.</div>}
          {status === 'copied' && <div className="share-alert success">Copied. Paste it into your team's support chat.</div>}
          <p className="feedback-hint">
            {canSend
              ? 'What broke or confused you? Please leave out interview details and other personal information.'
              : 'Sending feedback needs a signed-in account. You can still write it here and copy it.'}
          </p>
          <label htmlFor="feedback-message" className="share-section-title">What happened?</label>
          <textarea
            id="feedback-message"
            className="feedback-textarea"
            value={message}
            maxLength={MAX_LENGTH}
            onChange={e => { setMessage(e.target.value); if (status !== 'sending') setStatus('idle'); }}
            disabled={status === 'sending'}
            autoFocus
          />
          {canSend && cloudBoardId && (
            <label className="feedback-check">
              <input type="checkbox" checked={includeBoard} onChange={e => setIncludeBoard(e.target.checked)} />
              Include this board's ID (not its content) so the maintainers can find the problem
            </label>
          )}
        </div>
        <div className="share-modal-footer">
          <div className="privacy-actions">
            <button type="button" className="privacy-link-btn" onClick={() => setPrivacyOpen(true)}>Privacy</button>
            <button type="submit" className="share-done-btn" disabled={!message.trim() || status === 'sending'}>
              {canSend ? (status === 'sending' ? 'Sending…' : 'Send') : 'Copy text'}
            </button>
          </div>
        </div>
      </form>
    </div>
    {privacyOpen && <PrivacyNote onClose={() => setPrivacyOpen(false)} />}
    </>
  );
}
