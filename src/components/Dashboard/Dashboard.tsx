import { track } from '../../services/analyticsService';
import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { workspaceService, type Workspace } from '../../services/workspaceService';
import { boardService, type BoardSummary } from '../../services/boardService';
import { projectService } from '../../services/projectService';
import { BOARD_TEMPLATES } from '../../data/templates';
import { INTERVIEW_SAMPLE_STATE, INTERVIEW_SAMPLE_TITLE } from '../../data/interviewSynthesis';
import { IconImport, IconTrash, IconEdit, IconCopy, IconPushpin, IconSettings, IconFolder } from '../Icons/Icons';
import { SettingsModal } from '../Settings/SettingsModal';
import type { BoardProject, BoardState } from '../../types/board';
import './Dashboard.css';

interface DashboardProps {
  onOpenBoard: (boardId: string) => void;
  onOpenAuth?: () => void;
  onSignOut?: () => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  onOpenBoard,
  onOpenAuth,
  onSignOut,
}) => {
  const { user, profile, signOut } = useAuth();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [currentWorkspace, setCurrentWorkspace] = useState<Workspace | null>(null);
  const [boards, setBoards] = useState<BoardSummary[]>([]);
  const [projects, setProjects] = useState<BoardProject[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Modals & Dialogs
  const [newBoardModalOpen, setNewBoardModalOpen] = useState(false);
  const [newWorkspaceModalOpen, setNewWorkspaceModalOpen] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');
  const [newProjectColor, setNewProjectColor] = useState('#d6a85f');
  const [movingBoard, setMovingBoard] = useState<BoardSummary | null>(null);
  const [renamingBoard, setRenamingBoard] = useState<BoardSummary | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const [activeMenuBoardId, setActiveMenuBoardId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  // Close dropdown on outside click, escape key, or scroll
  useEffect(() => {
    if (!activeMenuBoardId) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        const target = event.target as HTMLElement | null;
        if (target?.closest('.board-card-menu-btn')) {
          return;
        }
        setActiveMenuBoardId(null);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActiveMenuBoardId(null);
      }
    };

    const handleScroll = () => {
      setActiveMenuBoardId(null);
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('scroll', handleScroll, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [activeMenuBoardId]);

  // Close dropdown when searching, navigating, or switching workspace
  useEffect(() => {
    setActiveMenuBoardId(null);
  }, [searchQuery, currentWorkspace?.id]);

  // Load workspaces on mount or user change
  useEffect(() => {
    let active = true;
    setLoading(true);
    workspaceService.getMyWorkspaces(user?.id).then(wsList => {
      if (!active) return;
      setWorkspaces(wsList);
      if (wsList.length > 0) {
        setCurrentWorkspace(wsList[0]);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user?.id]);

  // Load boards whenever current workspace changes
  useEffect(() => {
    if (!currentWorkspace) return;
    let active = true;
    boardService.listBoards(currentWorkspace.id, user?.id).then(bList => {
      if (!active) return;
      setBoards(bList);
    });
    projectService.getProjects(currentWorkspace.id).then(pList => {
      if (!active) return;
      setProjects(pList);
    });
    return () => {
      active = false;
    };
  }, [currentWorkspace, user?.id]);

  // Filtered boards by project and search query
  const filteredBoards = useMemo(() => {
    let result = boards;
    if (selectedProjectId) {
      result = result.filter(b => b.projectId === selectedProjectId);
    }
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      result = result.filter(b => b.title.toLowerCase().includes(query));
    }
    return result;
  }, [boards, selectedProjectId, searchQuery]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentWorkspace || !newProjectName.trim()) return;
    const created = await projectService.createProject(
      currentWorkspace.id,
      newProjectName.trim(),
      newProjectColor
    );
    setProjects(prev => [...prev, created]);
    setSelectedProjectId(created.id);
    setNewProjectName('');
    setNewProjectModalOpen(false);
  };

  const handleAssignProject = async (boardId: string, projId: string | null) => {
    await projectService.assignBoardToProject(boardId, projId);
    setBoards(prev =>
      prev.map(b => (b.id === boardId ? { ...b, projectId: projId } : b))
    );
    setMovingBoard(null);
  };

  const handleDeleteProject = async (projId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!currentWorkspace || !window.confirm('Delete this project folder? Boards inside will not be deleted.')) return;
    await projectService.deleteProject(currentWorkspace.id, projId);
    setProjects(prev => prev.filter(p => p.id !== projId));
    if (selectedProjectId === projId) {
      setSelectedProjectId(null);
    }
  };

  // Create a new blank board or from a template
  const handleCreateBoard = async (title: string, initialState?: BoardState) => {
    if (!currentWorkspace) return;
    setNewBoardModalOpen(false);

    try {
      const created = await boardService.createBoard(
        currentWorkspace.id,
        title || 'Untitled Board',
        initialState,
        user?.id,
      );

      setBoards(prev => [created, ...prev]);
      track('board_created', created.id);
      onOpenBoard(created.id);
    } catch (err: unknown) {
      console.error('[Dashboard] handleCreateBoard failed:', err);
      alert(
        `Failed to create board: ${
          (err as Error)?.message || 'Unknown error'
        }\n\nPlease check your connection and try again.`
      );
    }
  };

  // Create a new workspace
  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWorkspaceName.trim()) return;
    try {
      const created = await workspaceService.createWorkspace(newWorkspaceName.trim(), user?.id);
      setWorkspaces(prev => [...prev, created]);
      setCurrentWorkspace(created);
      setNewWorkspaceName('');
      setNewWorkspaceModalOpen(false);
    } catch (err: unknown) {
      alert((err as Error).message || 'Failed to create workspace');
    }
  };

  // Rename board
  const handleRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingBoard || !renameTitle.trim()) return;
    const trimmed = renameTitle.trim();
    await boardService.renameBoard(renamingBoard.id, trimmed);
    setBoards(prev => prev.map(b => b.id === renamingBoard.id ? { ...b, title: trimmed } : b));
    setRenamingBoard(null);
  };

  // Duplicate board
  const handleDuplicate = async (boardId: string) => {
    setActiveMenuBoardId(null);
    const duplicated = await boardService.duplicateBoard(boardId, user?.id);
    setBoards(prev => [duplicated, ...prev]);
  };

  // Delete board
  const handleDelete = async (boardId: string) => {
    setActiveMenuBoardId(null);
    if (!window.confirm('Are you sure you want to delete this board?')) return;
    await boardService.deleteBoard(boardId);
    setBoards(prev => prev.filter(b => b.id !== boardId));
  };

  const formatRelativeTime = (isoString: string) => {
    try {
      const date = new Date(isoString);
      const diffMs = Date.now() - date.getTime();
      const diffMins = Math.floor(diffMs / (1000 * 60));
      const diffHours = Math.floor(diffMins / 60);
      const diffDays = Math.floor(diffHours / 24);

      if (diffMins < 1) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;
      if (diffHours < 24) return `${diffHours}h ago`;
      if (diffDays === 1) return 'Yesterday';
      if (diffDays < 7) return `${diffDays}d ago`;
      return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    } catch {
      return 'Recently';
    }
  };

  return (
    <div className="dashboard-layout">
      {/* Top Navbar */}
      <header className="dashboard-navbar">
        <div className="dashboard-nav-left">
          <div className="dashboard-brand">
            <img src="/visiospace-mark.svg" alt="" className="dashboard-logo" />
            <div className="dashboard-brand-text">
              <span className="dashboard-brand-name">VisioSpace</span>
              <span className="dashboard-brand-tag">Collaborative Sensemaking</span>
            </div>
          </div>

          <div className="dashboard-workspace-picker">
            <span className="dashboard-ws-label">Workspace:</span>
            <select
              className="dashboard-ws-select"
              value={currentWorkspace?.id || ''}
              onChange={e => {
                const ws = workspaces.find(w => w.id === e.target.value);
                if (ws) setCurrentWorkspace(ws);
              }}
            >
              {workspaces.map(ws => (
                <option key={ws.id} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="dashboard-add-ws-btn"
              title="Create new workspace"
              onClick={() => setNewWorkspaceModalOpen(true)}
            >
              +
            </button>
          </div>
        </div>

        <div className="dashboard-nav-right">
          {user ? (
            <div className="dashboard-user-menu">
              <div className="dashboard-avatar">
                {profile?.avatar_url && !profile.avatar_url.startsWith('http')
                  ? profile.avatar_url
                  : (user.email?.[0] || 'U').toUpperCase()}
              </div>
              <span className="dashboard-user-email">
                {profile?.username ? `@${profile.username}` : user.email}
              </span>
              <button
                type="button"
                className="dashboard-settings-btn"
                onClick={() => setSettingsOpen(true)}
                title="Settings"
              >
                <IconSettings size={18} />
              </button>
              <button
                type="button"
                className="dashboard-auth-btn"
                onClick={() => {
                  signOut();
                  onSignOut?.();
                }}
              >
                Sign out
              </button>
            </div>
          ) : (
            <div className="dashboard-guest-status">
              <span className="dashboard-guest-badge">Guest Session</span>
              <button
                type="button"
                className="dashboard-signin-btn"
                onClick={onOpenAuth}
              >
                Sign in / Register
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Container */}
      <main className="dashboard-main">
        {/* Gallery Subheader */}
        <div className="dashboard-header-row">
          <div className="dashboard-title-group">
            <h1 className="dashboard-title">My Boards</h1>
            <p className="dashboard-subtitle">
              {currentWorkspace ? `${currentWorkspace.name} · ` : ''}
              {selectedProjectId
                ? `${filteredBoards.length} of ${boards.length} ${boards.length === 1 ? 'board' : 'boards'}`
                : `${boards.length} ${boards.length === 1 ? 'board' : 'boards'}`
              }
            </p>
          </div>

          <div className="dashboard-actions-group">
            <div className="dashboard-search-wrap">
              <span className="dashboard-search-icon">🔍</span>
              <input
                type="search"
                className="dashboard-search-input"
                placeholder="Search boards…"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="dashboard-new-board-btn"
              onClick={() => setNewBoardModalOpen(true)}
            >
              + New Board
            </button>
          </div>
        </div>

        {/* Project Folders Navigation Bar */}
        <div className="dashboard-projects-bar">
          <button
            type="button"
            className={`dashboard-project-pill ${selectedProjectId === null ? 'active' : ''}`}
            onClick={() => setSelectedProjectId(null)}
          >
            <IconFolder size={14} />
            <span>All Boards</span>
            <span style={{ opacity: 0.65 }}>({boards.length})</span>
          </button>

          {projects.map((proj) => {
            const count = boards.filter((b) => b.projectId === proj.id).length;
            return (
              <button
                key={proj.id}
                type="button"
                className={`dashboard-project-pill ${selectedProjectId === proj.id ? 'active' : ''}`}
                onClick={() => setSelectedProjectId(proj.id)}
              >
                <span
                  className="dashboard-project-dot"
                  style={{ backgroundColor: proj.color }}
                />
                <span>{proj.name}</span>
                <span style={{ opacity: 0.65 }}>({count})</span>
                {selectedProjectId === proj.id && (
                  <span
                    style={{ marginLeft: 4, opacity: 0.6, cursor: 'pointer', fontSize: 13 }}
                    title="Delete project folder"
                    onClick={(e) => handleDeleteProject(proj.id, e)}
                  >
                    ×
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            className="dashboard-add-project-btn"
            onClick={() => setNewProjectModalOpen(true)}
            title="Create new project folder"
          >
            + New Project
          </button>
        </div>

        {/* Board Cards Grid */}
        {loading ? (
          <div className="dashboard-loading">Loading your boards…</div>
        ) : filteredBoards.length === 0 ? (
          <div className="dashboard-empty-state">
            <div className="dashboard-empty-icon">
              <IconPushpin size={36} color="#a3312b" />
            </div>
            {boards.length === 0 ? (
              <>
                <h2>Turn interview notes into a problem statement</h2>
                <p>Open a finished sample (fictional notes from 3 interviews) to see the flow: quotes → themes → votes → problem statement.</p>
              </>
            ) : (
              <>
                <h2>{searchQuery ? 'No boards matched your search' : 'No boards in this project yet'}</h2>
                <p>Start with a blank canvas or jumpstart your sensemaking with a curated template.</p>
              </>
            )}
            <div className="dashboard-empty-actions">
              {boards.length === 0 && (
                <button
                  type="button"
                  className="dashboard-empty-btn primary"
                  onClick={() => handleCreateBoard(INTERVIEW_SAMPLE_TITLE, INTERVIEW_SAMPLE_STATE)}
                >
                  Try the interview-synthesis sample →
                </button>
              )}
              <button
                type="button"
                className={`dashboard-empty-btn ${boards.length === 0 ? 'quiet' : 'primary'}`}
                onClick={() => handleCreateBoard('Untitled Board')}
              >
                + Create Blank Board
              </button>
              <button
                type="button"
                className={`dashboard-empty-btn${boards.length === 0 ? ' quiet' : ''}`}
                onClick={() => setNewBoardModalOpen(true)}
              >
                Explore Sensemaking Templates →
              </button>
            </div>
          </div>
        ) : (
          <div className="dashboard-grid">
            {/* Quick New Board Card */}
            <button
              type="button"
              className="dashboard-card create-card"
              onClick={() => setNewBoardModalOpen(true)}
            >
              <div className="create-card-inner">
                <span className="create-card-plus">+</span>
                <span className="create-card-text">Create New Board</span>
                <span className="create-card-sub">Blank or Template</span>
              </div>
            </button>

            {/* Board Cards */}
            {filteredBoards.map(board => {
              const project = projects.find(p => p.id === board.projectId);
              return (
              <div
                key={board.id}
                className="dashboard-card board-item-card"
                onClick={() => onOpenBoard(board.id)}
              >
                {/* Visual Preview */}
                <div className="board-card-preview">
                  <div className="board-card-pin" />
                  <div className="board-card-sketch">
                    <div className="sketch-card c1" />
                    <div className="sketch-card c2" />
                    <div className="sketch-thread" />
                  </div>
                </div>

                {/* Card Body */}
                <div className="board-card-body">
                  <div className="board-card-header">
                    <h3 className="board-card-title" title={board.title}>
                      {board.title}
                    </h3>

                    {/* Context Menu Trigger */}
                    <div
                      className="board-card-menu-wrap"
                      ref={activeMenuBoardId === board.id ? menuRef : undefined}
                      onClick={e => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className={`board-card-menu-btn ${activeMenuBoardId === board.id ? 'active' : ''}`}
                        onClick={e => {
                          e.stopPropagation();
                          setActiveMenuBoardId(prev => (prev === board.id ? null : board.id));
                        }}
                        aria-label="Board options"
                        aria-haspopup="true"
                        aria-expanded={activeMenuBoardId === board.id}
                      >
                        •••
                      </button>

                      {activeMenuBoardId === board.id && (
                        <div
                          className="board-card-dropdown"
                          role="menu"
                          aria-orientation="vertical"
                          onClick={e => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setActiveMenuBoardId(null);
                              setRenamingBoard(board);
                              setRenameTitle(board.title);
                            }}
                          >
                            <IconEdit size={14} /> Rename
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setActiveMenuBoardId(null);
                              handleDuplicate(board.id);
                            }}
                          >
                            <IconCopy size={14} /> Duplicate
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setActiveMenuBoardId(null);
                              setMovingBoard(board);
                            }}
                          >
                            <IconFolder size={14} /> Move to Project…
                          </button>
                          <div className="dropdown-divider" role="separator" />
                          <button
                            type="button"
                            role="menuitem"
                            className="danger"
                            onClick={() => {
                              setActiveMenuBoardId(null);
                              handleDelete(board.id);
                            }}
                          >
                            <IconTrash size={14} /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {project && (
                    <div className="board-card-project-tag">
                      <span className="dashboard-project-dot" style={{ backgroundColor: project.color }} />
                      <span>{project.name}</span>
                    </div>
                  )}

                  <div className="board-card-chips">
                    <span className="board-chip">{board.cardCount} cards</span>
                    {board.shapeCount > 0 && <span className="board-chip">{board.shapeCount} shapes</span>}
                    {board.connectorCount > 0 && <span className="board-chip">{board.connectorCount} threads</span>}
                  </div>

                  <div className="board-card-footer">
                    <span className="board-card-date">Edited {formatRelativeTime(board.updated_at)}</span>
                    <span className="board-card-open-hint">Open →</span>
                  </div>
                </div>
              </div>
            )})}
          </div>
        )}
      </main>

      {/* New Board / Template Modal */}
      {newBoardModalOpen && (
        <div className="dashboard-modal-overlay" onClick={() => setNewBoardModalOpen(false)}>
          <div className="dashboard-modal" onClick={e => e.stopPropagation()}>
            <div className="dashboard-modal-header">
              <h2>Create a New Board</h2>
              <button
                type="button"
                className="dashboard-modal-close"
                onClick={() => setNewBoardModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="dashboard-modal-content">
              <div
                className="template-choice-card blank"
                onClick={() => handleCreateBoard('Untitled Board')}
              >
                <div className="template-icon">📄</div>
                <div className="template-info">
                  <strong>Blank Canvas</strong>
                  <p>Start completely fresh with an empty affinity sensemaking workspace.</p>
                </div>
                <span className="template-action">Start blank →</span>
              </div>

              <div className="template-divider">
                <span>or choose a template</span>
              </div>

              <div className="templates-grid-modal">
                {BOARD_TEMPLATES.map(template => (
                  <div
                    key={template.id}
                    className="template-choice-card"
                    onClick={() => handleCreateBoard(template.name, template.state)}
                  >
                    <div className="template-icon">
                      <IconImport size={20} />
                    </div>
                    <div className="template-info">
                      <strong>{template.name}</strong>
                      <p>{template.description}</p>
                    </div>
                    <span className="template-action">Use template →</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Workspace Modal */}
      {newWorkspaceModalOpen && (
        <div className="dashboard-modal-overlay" onClick={() => setNewWorkspaceModalOpen(false)}>
          <div className="dashboard-modal small" onClick={e => e.stopPropagation()}>
            <div className="dashboard-modal-header">
              <h2>New Workspace</h2>
              <button
                type="button"
                className="dashboard-modal-close"
                onClick={() => setNewWorkspaceModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateWorkspace} className="dashboard-modal-form">
              <label>
                Workspace Name
                <input
                  type="text"
                  required
                  placeholder="e.g. Design Research, Strategy Team"
                  value={newWorkspaceName}
                  onChange={e => setNewWorkspaceName(e.target.value)}
                  autoFocus
                />
              </label>

              <div className="dashboard-modal-actions">
                <button
                  type="button"
                  className="dashboard-btn-secondary"
                  onClick={() => setNewWorkspaceModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="dashboard-btn-primary">
                  Create Workspace
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Rename Board Modal */}
      {renamingBoard && (
        <div className="dashboard-modal-overlay" onClick={() => setRenamingBoard(null)}>
          <div className="dashboard-modal small" onClick={e => e.stopPropagation()}>
            <div className="dashboard-modal-header">
              <h2>Rename Board</h2>
              <button
                type="button"
                className="dashboard-modal-close"
                onClick={() => setRenamingBoard(null)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRename} className="dashboard-modal-form">
              <label>
                Board Title
                <input
                  type="text"
                  required
                  value={renameTitle}
                  onChange={e => setRenameTitle(e.target.value)}
                  autoFocus
                />
              </label>

              <div className="dashboard-modal-actions">
                <button
                  type="button"
                  className="dashboard-btn-secondary"
                  onClick={() => setRenamingBoard(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="dashboard-btn-primary">
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Project Modal */}
      {newProjectModalOpen && (
        <div className="dashboard-modal-overlay" onClick={() => setNewProjectModalOpen(false)}>
          <div className="dashboard-modal small" onClick={e => e.stopPropagation()}>
            <div className="dashboard-modal-header">
              <h2>New Project Folder</h2>
              <button
                type="button"
                className="dashboard-modal-close"
                onClick={() => setNewProjectModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateProject} className="dashboard-modal-form">
              <label>
                Project Name
                <input
                  type="text"
                  required
                  placeholder="e.g. Sprint 2026, Architecture Review"
                  value={newProjectName}
                  onChange={e => setNewProjectName(e.target.value)}
                  autoFocus
                />
              </label>

              <label>
                Folder Accent Color
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  {['#d6a85f', '#a3312b', '#3b82f6', '#10b981', '#8b5cf6', '#ec4899'].map(color => (
                    <button
                      key={color}
                      type="button"
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: '50%',
                        backgroundColor: color,
                        border: newProjectColor === color ? '2px solid #241c17' : '1px solid rgba(0,0,0,0.2)',
                        transform: newProjectColor === color ? 'scale(1.15)' : 'none',
                        cursor: 'pointer',
                      }}
                      onClick={() => setNewProjectColor(color)}
                    />
                  ))}
                </div>
              </label>

              <div className="dashboard-modal-actions">
                <button
                  type="button"
                  className="dashboard-btn-secondary"
                  onClick={() => setNewProjectModalOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="dashboard-btn-primary">
                  Create Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Move Board to Project Modal */}
      {movingBoard && (
        <div className="dashboard-modal-overlay" onClick={() => setMovingBoard(null)}>
          <div className="dashboard-modal small" onClick={e => e.stopPropagation()}>
            <div className="dashboard-modal-header">
              <h2>Move "{movingBoard.title}"</h2>
              <button
                type="button"
                className="dashboard-modal-close"
                onClick={() => setMovingBoard(null)}
              >
                ✕
              </button>
            </div>

            <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <p style={{ margin: '0 0 8px', fontSize: 13, color: '#6a5d4f' }}>
                Select a project folder for this board:
              </p>

              <button
                type="button"
                className="dashboard-project-pill"
                style={{ justifyContent: 'flex-start' }}
                onClick={() => handleAssignProject(movingBoard.id, null)}
              >
                <span>No Project (Unfiled)</span>
              </button>

              {projects.map(proj => (
                <button
                  key={proj.id}
                  type="button"
                  className={`dashboard-project-pill ${movingBoard.projectId === proj.id ? 'active' : ''}`}
                  style={{ justifyContent: 'flex-start' }}
                  onClick={() => handleAssignProject(movingBoard.id, proj.id)}
                >
                  <span className="dashboard-project-dot" style={{ backgroundColor: proj.color }} />
                  <span>{proj.name}</span>
                </button>
              ))}
            </div>

            <div className="dashboard-modal-actions" style={{ padding: '12px 20px' }}>
              <button
                type="button"
                className="dashboard-btn-secondary"
                onClick={() => setMovingBoard(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
};
