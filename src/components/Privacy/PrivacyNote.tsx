import { useEffect, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { accountService } from '../../services/accountService';
import '../ShareModal/ShareModal.css';
import './PrivacyNote.css';

/** One-screen, plain-language privacy note. */
export function PrivacyNote({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleDownload = () => {
    setError(null);
    accountService.downloadMyData(user?.id).catch(() => setError('Could not export your data. Try again.'));
  };

  return (
    <div className="share-modal-overlay privacy-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-labelledby="privacy-title">
      <div className="share-modal-card" onClick={e => e.stopPropagation()}>
        <div className="share-header">
          <h2 className="share-header-title" id="privacy-title">Privacy in plain language</h2>
          <button type="button" className="share-close-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="share-modal-body privacy-body">
          {error && <div className="share-alert error">{error}</div>}
          <p>VisioSpace is a student project, not a commercial service.</p>

          <h3>What is stored</h3>
          <ul>
            <li>Your account: email, username, name and avatar.</li>
            <li>Boards you create or join: cards, notes, votes, comments and the edit history needed to sync them.</li>
            <li>Usage events: the kind of action (for example "board created" or "summary exported"), which board, which account and when. Never the text on your boards.</li>
            <li>Crash reports (error message, page path, browser type) and any feedback you send.</li>
          </ul>

          <h3>Where</h3>
          <p>
            Signed-in data is kept in the Supabase project this app is configured with. As a guest, or when the app
            runs without a cloud connection, boards stay in this browser's storage and nothing is sent.
          </p>

          <h3>Who can see a board</h3>
          <p>
            You, the people you invite, and, if you turn on link sharing, anyone who has the link. Only signed-in people
            can edit, and only if you allow it. The project maintainers can access the database to run the service.
          </p>

          <h3>Taking your data or leaving</h3>
          <p>
            Download everything as a JSON file below, or from Settings → Account &amp; Security. That page also has
            "Delete my account", which removes the boards you created (for everyone on them), your comments,
            notifications, memberships, profile and login. Boards owned by other people stay.
          </p>

          <h3>Interview notes</h3>
          <p>
            Notes from user interviews often contain names and personal details of the people you spoke to. Ask for
            their consent, replace names with labels such as P1 and P2 before importing, and leave out contact details.
          </p>

          <h3>Questions</h3>
          <p>Contact the project maintainers via the feedback button on any board.</p>
        </div>
        <div className="share-modal-footer">
          <div className="privacy-actions">
            <button type="button" className="privacy-link-btn" onClick={handleDownload}>Download my data</button>
            <button type="button" className="share-done-btn" onClick={onClose}>Close</button>
          </div>
        </div>
      </div>
    </div>
  );
}
