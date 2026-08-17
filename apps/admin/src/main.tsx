import {
  StrictMode,
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4100';
const POSTIZ_URL = import.meta.env.VITE_POSTIZ_ADMIN_URL ?? 'http://localhost:4007';
const BRAND_LOGO_URL = `${API_URL}/brand/1122-logo.png`;

const pages = [
  ['Dashboard', '/api/dashboard'],
  ['Today', '/api/today'],
  ['Research', '/api/research'],
  ['Trends', '/api/trends'],
  ['Ideas', '/api/ideas'],
  ['Content Review', '/api/review'],
  ['Video Library', '/api/videos'],
  ['Video Inbox', '/api/video-inbox'],
  ['Campaigns', '/api/campaigns'],
  ['Marketing Memory', '/api/memory'],
  ['Performance Insights', '/api/insights'],
  ['Agent Runs', '/api/agent-runs'],
  ['Settings', '/api/settings'],
] as const;

const pageDescriptions: Record<PageName, string> = {
  Dashboard: 'A clear view of today’s marketing operation.',
  Today: 'The current plan, priorities, and publishing sequence.',
  Research: 'Verified signals and sources worth paying attention to.',
  Trends: 'Relevant developments scored for the 1122 point of view.',
  Ideas: 'Content opportunities moving through the production pipeline.',
  'Content Review': 'Review evidence, quality, and risk before anything moves forward.',
  'Video Library': 'Authentic 1122 footage and its strongest reusable moments.',
  'Video Inbox': 'New source media waiting to be checked and processed.',
  Campaigns: 'Objectives, audiences, calls to action, and campaign status.',
  'Marketing Memory': 'Recent work and decisions that protect originality.',
  'Performance Insights': 'Evidence-backed lessons from published content.',
  'Agent Runs': 'Operational history for research, creation, and review workflows.',
  Settings: 'Configure the workflow with guided controls—no code or JSON required.',
};

const pageIcons: Record<PageName, IconName> = {
  Dashboard: 'grid',
  Today: 'calendar',
  Research: 'radar',
  Trends: 'spark',
  Ideas: 'brain',
  'Content Review': 'shield',
  'Video Library': 'camera',
  'Video Inbox': 'inbox',
  Campaigns: 'flag',
  'Marketing Memory': 'book',
  'Performance Insights': 'chart',
  'Agent Runs': 'pulse',
  Settings: 'sliders',
};

type PageName = (typeof pages)[number][0];
type JsonRecord = Record<string, unknown>;

interface DashboardData extends JsonRecord {
  target: number;
  ideas: number;
  ready: number;
  awaitingApproval: number;
  submitted: number;
  published: number;
  failed: number;
  newVideos: number;
}

interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: string;
  mustChangePassword: boolean;
}

function App() {
  const [page, setPage] = useState<PageName>('Dashboard');
  const [data, setData] = useState<unknown>(null);
  const [status, setStatus] = useState('Loading');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch(`${API_URL}/api/auth/session`, { credentials: 'include' })
      .then(async (response) => {
        const body = (await response.json()) as unknown;
        if (!active) return;
        setAuthUser(authUserFromResponse(body));
      })
      .catch(() => {
        if (active) setAuthUser(null);
      })
      .finally(() => {
        if (active) setAuthReady(true);
      });
    return () => {
      active = false;
    };
  }, []);

  const apiFetch = useCallback(async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`${API_URL}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...init.headers,
      },
    });
    const body = (await response.json()) as unknown;
    if (!response.ok) {
      const code = isRecord(body) ? String(body.code ?? '') : '';
      if (response.status === 401 || code === 'AUTH_REQUIRED') setAuthUser(null);
      if (code === 'PASSWORD_CHANGE_REQUIRED') {
        setAuthUser((current) => (current ? { ...current, mustChangePassword: true } : current));
      }
      throw new Error(
        typeof body === 'object' && body && 'error' in body
          ? String((body as { error: unknown }).error)
          : `Request failed (${response.status})`,
      );
    }
    return body;
  }, []);

  const load = useCallback(async () => {
    if (!authReady || !authUser || authUser.mustChangePassword) return;
    const path = pages.find(([name]) => name === page)?.[1] ?? '/api/dashboard';
    setStatus('Loading');
    try {
      setData(await apiFetch(path));
      setStatus('Live');
    } catch (error) {
      setData({ error: error instanceof Error ? error.message : 'API unavailable' });
      setStatus('Needs attention');
    }
  }, [apiFetch, authReady, authUser, page]);

  useEffect(() => {
    if (authReady && authUser && !authUser.mustChangePassword) void load();
  }, [authReady, authUser, load]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false);
    };
    const closeAtDesktopWidth = () => {
      if (window.innerWidth > 850) setMobileNavOpen(false);
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', closeOnEscape);
    window.addEventListener('resize', closeAtDesktopWidth);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
      window.removeEventListener('resize', closeAtDesktopWidth);
    };
  }, [mobileNavOpen]);

  const navigateTo = (name: PageName) => {
    setPage(name);
    setMobileNavOpen(false);
  };

  const logout = async () => {
    try {
      await fetch(`${API_URL}/api/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } finally {
      setAuthUser(null);
      setData(null);
      setPage('Dashboard');
    }
  };

  if (!authReady) return <AuthLoadingScreen />;
  if (!authUser) return <LoginScreen onAuthenticated={setAuthUser} />;
  if (authUser.mustChangePassword) {
    return (
      <PasswordChangeScreen
        user={authUser}
        onAuthenticated={setAuthUser}
        onLogout={() => void logout()}
      />
    );
  }

  return (
    <div className="app-shell">
      <aside
        className={`app-sidebar ${mobileNavOpen ? 'mobile-open' : ''}`}
        id="workspace-navigation"
      >
        <div className="sidebar-brand">
          <span className="brand-mark">1122</span>
          <span>
            <b>Marketing</b>
            <small>Intelligence OS</small>
          </span>
          <button
            className="mobile-nav-close"
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
          >
            <span aria-hidden="true">×</span>
          </button>
        </div>
        <nav className="primary-nav" aria-label="Marketing intelligence navigation">
          <span className="nav-label">Workspace</span>
          {pages.slice(0, 6).map(([name]) => (
            <button
              className={page === name ? 'active' : ''}
              key={name}
              onClick={() => navigateTo(name)}
            >
              <Icon name={pageIcons[name]} />
              <span>{name}</span>
              {name === 'Content Review' && <i>{isRecord(data) && page === name ? 0 : ''}</i>}
            </button>
          ))}
          <span className="nav-label">Library &amp; learning</span>
          {pages.slice(6).map(([name]) => (
            <button
              className={page === name ? 'active' : ''}
              key={name}
              onClick={() => navigateTo(name)}
            >
              <Icon name={pageIcons[name]} />
              <span>{name}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-user">
            <span className="user-avatar" aria-hidden="true">
              {userInitials(authUser)}
            </span>
            <span className="sidebar-user-copy">
              <b>{authUser.displayName}</b>
              <small>{authUser.email}</small>
            </span>
            <button type="button" onClick={() => void logout()}>
              Sign out
            </button>
          </div>
          <div className={`connection-state ${status === 'Live' ? 'ok' : ''}`}>
            <span />
            <div>
              <b>{status === 'Live' ? 'Systems connected' : status}</b>
              <small>Marketing API</small>
            </div>
          </div>
        </div>
      </aside>
      {mobileNavOpen && (
        <button
          className="mobile-nav-backdrop"
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileNavOpen(false)}
        />
      )}
      <main className="app-main">
        <header className="app-topbar">
          <div>
            <button
              className="mobile-menu-button"
              type="button"
              aria-label="Open navigation"
              aria-controls="workspace-navigation"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(true)}
            >
              <span aria-hidden="true" />
              <span aria-hidden="true" />
              <span aria-hidden="true" />
            </button>
            <span>1122 workspace</span>
            <i>/</i>
            <b>{page}</b>
          </div>
          <div className="topbar-actions">
            <button
              className="icon-button"
              title="Refresh page"
              aria-label="Refresh page"
              onClick={() => void load()}
            >
              <Icon name="refresh" />
            </button>
            <a className="postiz-button" href={POSTIZ_URL} target="_blank" rel="noreferrer">
              <Icon name="calendar" /> <span className="postiz-label">Open Postiz</span>
              <span>↗</span>
            </a>
          </div>
        </header>
        <div className="page-canvas">
          <section className="page-hero">
            <span className="page-icon">
              <Icon name={pageIcons[page]} />
            </span>
            <div>
              <span className="eyebrow">Marketing intelligence</span>
              <h1>{page}</h1>
              <p>{pageDescriptions[page]}</p>
            </div>
          </section>
          <PageContent page={page} data={data} mutate={apiFetch} reload={load} navigate={setPage} />
        </div>
      </main>
    </div>
  );
}

function AuthLoadingScreen() {
  return (
    <main className="auth-loading" aria-live="polite">
      <span className="auth-loading-mark">1122</span>
      <span className="auth-spinner" aria-hidden="true" />
      <p>Opening Marketing Intelligence…</p>
    </main>
  );
}

function LoginScreen({ onAuthenticated }: { onAuthenticated: (user: AuthUser) => void }) {
  const [email, setEmail] = useState('abdeljalil@1122.academy');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const body = (await response.json()) as unknown;
      if (!response.ok) {
        throw new Error(isRecord(body) ? String(body.error ?? 'Sign-in failed') : 'Sign-in failed');
      }
      const user = authUserFromResponse(body);
      if (!user) throw new Error('The server returned an invalid session.');
      onAuthenticated(user);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell>
      <form className="auth-card" onSubmit={(event) => void submit(event)}>
        <div className="auth-card-heading">
          <span className="eyebrow">Private workspace</span>
          <h2>Welcome back</h2>
          <p>Sign in to research, plan, review, and operate 1122’s marketing system.</p>
        </div>
        <label className="auth-field">
          <span>Email address</span>
          <input
            type="email"
            autoComplete="username"
            inputMode="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="auth-field">
          <span>Password</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error && (
          <div className="auth-error" role="alert">
            <Icon name="alert" /> <span>{error}</span>
          </div>
        )}
        <button className="auth-submit" type="submit" disabled={submitting || !email || !password}>
          {submitting ? 'Signing in…' : 'Enter Marketing Intelligence'}
          <span aria-hidden="true">→</span>
        </button>
        <div className="auth-security-note">
          <Icon name="shield" />
          <span>Protected by an encrypted, server-managed session.</span>
        </div>
      </form>
    </AuthShell>
  );
}

function PasswordChangeScreen({
  user,
  onAuthenticated,
  onLogout,
}: {
  user: AuthUser;
  onAuthenticated: (user: AuthUser) => void;
  onLogout: () => void;
}) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const matches = newPassword === confirmation;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!matches) {
      setError('The new passwords do not match.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch(`${API_URL}/api/auth/change-password`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const body = (await response.json()) as unknown;
      if (!response.ok) {
        throw new Error(
          isRecord(body)
            ? String(body.error ?? 'Could not change password')
            : 'Could not change password',
        );
      }
      const nextUser = authUserFromResponse(body);
      if (!nextUser) throw new Error('The server returned an invalid session.');
      onAuthenticated(nextUser);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not change password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell>
      <form className="auth-card password-card" onSubmit={(event) => void submit(event)}>
        <div className="auth-account-line">
          <span className="user-avatar">{userInitials(user)}</span>
          <span>
            <b>{user.displayName}</b>
            <small>{user.email}</small>
          </span>
        </div>
        <div className="auth-card-heading">
          <span className="eyebrow">First sign-in</span>
          <h2>Secure your workspace</h2>
          <p>Replace the temporary password before opening Marketing Intelligence.</p>
        </div>
        <label className="auth-field">
          <span>Temporary password</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </label>
        <label className="auth-field">
          <span>New password</span>
          <input
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={200}
            required
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
          <small>Use at least 12 characters. A memorable passphrase works well.</small>
        </label>
        <label className="auth-field">
          <span>Confirm new password</span>
          <input
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={200}
            required
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </label>
        {error && (
          <div className="auth-error" role="alert">
            <Icon name="alert" /> <span>{error}</span>
          </div>
        )}
        <button
          className="auth-submit"
          type="submit"
          disabled={submitting || !currentPassword || newPassword.length < 12 || !matches}
        >
          {submitting ? 'Updating password…' : 'Save password and continue'}
          <span aria-hidden="true">→</span>
        </button>
        <button className="auth-secondary-action" type="button" onClick={onLogout}>
          Sign out
        </button>
      </form>
    </AuthShell>
  );
}

function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="auth-shell">
      <section className="auth-story">
        <div className="auth-brand-lockup">
          <span className="auth-logo-frame">
            <img src={BRAND_LOGO_URL} alt="1122" />
          </span>
          <span>
            <b>1122</b>
            <small>Marketing Intelligence</small>
          </span>
        </div>
        <div className="auth-story-copy">
          <span className="eyebrow">Signal to story</span>
          <h1>Make the work visible.</h1>
          <p>
            Research what matters, shape a clear 1122 point of view, and move strong work through
            review with its evidence intact.
          </p>
          <div className="auth-capability-list" aria-label="Workspace capabilities">
            <span>
              <i>01</i> Verified research signals
            </span>
            <span>
              <i>02</i> Editorial and brand gates
            </span>
            <span>
              <i>03</i> Traceable Postiz hand-off
            </span>
          </div>
        </div>
        <footer className="auth-story-footer">
          <span>1122 builder academy</span>
          <small>Dubai · AI-era learning</small>
        </footer>
      </section>
      <section className="auth-form-panel">{children}</section>
    </main>
  );
}

function authUserFromResponse(value: unknown): AuthUser | null {
  if (!isRecord(value) || !isRecord(value.user)) return null;
  const user = value.user;
  if (
    typeof user.id !== 'string' ||
    typeof user.email !== 'string' ||
    typeof user.displayName !== 'string' ||
    typeof user.role !== 'string'
  ) {
    return null;
  }
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    mustChangePassword: user.mustChangePassword === true,
  };
}

function userInitials(user: AuthUser): string {
  const source = user.displayName.trim() || user.email;
  return (
    source
      .split(/\s+/u)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? '')
      .join('') || '11'
  );
}

function PageContent({
  page,
  data,
  mutate,
  reload,
  navigate,
}: {
  page: PageName;
  data: unknown;
  mutate: (path: string, init?: RequestInit) => Promise<unknown>;
  reload: () => Promise<void>;
  navigate: (page: PageName) => void;
}) {
  if (isRecord(data) && 'error' in data)
    return <Empty message={String(data.error)} icon="shield" />;
  if (page === 'Dashboard') return <Dashboard data={data} navigate={navigate} />;
  if (page === 'Today') return <TodayPlan data={data} mutate={mutate} reload={reload} />;
  if (page === 'Research') return <ResearchFeed data={data} />;
  if (page === 'Trends') return <TrendBoard data={data} />;
  if (page === 'Ideas') return <ContentLibrary data={data} mode="ideas" loadDetail={mutate} />;
  if (page === 'Content Review') return <ReviewQueue data={data} mutate={mutate} reload={reload} />;
  if (page === 'Video Library') return <VideoLibrary data={data} mutate={mutate} reload={reload} />;
  if (page === 'Video Inbox') return <VideoInbox data={data} mutate={mutate} reload={reload} />;
  if (page === 'Campaigns') return <Campaigns data={data} mutate={mutate} reload={reload} />;
  if (page === 'Marketing Memory') return <ContentLibrary data={data} mode="memory" />;
  if (page === 'Performance Insights') return <Insights data={data} />;
  if (page === 'Agent Runs') return <AgentRuns data={data} />;
  return <Settings data={data} mutate={mutate} reload={reload} />;
}

function Dashboard({ data, navigate }: { data: unknown; navigate: (page: PageName) => void }) {
  const dashboard = isRecord(data) ? (data as Partial<DashboardData>) : {};
  const cards = [
    {
      label: "Today's target",
      value: dashboard.target ?? 3,
      icon: 'calendar' as IconName,
      tone: 'blue',
    },
    {
      label: 'Ideas generated',
      value: dashboard.ideas ?? 0,
      icon: 'brain' as IconName,
      tone: 'cyan',
    },
    {
      label: 'Content ready',
      value: dashboard.ready ?? 0,
      icon: 'check' as IconName,
      tone: 'green',
    },
    {
      label: 'Awaiting approval',
      value: dashboard.awaitingApproval ?? 0,
      icon: 'shield' as IconName,
      tone: 'amber',
    },
    {
      label: 'Submitted to Postiz',
      value: dashboard.submitted ?? 0,
      icon: 'send' as IconName,
      tone: 'violet',
    },
    {
      label: 'Published',
      value: dashboard.published ?? 0,
      icon: 'globe' as IconName,
      tone: 'green',
    },
    { label: 'Failed', value: dashboard.failed ?? 0, icon: 'alert' as IconName, tone: 'red' },
    {
      label: 'New videos',
      value: dashboard.newVideos ?? 0,
      icon: 'camera' as IconName,
      tone: 'cyan',
    },
  ];
  const completed = Number(dashboard.published ?? 0) + Number(dashboard.submitted ?? 0);
  const target = Number(dashboard.target ?? 3);
  return (
    <div className="dashboard-layout">
      <section className="metric-grid">
        {cards.map((card) => (
          <article className={`metric-card tone-${card.tone}`} key={card.label}>
            <span className="metric-icon">
              <Icon name={card.icon} />
            </span>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
            <small>{card.value === 0 ? 'No items right now' : 'Updated from live workflow'}</small>
          </article>
        ))}
      </section>
      <section className="dashboard-lower">
        <article className="progress-card">
          <div className="section-heading">
            <div>
              <span className="eyebrow">Today’s progress</span>
              <h2>Publishing readiness</h2>
            </div>
            <span className="big-ratio">
              {completed}
              <small>/{target}</small>
            </span>
          </div>
          <div className="progress-track">
            <span style={{ width: `${Math.min(100, target ? (completed / target) * 100 : 0)}%` }} />
          </div>
          <p>
            {completed >= target
              ? 'Today’s publishing target is covered.'
              : `${Math.max(0, target - completed)} more approved piece${target - completed === 1 ? '' : 's'} to cover today’s target.`}
          </p>
        </article>
        <article className="quick-actions-card">
          <div className="section-heading">
            <div>
              <span className="eyebrow">Quick actions</span>
              <h2>Move work forward</h2>
            </div>
          </div>
          <button onClick={() => navigate('Today')}>
            <span className="action-icon">
              <Icon name="calendar" />
            </span>
            <span>
              <b>Review today’s plan</b>
              <small>Check the sequence and campaign focus</small>
            </span>
            <span>→</span>
          </button>
          <button onClick={() => navigate('Content Review')}>
            <span className="action-icon">
              <Icon name="shield" />
            </span>
            <span>
              <b>Open approval queue</b>
              <small>Review quality, evidence, and risk</small>
            </span>
            <span>→</span>
          </button>
        </article>
      </section>
    </div>
  );
}

function TodayPlan({
  data,
  mutate,
  reload,
}: {
  data: unknown;
  mutate: (path: string, init?: RequestInit) => Promise<unknown>;
  reload: () => Promise<void>;
}) {
  const [openErrorId, setOpenErrorId] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [retryErrors, setRetryErrors] = useState<Record<string, string>>({});

  const retryFailedContent = async (contentId: string, kind: 'generation' | 'postiz') => {
    setRetryingId(contentId);
    setRetryErrors((current) => ({ ...current, [contentId]: '' }));
    try {
      const action = kind === 'postiz' ? 'retry-postiz' : 'retry-generation';
      await mutate(`/api/content/${encodeURIComponent(contentId)}/${action}`, { method: 'POST' });
      await reload();
    } catch (error) {
      setRetryErrors((current) => ({
        ...current,
        [contentId]: error instanceof Error ? error.message : 'Could not retry this post',
      }));
    } finally {
      setRetryingId(null);
    }
  };

  if (!isRecord(data))
    return <Empty message="No plan has been prepared for today yet." icon="calendar" />;
  const campaign = isRecord(data.campaign) ? data.campaign : {};
  const slots = Array.isArray(data.slots) ? data.slots.filter(isRecord) : [];
  return (
    <div className="today-layout">
      <article className="campaign-focus-card">
        <div className="card-topline">
          <span className="eyebrow">Campaign focus</span>
          <StatusBadge value={String(campaign.status ?? data.status ?? 'READY')} />
        </div>
        <h2>{String(campaign.name ?? 'Today’s content plan')}</h2>
        <p>{String(campaign.objective ?? 'The active plan and publishing sequence for today.')}</p>
        {Array.isArray(campaign.audience) && (
          <div className="chip-row">
            {campaign.audience.map((audience) => (
              <span key={String(audience)}>{String(audience)}</span>
            ))}
          </div>
        )}
        {Boolean(campaign.callToAction) && (
          <div className="callout">
            <Icon name="flag" />
            <span>
              <small>Campaign call to action</small>
              <b>{String(campaign.callToAction)}</b>
            </span>
          </div>
        )}
      </article>
      <section className="plan-section">
        <div className="section-heading">
          <div>
            <span className="eyebrow">Publishing sequence</span>
            <h2>{slots.length} planned pieces</h2>
          </div>
          <span className="date-badge">{formatDate(data.planDate)}</span>
        </div>
        <div className="plan-list">
          {slots.map((slot, index) => {
            const content = isRecord(slot.content) ? slot.content : {};
            const variants = Array.isArray(content.variants)
              ? content.variants.filter(isRecord)
              : [];
            const contentId = String(content.id ?? '');
            const failedPublications = variants.flatMap((variant) => {
              const publications = Array.isArray(variant.publications)
                ? variant.publications.filter(isRecord)
                : [];
              return publications
                .filter((publication) => String(publication.status ?? '') === 'FAILED')
                .map((publication) => ({ variant, publication }));
            });
            const contentFailure = isRecord(content.failure) ? content.failure : null;
            const retryKind =
              failedPublications.length > 0
                ? 'postiz'
                : contentFailure?.action === 'CONTENT_GENERATION_FAILED'
                  ? 'generation'
                  : null;
            const errorsOpen = openErrorId === contentId;
            return (
              <article className="plan-item" key={String(slot.id ?? index)}>
                <div className="sequence-number">
                  {String(slot.position ?? index + 1).padStart(2, '0')}
                </div>
                <div className="plan-copy">
                  <div className="card-topline">
                    <span className="eyebrow">
                      {humanize(String(content.pillar ?? slot.purpose ?? 'Planned content'))}
                    </span>
                    <StatusBadge value={String(content.status ?? slot.status ?? 'READY')} />
                  </div>
                  <h3>{String(content.title ?? slot.purpose ?? 'Untitled plan item')}</h3>
                  <p>{String(content.coreIdea ?? slot.purpose ?? '')}</p>
                  <div className="platform-row">
                    {variants.map((variant) => (
                      <span key={String(variant.id ?? variant.platform)}>
                        {humanize(String(variant.platform ?? 'Platform'))}
                        <small>{humanize(String(variant.format ?? ''))}</small>
                      </span>
                    ))}
                  </div>
                  {retryKind && (
                    <div className="plan-failure-actions">
                      <button
                        type="button"
                        aria-expanded={errorsOpen}
                        aria-controls={`publication-errors-${contentId}`}
                        onClick={() => setOpenErrorId(errorsOpen ? null : contentId)}
                      >
                        <Icon name="alert" /> {errorsOpen ? 'Hide error' : 'Review error'}
                      </button>
                      <button
                        className="primary"
                        type="button"
                        disabled={!contentId || retryingId === contentId}
                        onClick={() => void retryFailedContent(contentId, retryKind)}
                      >
                        <Icon name="refresh" />
                        {retryingId === contentId
                          ? 'Retrying…'
                          : retryKind === 'postiz'
                            ? 'Retry failed posts'
                            : 'Retry generation'}
                      </button>
                    </div>
                  )}
                  {retryKind && errorsOpen && (
                    <div className="publication-errors" id={`publication-errors-${contentId}`}>
                      <div className="publication-errors-heading">
                        <span>
                          <Icon name="alert" />
                          {retryKind === 'postiz' ? 'Postiz submission error' : 'Generation error'}
                        </span>
                        <small>
                          {retryKind === 'postiz'
                            ? `${failedPublications.length} failed publication${
                                failedPublications.length === 1 ? '' : 's'
                              }`
                            : `Failed ${formatDateTime(contentFailure?.createdAt)}`}
                        </small>
                      </div>
                      {retryKind === 'generation' && (
                        <article>
                          <div>
                            <b>Content generation</b>
                            <small>Retry resumes the complete review workflow</small>
                          </div>
                          <p>{String(contentFailure?.error ?? 'No error detail was recorded.')}</p>
                        </article>
                      )}
                      {retryKind === 'postiz' &&
                        failedPublications.map(({ variant, publication }) => (
                          <article key={String(publication.id)}>
                            <div>
                              <b>
                                {humanize(
                                  String(variant.platform ?? publication.platform ?? 'Platform'),
                                )}
                              </b>
                              <small>Last attempt {formatDateTime(publication.lastSyncAt)}</small>
                            </div>
                            <p>
                              {String(publication.lastError ?? 'No error detail was recorded.')}
                            </p>
                          </article>
                        ))}
                      {retryErrors[contentId] && (
                        <p className="publication-retry-error">{retryErrors[contentId]}</p>
                      )}
                    </div>
                  )}
                </div>
                <div className="plan-score">
                  <span>{Number(content.editorialScore ?? 0)}</span>
                  <small>Editorial</small>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function ResearchFeed({ data }: { data: unknown }) {
  const items = Array.isArray(data) ? data.filter(isRecord) : [];
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [limit, setLimit] = useState(24);
  const filtered = items.filter((item) => {
    const matchesQuery =
      `${String(item.title ?? '')} ${String(item.summary ?? '')} ${String(item.sourceDomain ?? '')}`
        .toLowerCase()
        .includes(query.toLowerCase());
    return matchesQuery && (filter === 'ALL' || String(item.status ?? '').toUpperCase() === filter);
  });
  if (items.length === 0)
    return <Empty message="No verified research signals are available yet." icon="radar" />;
  return (
    <div className="collection-view">
      <CollectionToolbar count={filtered.length} label="signals" query={query} onQuery={setQuery}>
        {['ALL', 'VERIFIED', 'DISCOVERED'].map((value) => (
          <button
            className={filter === value ? 'active' : ''}
            key={value}
            onClick={() => setFilter(value)}
          >
            {humanize(value.toLowerCase())}
          </button>
        ))}
      </CollectionToolbar>
      <section className="research-grid">
        {filtered.slice(0, limit).map((item) => (
          <article className="research-card" key={String(item.id)}>
            <div className="card-topline">
              <span className="source-domain">
                <i>
                  {String(item.sourceDomain ?? '?')
                    .slice(0, 1)
                    .toUpperCase()}
                </i>
                {String(item.sourceDomain ?? 'Source')}
              </span>
              <StatusBadge value={String(item.status ?? 'DISCOVERED')} />
            </div>
            <h2>{String(item.title ?? 'Untitled research item')}</h2>
            <p>{String(item.summary ?? 'Summary pending')}</p>
            <div className="dual-score">
              <ScoreBar label="Source quality" value={Number(item.sourceQualityScore ?? 0)} />
              <ScoreBar label="1122 relevance" value={Number(item.relevanceScore ?? 0)} />
            </div>
            <footer>
              <span>
                <Icon name="calendar" /> {formatDate(item.publishedAt)}
              </span>
              {Boolean(item.url) && (
                <a href={String(item.url)} target="_blank" rel="noreferrer">
                  Read source ↗
                </a>
              )}
            </footer>
          </article>
        ))}
      </section>
      {filtered.length === 0 && (
        <Empty message="No research signals match these filters." icon="radar" />
      )}
      {filtered.length > limit && (
        <button className="load-more" onClick={() => setLimit((current) => current + 24)}>
          Show more signals{' '}
          <span>{Math.min(24, filtered.length - limit)} remaining in next page</span>
        </button>
      )}
    </div>
  );
}

function TrendBoard({ data }: { data: unknown }) {
  const items = Array.isArray(data) ? data.filter(isRecord) : [];
  if (items.length === 0)
    return <Empty message="No trends have cleared the relevance threshold yet." icon="spark" />;
  return (
    <section className="trend-list">
      {items.map((item, index) => (
        <article className="trend-card" key={String(item.id ?? index)}>
          <div className="trend-rank">{String(index + 1).padStart(2, '0')}</div>
          <div className="trend-copy">
            <div className="card-topline">
              <span className="eyebrow">Opportunity signal</span>
              {Boolean(item.usedAt) && <StatusBadge value="USED" />}
            </div>
            <h2>{String(item.title ?? 'Untitled trend')}</h2>
            <p>{String(item.summary ?? '')}</p>
            {Boolean(item.angle) && (
              <div className="angle-callout">
                <Icon name="spark" />
                <span>
                  <small>1122 angle</small>
                  {String(item.angle)}
                </span>
              </div>
            )}
            <div className="trend-dimensions">
              <ScoreBar label="Relevance" value={Number(item.relevanceTo1122 ?? 0)} />
              <ScoreBar label="Originality" value={Number(item.originalityOpportunity ?? 0)} />
              <ScoreBar label="Educational value" value={Number(item.educationalValue ?? 0)} />
            </div>
          </div>
          <div className="total-score">
            <strong>{Number(item.totalScore ?? 0)}</strong>
            <span>Total score</span>
          </div>
        </article>
      ))}
    </section>
  );
}

function ContentLibrary({
  data,
  mode,
  loadDetail,
}: {
  data: unknown;
  mode: 'ideas' | 'memory';
  loadDetail?: (path: string) => Promise<unknown>;
}) {
  const items = Array.isArray(data) ? data.filter(isRecord) : [];
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<JsonRecord | null>(null);
  const filtered = items.filter((item) =>
    `${String(item.title ?? '')} ${String(item.coreIdea ?? '')} ${String(item.pillar ?? '')}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  if (items.length === 0)
    return (
      <Empty
        message={
          mode === 'ideas'
            ? 'No content ideas are in the pipeline yet.'
            : 'Marketing memory is empty.'
        }
        icon={mode === 'ideas' ? 'brain' : 'book'}
      />
    );
  return (
    <div className="collection-view">
      <CollectionToolbar
        count={filtered.length}
        label={mode === 'ideas' ? 'ideas' : 'content records'}
        query={query}
        onQuery={setQuery}
      />
      <section className="content-grid">
        {filtered.map((item) => {
          const variants = Array.isArray(item.variants) ? item.variants.filter(isRecord) : [];
          const reviews = Array.isArray(item.reviews) ? item.reviews.filter(isRecord) : [];
          return (
            <article
              className={`content-card ${mode === 'ideas' ? 'clickable' : ''}`}
              key={String(item.id)}
              {...(mode === 'ideas'
                ? {
                    role: 'button',
                    tabIndex: 0,
                    'aria-label': `View full details for ${String(item.title ?? 'content idea')}`,
                    onClick: () => setSelected(item),
                    onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setSelected(item);
                      }
                    },
                  }
                : {})}
            >
              <div className="card-topline">
                <span className="eyebrow">{humanize(String(item.pillar ?? 'Content'))}</span>
                <StatusBadge value={String(item.status ?? 'DRAFT')} />
              </div>
              <h2>{String(item.title ?? 'Untitled content')}</h2>
              <p>{String(item.coreIdea ?? item.objective ?? '')}</p>
              <ScoreRow item={item} />
              <div className="content-card-footer">
                <div className="platform-dots">
                  {variants.map((variant) => (
                    <span
                      title={humanize(String(variant.platform ?? 'Platform'))}
                      key={String(variant.id ?? variant.platform)}
                    >
                      {String(variant.platform ?? '?').slice(0, 2)}
                    </span>
                  ))}
                </div>
                <span>
                  {variants.length} variant{variants.length === 1 ? '' : 's'}
                  {mode === 'memory' &&
                    ` · ${reviews.length} review${reviews.length === 1 ? '' : 's'}`}
                </span>
              </div>
            </article>
          );
        })}
      </section>
      {selected && loadDetail && (
        <ContentDetailModal
          initialItem={selected}
          loadDetail={loadDetail}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function ContentDetailModal({
  initialItem,
  loadDetail,
  onClose,
}: {
  initialItem: JsonRecord;
  loadDetail: (path: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const [item, setItem] = useState(initialItem);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const itemId = String(initialItem.id ?? '');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    void loadDetail(`/api/ideas/${encodeURIComponent(itemId)}`)
      .then((result) => {
        if (active && isRecord(result)) setItem(result);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(reason instanceof Error ? reason.message : 'Could not load post details');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [itemId, loadDetail]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [onClose]);

  const variants = Array.isArray(item.variants) ? item.variants.filter(isRecord) : [];
  const mediaAssets = Array.isArray(item.mediaAssets) ? item.mediaAssets.filter(isRecord) : [];
  const claims = Array.isArray(item.claims) ? item.claims.filter(isRecord) : [];
  const sourceVideo = isRecord(item.sourceVideo) ? item.sourceVideo : null;

  return (
    <div
      className="detail-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="detail-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="content-detail-title"
      >
        <header className="detail-modal-header">
          <div>
            <div className="card-topline">
              <span className="eyebrow">{humanize(String(item.pillar ?? 'Content'))}</span>
              <StatusBadge value={String(item.status ?? 'DRAFT')} />
            </div>
            <h2 id="content-detail-title">{String(item.title ?? 'Untitled content')}</h2>
            <p>{String(item.coreIdea ?? item.objective ?? '')}</p>
          </div>
          <button className="modal-close" type="button" onClick={onClose} autoFocus>
            <span aria-hidden="true">×</span>
            <span className="sr-only">Close post details</span>
          </button>
        </header>

        <div className="detail-modal-body">
          {loading && <div className="detail-loading">Loading full post details…</div>}
          {error && <div className="detail-error">{error}</div>}

          {mediaAssets.length > 0 && (
            <section className="detail-section">
              <div className="detail-section-heading">
                <span className="eyebrow">Attached media</span>
                <small>
                  {mediaAssets.length} asset{mediaAssets.length === 1 ? '' : 's'}
                </small>
              </div>
              <div className="detail-media-grid">
                {mediaAssets.map((asset) => (
                  <MediaAttachment
                    asset={asset}
                    title={String(item.title ?? 'Content attachment')}
                    key={String(asset.id)}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="detail-section">
            <span className="eyebrow">Post brief</span>
            <dl className="detail-facts">
              <div>
                <dt>Objective</dt>
                <dd>{String(item.objective ?? '—')}</dd>
              </div>
              <div>
                <dt>Content type</dt>
                <dd>{humanize(String(item.contentType ?? '—'))}</dd>
              </div>
              <div>
                <dt>Source</dt>
                <dd>{humanize(String(item.sourceType ?? '—'))}</dd>
              </div>
              <div>
                <dt>Risk</dt>
                <dd>{humanize(String(item.riskLevel ?? 'LOW'))}</dd>
              </div>
              <div>
                <dt>Updated</dt>
                <dd>{formatDateTime(item.updatedAt)}</dd>
              </div>
            </dl>
            <ScoreRow item={item} />
          </section>

          {sourceVideo && (
            <section className="detail-section source-video-summary">
              <span className="eyebrow">Source video</span>
              <h3>{String(sourceVideo.originalFilename ?? 'Source footage')}</h3>
              <p>{String(sourceVideo.summary ?? 'No source summary available.')}</p>
            </section>
          )}

          <section className="detail-section">
            <div className="detail-section-heading">
              <span className="eyebrow">Platform posts</span>
              <small>
                {variants.length} variant{variants.length === 1 ? '' : 's'}
              </small>
            </div>
            {variants.length > 0 ? (
              <div className="detail-variant-list">
                {variants.map((variant) => (
                  <article key={String(variant.id ?? variant.platform)}>
                    <div className="card-topline">
                      <div>
                        <b>{humanize(String(variant.platform ?? 'Platform'))}</b>
                        <span>{humanize(String(variant.format ?? ''))}</span>
                      </div>
                      {Boolean(variant.scheduledAt) && (
                        <small>{formatDateTime(variant.scheduledAt)}</small>
                      )}
                    </div>
                    {Boolean(variant.title) && <h3>{String(variant.title)}</h3>}
                    {Boolean(variant.caption) && <p>{String(variant.caption)}</p>}
                    {Boolean(variant.description) && (
                      <p className="variant-description">{String(variant.description)}</p>
                    )}
                    {Array.isArray(variant.hashtags) && variant.hashtags.length > 0 && (
                      <div className="detail-hashtags">
                        {variant.hashtags.map((tag) => (
                          <span key={String(tag)}>#{String(tag).replace(/^#/u, '')}</span>
                        ))}
                      </div>
                    )}
                    {Boolean(variant.callToAction) && (
                      <div className="variant-cta">
                        <small>Call to action</small>
                        <span>{String(variant.callToAction)}</span>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <p className="detail-empty">No platform variants have been generated yet.</p>
            )}
          </section>

          {claims.length > 0 && (
            <section className="detail-section">
              <div className="detail-section-heading">
                <span className="eyebrow">Supported claims</span>
                <small>{claims.length}</small>
              </div>
              <ul className="detail-claims">
                {claims.map((claim) => (
                  <li key={String(claim.id)}>
                    <span>{String(claim.claim ?? '')}</span>
                    <small>{Number(claim.confidence ?? 0)}% confidence</small>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </section>
    </div>
  );
}

function MediaAttachment({ asset, title }: { asset: JsonRecord; title: string }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState(false);
  const id = String(asset.id ?? '');
  const mimeType = String(asset.mimeType ?? '');

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    let objectUrl = '';
    setUrl('');
    setError(false);
    void fetch(`${API_URL}/api/media/${encodeURIComponent(id)}`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) throw new Error(`Media request failed (${response.status})`);
        return response.blob();
      })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((reason: unknown) => {
        if (!(reason instanceof DOMException && reason.name === 'AbortError')) setError(true);
      });
    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);

  if (error)
    return (
      <div className="detail-media-unavailable">
        <Icon name="alert" />
        <span>Media unavailable</span>
      </div>
    );
  if (!url) return <div className="detail-media-loading">Loading media…</div>;
  if (mimeType.startsWith('video/'))
    return <video src={url} controls preload="metadata" aria-label={`${title} video`} />;
  if (mimeType.startsWith('image/')) return <img src={url} alt={`${title} attachment`} />;
  return (
    <a className="detail-media-file" href={url} download>
      Download {humanize(String(asset.kind ?? 'media asset'))}
    </a>
  );
}

function VideoInbox({
  data,
  mutate,
  reload,
}: {
  data: unknown;
  mutate: (path: string, init?: RequestInit) => Promise<unknown>;
  reload: () => Promise<void>;
}) {
  const items = Array.isArray(data) ? data.filter(isRecord) : [];
  const [file, setFile] = useState<File | null>(null);
  const [uploadStatus, setUploadStatus] = useState('');
  const [uploadStatusTone, setUploadStatusTone] = useState<'success' | 'error' | ''>('');
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const stableItems = items.filter((item) => Number(item.stableScans ?? 0) >= 2).length;
  const checkingItems = items.length - stableItems;
  const totalSize = items.reduce((sum, item) => sum + Number(item.size ?? 0), 0);

  const chooseFile = (nextFile: File | null) => {
    if (!nextFile) return;
    const extension = nextFile.name.split('.').pop()?.toLowerCase();
    const supported =
      nextFile.type.startsWith('video/') ||
      (extension ? ['mp4', 'mov', 'mkv', 'webm', 'm4v'].includes(extension) : false);
    if (!supported) {
      setFile(null);
      setUploadStatus('Choose an MP4, MOV, MKV, WEBM, or M4V video file.');
      setUploadStatusTone('error');
      if (fileInput.current) fileInput.current.value = '';
      return;
    }
    setFile(nextFile);
    setUploadStatus('');
    setUploadStatusTone('');
  };

  const clearFile = () => {
    setFile(null);
    setUploadStatus('');
    setUploadStatusTone('');
    if (fileInput.current) fileInput.current.value = '';
  };

  const dropFile = (event: ReactDragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (!uploading) chooseFile(event.dataTransfer.files?.[0] ?? null);
  };

  const upload = async (event: FormEvent) => {
    event.preventDefault();
    if (!file || uploading) return;
    setUploading(true);
    setUploadStatus(`Uploading ${file.name}…`);
    setUploadStatusTone('');
    try {
      const result = await mutate('/api/video-inbox/upload', {
        method: 'POST',
        body: file,
        headers: {
          'content-type': file.type || 'application/octet-stream',
          'x-file-name': encodeURIComponent(file.name),
          'x-file-size': String(file.size),
        },
      });
      const warning = isRecord(result) && typeof result.warning === 'string' ? result.warning : '';
      setUploadStatus(
        warning
          ? `Upload complete. ${warning}`
          : 'Upload complete. The watched inbox scan has started.',
      );
      setUploadStatusTone('success');
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      await reload();
    } catch (error) {
      setUploadStatus(error instanceof Error ? error.message : 'Video upload failed');
      setUploadStatusTone('error');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="video-inbox-view">
      <form className="video-upload-card" onSubmit={(event) => void upload(event)}>
        <div className="video-upload-intro">
          <span className="video-upload-icon">
            <Icon name="camera" />
          </span>
          <div className="video-upload-copy">
            <span className="eyebrow">Watched media inbox</span>
            <h2>Add source footage</h2>
            <p>
              Upload original 1122 footage here. Every file is checked for stability, integrity,
              duplicates, and valid video content before processing.
            </p>
          </div>
          <div className="video-upload-assurances" aria-label="Upload safeguards">
            <span>
              <Icon name="shield" /> Originals stay unchanged
            </span>
            <span>
              <Icon name="check" /> Integrity checked
            </span>
          </div>
        </div>

        <label
          className={`video-drop-zone ${dragActive ? 'drag-active' : ''} ${file ? 'has-file' : ''}`}
          onDragEnter={(event) => {
            event.preventDefault();
            if (!uploading) setDragActive(true);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null))
              setDragActive(false);
          }}
          onDrop={dropFile}
        >
          <input
            ref={fileInput}
            type="file"
            accept="video/mp4,video/quicktime,video/x-m4v,video/x-matroska,video/webm,.mp4,.mov,.mkv,.webm,.m4v"
            disabled={uploading}
            onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
          />
          <span className="video-drop-icon">
            <Icon name={file ? 'check' : 'plus'} />
          </span>
          <span className="video-drop-copy">
            <b>{file ? 'Video ready to upload' : 'Drop a video here'}</b>
            <small>
              {file ? 'Choose another file to replace it' : 'or click to browse your device'}
            </small>
          </span>
          <span className="video-format-note">MP4 · MOV · MKV · WEBM · M4V</span>
        </label>

        <div className="video-upload-footer">
          <div className="video-selected-file">
            {file ? (
              <>
                <span className="video-file-type">
                  {file.name.split('.').pop()?.toUpperCase() || 'VIDEO'}
                </span>
                <span>
                  <b title={file.name}>{file.name}</b>
                  <small>{formatFileSize(file.size)} · Ready to upload</small>
                </span>
                <button
                  type="button"
                  onClick={clearFile}
                  disabled={uploading}
                  aria-label={`Remove ${file.name}`}
                >
                  ×
                </button>
              </>
            ) : (
              <span className="video-no-file">
                <Icon name="inbox" /> No video selected
              </span>
            )}
          </div>
          <button
            className="primary video-upload-button"
            type="submit"
            disabled={!file || uploading}
          >
            <Icon name={uploading ? 'refresh' : 'inbox'} />
            {uploading ? 'Uploading…' : 'Upload to inbox'}
          </button>
        </div>
        {uploading && (
          <span className="video-upload-progress" aria-hidden="true">
            <i />
          </span>
        )}
        {uploadStatus && (
          <p
            className={`form-status video-upload-status ${uploadStatusTone}`}
            role="status"
            aria-live="polite"
          >
            <Icon
              name={
                uploadStatusTone === 'error'
                  ? 'alert'
                  : uploadStatusTone === 'success'
                    ? 'check'
                    : 'refresh'
              }
            />
            {uploadStatus}
          </p>
        )}
      </form>

      {items.length === 0 ? (
        <Empty
          message="The watched inbox is clear. Upload source footage above to begin processing."
          icon="inbox"
          action="Accepted: MP4, MOV, MKV, WEBM, and M4V"
        />
      ) : (
        <section className="video-inbox-queue" aria-labelledby="video-inbox-queue-title">
          <div className="video-queue-toolbar">
            <div>
              <span className="eyebrow">Processing queue</span>
              <h2 id="video-inbox-queue-title">Inbox activity</h2>
              <p>Source footage currently being observed by the media scanner.</p>
            </div>
            <div className="video-queue-summary" aria-label="Inbox summary">
              <span>
                <b>{items.length}</b>
                <small>Total</small>
              </span>
              <span className="stable">
                <b>{stableItems}</b>
                <small>Stable</small>
              </span>
              <span className="checking">
                <b>{checkingItems}</b>
                <small>Checking</small>
              </span>
              <span>
                <b>{formatFileSize(totalSize)}</b>
                <small>Combined</small>
              </span>
            </div>
          </div>
          <div className="video-inbox-grid">
            {items.map((item) => {
              const scans = Number(item.stableScans ?? 0);
              const stable = scans >= 2;
              return (
                <article className="video-inbox-item" key={String(item.id)}>
                  <span className={`video-inbox-thumbnail ${stable ? 'stable' : ''}`}>
                    <Icon name={stable ? 'check' : 'camera'} />
                    <small>
                      {String(item.filename ?? '')
                        .split('.')
                        .pop()
                        ?.toUpperCase() || 'VIDEO'}
                    </small>
                  </span>
                  <div className="video-inbox-item-copy">
                    <div className="card-topline">
                      <span className="eyebrow">Source footage</span>
                      <StatusBadge value={stable ? 'STABLE' : 'CHECKING'} />
                    </div>
                    <h3 title={String(item.originalFilename ?? item.filename ?? 'Untitled video')}>
                      {String(item.originalFilename ?? item.filename ?? 'Untitled video')}
                    </h3>
                    <div className="video-inbox-meta">
                      <span>{formatFileSize(Number(item.size ?? 0))}</span>
                      <span>Seen {formatDateTime(item.lastSeenAt)}</span>
                    </div>
                    <div className="video-scan-progress">
                      <span>
                        <small>Stability checks</small>
                        <b>{Math.min(scans, 2)} / 2</b>
                      </span>
                      <i>
                        <span style={{ width: `${Math.min(100, (scans / 2) * 100)}%` }} />
                      </i>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

function Insights({ data }: { data: unknown }) {
  const items = Array.isArray(data) ? data.filter(isRecord) : [];
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [showHistory, setShowHistory] = useState(false);
  const now = Date.now();
  const active = items.filter((item) => {
    if (!item.validUntil) return true;
    const value = new Date(String(item.validUntil)).getTime();
    return Number.isFinite(value) && value >= now;
  });
  const visible = (showHistory ? items : active).filter(
    (item) => typeFilter === 'ALL' || String(item.type) === typeFilter,
  );
  const strongestLift = active.reduce((maximum, item) => {
    const evidence = isRecord(item.evidence) ? item.evidence : {};
    return Math.max(maximum, Number(evidence.liftPercent ?? 0));
  }, 0);
  return (
    <div className="insights-view">
      <section className="insight-summary-grid" aria-label="Performance insight summary">
        <article>
          <span>Active insights</span>
          <strong>{active.length}</strong>
          <small>Currently valid lessons</small>
        </article>
        <article>
          <span>Insight coverage</span>
          <strong>{new Set(active.map((item) => String(item.type))).size}/6</strong>
          <small>Performance dimensions</small>
        </article>
        <article>
          <span>Strongest lift</span>
          <strong>
            {strongestLift >= 0 ? '+' : ''}
            {strongestLift}%
          </strong>
          <small>Compared with baseline</small>
        </article>
      </section>

      <section className="insight-type-grid" aria-label="Insight types">
        {insightTypes.map((type) => {
          const count = active.filter((item) => String(item.type) === type.id).length;
          return (
            <button
              type="button"
              className={typeFilter === type.id ? 'active' : ''}
              key={type.id}
              onClick={() => setTypeFilter(typeFilter === type.id ? 'ALL' : type.id)}
            >
              <span className="settings-icon">
                <Icon name={type.icon} />
              </span>
              <span>
                <b>{type.label}</b>
                <small>{type.help}</small>
              </span>
              <strong>{count}</strong>
            </button>
          );
        })}
      </section>

      <div className="collection-toolbar insight-toolbar">
        <div>
          <strong>{visible.length}</strong>
          <span>{showHistory ? 'saved insights' : 'active insights'}</span>
        </div>
        <div className="toolbar-controls">
          <div className="filter-tabs">
            <button className={!showHistory ? 'active' : ''} onClick={() => setShowHistory(false)}>
              Current
            </button>
            <button className={showHistory ? 'active' : ''} onClick={() => setShowHistory(true)}>
              Include history
            </button>
          </div>
          {typeFilter !== 'ALL' && (
            <button onClick={() => setTypeFilter('ALL')}>Clear type filter</button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <Empty
          message="Insights appear after at least five comparable published posts have normalized performance metrics. Missing types remain visible above so coverage gaps are explicit."
          icon="chart"
        />
      ) : (
        <section className="insight-grid">
          {visible.map((item) => {
            const type = insightTypes.find((candidate) => candidate.id === String(item.type));
            const evidence = isRecord(item.evidence) ? item.evidence : {};
            const isActive = !item.validUntil || new Date(String(item.validUntil)).getTime() >= now;
            return (
              <article className="insight-card" key={String(item.id)}>
                <div className="card-topline">
                  <span className="settings-icon">
                    <Icon name={type?.icon ?? 'chart'} />
                  </span>
                  <StatusBadge value={isActive ? 'ACTIVE' : 'HISTORICAL'} />
                </div>
                <span className="eyebrow">
                  {type?.label ?? humanize(String(item.type ?? 'Insight'))}
                </span>
                <h2>{String(item.statement ?? item.title ?? 'Performance insight')}</h2>
                <p>{type?.help ?? 'Evidence-backed performance lesson.'}</p>
                <div className="insight-evidence-grid">
                  <span>
                    <small>Confidence</small>
                    <b>{Number(item.confidence ?? 0)}%</b>
                  </span>
                  <span>
                    <small>Sample</small>
                    <b>{Number(item.sampleSize ?? 0)} posts</b>
                  </span>
                  <span>
                    <small>Lift</small>
                    <b>
                      {Number(evidence.liftPercent ?? 0) >= 0 ? '+' : ''}
                      {Number(evidence.liftPercent ?? 0)}%
                    </b>
                  </span>
                  <span>
                    <small>Dimension</small>
                    <b>{humanize(String(evidence.key ?? '—'))}</b>
                  </span>
                </div>
                <div
                  className="confidence-track"
                  aria-label={`${Number(item.confidence ?? 0)} percent confidence`}
                >
                  <span
                    style={{
                      width: `${Math.max(0, Math.min(100, Number(item.confidence ?? 0)))}%`,
                    }}
                  />
                </div>
                <footer>
                  <span>Valid from {formatDate(item.validFrom)}</span>
                  {Boolean(item.validUntil) && <span>Until {formatDate(item.validUntil)}</span>}
                </footer>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}

function AgentRuns({ data }: { data: unknown }) {
  const items = Array.isArray(data) ? data.filter(isRecord) : [];
  if (items.length === 0)
    return <Empty message="No agent runs have been recorded yet." icon="pulse" />;
  const active = items.filter(
    (item) => !['COMPLETED', 'FAILED'].includes(String(item.status ?? '')),
  ).length;
  const failed = items.filter((item) => String(item.status ?? '') === 'FAILED').length;
  return (
    <div className="runs-view">
      <div className="run-summary">
        <span>
          <Icon name="pulse" />
          <b>{items.length}</b>
          <small>Recent runs</small>
        </span>
        <span>
          <Icon name="refresh" />
          <b>{active}</b>
          <small>In progress</small>
        </span>
        <span>
          <Icon name="alert" />
          <b>{failed}</b>
          <small>Need attention</small>
        </span>
      </div>
      <section className="run-table" aria-label="Recent agent runs">
        <header>
          <span>Workflow</span>
          <span>Started</span>
          <span>Duration</span>
          <span>Status</span>
        </header>
        {items.slice(0, 50).map((item) => (
          <article key={String(item.id)}>
            <span className="run-name">
              <i>
                <Icon name={agentRunIcon(String(item.type ?? ''))} />
              </i>
              <span>
                <b>{humanize(String(item.type ?? 'Agent run').toLowerCase())}</b>
                <small>{shortReference(item.outputReference ?? item.inputReference)}</small>
              </span>
            </span>
            <span>{formatDateTime(item.startedAt)}</span>
            <span>{durationBetween(item.startedAt, item.completedAt)}</span>
            <StatusBadge value={String(item.status ?? 'UNKNOWN')} />
          </article>
        ))}
      </section>
    </div>
  );
}

function CollectionToolbar({
  count,
  label,
  query,
  onQuery,
  children,
}: {
  count: number;
  label: string;
  query: string;
  onQuery: (value: string) => void;
  children?: ReactNode;
}) {
  return (
    <div className="collection-toolbar">
      <div>
        <strong>{count}</strong>
        <span>{label}</span>
      </div>
      <div className="toolbar-controls">
        {children && <div className="filter-tabs">{children}</div>}
        <label className="search-control">
          <Icon name="search" />
          <input
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder={`Search ${label}`}
          />
        </label>
      </div>
    </div>
  );
}

function ReviewQueue({
  data,
  mutate,
  reload,
}: {
  data: unknown;
  mutate: (path: string, init?: RequestInit) => Promise<unknown>;
  reload: () => Promise<void>;
}) {
  const items = Array.isArray(data) ? (data as JsonRecord[]) : [];
  const [coreIdea, setCoreIdea] = useState('');
  const [objective, setObjective] = useState('Create a meaningful 1122 post on demand');
  const [pillar, setPillar] = useState('1122');
  const [availablePillars, setAvailablePillars] = useState<ContentPillarDefinition[]>(
    normalizePillars(undefined),
  );
  const [requestStatus, setRequestStatus] = useState('');

  useEffect(() => {
    let active = true;
    void mutate('/api/settings').then((result) => {
      if (!active || !Array.isArray(result)) return;
      const setting = result.find((item) => isRecord(item) && item.key === 'content_pillars');
      const configured = normalizePillars(isRecord(setting) ? setting.value : undefined).filter(
        (item) => item.enabled,
      );
      if (!configured.length) return;
      setAvailablePillars(configured);
      setPillar((current) =>
        configured.some((item) => item.id === current) ? current : configured[0]!.id,
      );
    });
    return () => {
      active = false;
    };
  }, [mutate]);
  const action = async (id: string, name: string, body?: unknown) => {
    await mutate(`/api/content/${id}/${name}`, {
      method: 'POST',
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    await reload();
  };
  const approveAndSend = async (id: string) => {
    await mutate(`/api/content/${id}/approve-and-send`, { method: 'POST' });
    await reload();
  };
  const createOnDemand = async (event: FormEvent) => {
    event.preventDefault();
    setRequestStatus('Starting generation…');
    try {
      const result = await mutate('/api/content/on-demand', {
        method: 'POST',
        body: JSON.stringify({ coreIdea, objective, pillar }),
      });
      const contentId = isRecord(result) ? String(result.contentId ?? '') : '';
      setRequestStatus(
        contentId
          ? `Generation started for ${contentId}. It will enter this queue after verification.`
          : 'Generation started. It will enter this queue after verification.',
      );
      setCoreIdea('');
    } catch (error) {
      setRequestStatus(error instanceof Error ? error.message : 'Unable to start generation');
    }
  };
  const verifyForPostiz = async (id: string) => {
    const readiness = await mutate(`/api/content/${id}/publication-readiness`);
    if (!isRecord(readiness)) return;
    const blockers = Array.isArray(readiness.blockers) ? readiness.blockers.map(String) : [];
    window.alert(
      readiness.ready
        ? 'Ready for approval and live Postiz submission.'
        : `Not ready for Postiz:\n${blockers.join('\n')}`,
    );
  };
  const configureSchedule = async (id: string) => {
    const value = window.prompt(
      'Enter an ISO date/time for the base schedule, or leave blank to create Postiz drafts.',
      '',
    );
    if (value === null) return;
    await mutate(`/api/content/${id}/schedule`, {
      method: 'PATCH',
      body: JSON.stringify({ scheduledAt: value.trim() || null }),
    });
    await reload();
  };
  return (
    <section className="stack">
      <form
        className="campaign-form on-demand-form"
        onSubmit={(event) => void createOnDemand(event)}
      >
        <div className="form-heading">
          <div>
            <span className="eyebrow">On-demand workflow</span>
            <h2>Create a post for review</h2>
            <p>
              Codex generates native variants, then originality, media, and editorial gates run
              before approval.
            </p>
          </div>
        </div>
        <label>
          <span>Core idea</span>
          <textarea
            required
            minLength={40}
            maxLength={2000}
            value={coreIdea}
            onChange={(event) => setCoreIdea(event.target.value)}
            placeholder="What does 1122 have something meaningful to say about?"
          />
        </label>
        <div className="form-grid">
          <label>
            <span>Objective</span>
            <input
              value={objective}
              maxLength={500}
              onChange={(event) => setObjective(event.target.value)}
            />
          </label>
          <label>
            <span>Content pillar</span>
            <select value={pillar} onChange={(event) => setPillar(event.target.value)}>
              {availablePillars.map((item) => (
                <option value={item.id} key={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <button className="primary form-submit" type="submit">
          <Icon name="spark" /> Generate and verify
        </button>
        {requestStatus && <p className="form-status">{requestStatus}</p>}
      </form>
      {items.length === 0 && (
        <Empty
          message="The approval queue is clear. New content will appear here after it passes automated quality checks."
          icon="shield"
        />
      )}
      {items.map((item) => (
        <article className="review-card platform-card" key={String(item.id)}>
          <div className="review-heading">
            <div>
              <span className="eyebrow">{String(item.pillar ?? '')}</span>
              <h2>{String(item.title ?? item.coreIdea ?? 'Untitled content')}</h2>
            </div>
            <span className={`risk ${String(item.riskLevel ?? 'LOW').toLowerCase()}`}>
              {String(item.riskLevel ?? 'LOW')} risk
            </span>
          </div>
          <p>{String(item.coreIdea ?? '')}</p>
          <ScoreRow item={item} />
          <ReviewEvidence item={item} />
          <div className="actions">
            <button className="primary" onClick={() => void action(String(item.id), 'approve')}>
              <Icon name="check" /> Approve
            </button>
            <button
              onClick={() =>
                void action(String(item.id), 'reject', {
                  reason: window.prompt('Reason code', 'TOO_GENERIC') ?? 'TOO_GENERIC',
                })
              }
            >
              <Icon name="alert" /> Reject
            </button>
            <button onClick={() => void action(String(item.id), 'regenerate')}>
              <Icon name="refresh" /> Regenerate
            </button>
            <button onClick={() => void verifyForPostiz(String(item.id))}>
              <Icon name="shield" /> Verify for Postiz
            </button>
            <button onClick={() => void configureSchedule(String(item.id))}>
              <Icon name="calendar" /> Schedule
            </button>
            <button onClick={() => void approveAndSend(String(item.id))}>
              <Icon name="send" /> Approve &amp; submit
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}

function ReviewEvidence({ item }: { item: JsonRecord }) {
  const variants = Array.isArray(item.variants) ? item.variants.filter(isRecord) : [];
  const reviews = Array.isArray(item.reviews) ? item.reviews.filter(isRecord) : [];
  const feedback = reviews.flatMap((review) =>
    Array.isArray(review.feedback) ? review.feedback.filter(isRecord) : [],
  );
  return (
    <details className="review-evidence">
      <summary>
        <span>
          <Icon name="book" /> Review evidence
        </span>
        <small>
          {variants.length} platform variants · {feedback.length} notes
        </small>
      </summary>
      <div className="evidence-body">
        {variants.length > 0 && (
          <div>
            <span className="input-label">Platform variants</span>
            <div className="variant-list">
              {variants.map((variant) => (
                <article key={String(variant.id ?? variant.platform)}>
                  <div className="card-topline">
                    <b>{humanize(String(variant.platform ?? 'Platform'))}</b>
                    <span>{humanize(String(variant.format ?? ''))}</span>
                  </div>
                  <p>{String(variant.caption ?? variant.description ?? 'No preview available')}</p>
                </article>
              ))}
            </div>
          </div>
        )}
        {feedback.length > 0 && (
          <div>
            <span className="input-label">Editorial notes</span>
            <ul className="feedback-list">
              {feedback.map((note, index) => (
                <li key={String(note.id ?? index)}>
                  <Icon name="check" />
                  <span>{String(note.reason ?? note.note ?? '')}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </details>
  );
}

function Campaigns({
  data,
  mutate,
  reload,
}: {
  data: unknown;
  mutate: (path: string, init?: RequestInit) => Promise<unknown>;
  reload: () => Promise<void>;
}) {
  const items = Array.isArray(data) ? (data as JsonRecord[]) : [];
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    await mutate('/api/campaigns', {
      method: 'POST',
      body: JSON.stringify({
        ...values,
        audience: String(values.audience ?? '')
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
      }),
    });
    form.reset();
    await reload();
  };
  const setStatus = async (id: string, status: string) => {
    await mutate(`/api/campaigns/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    await reload();
  };
  return (
    <section className="campaign-layout">
      <form className="campaign-form panel" onSubmit={(event) => void submit(event)}>
        <div className="form-heading">
          <span className="settings-icon">
            <Icon name="flag" />
          </span>
          <div>
            <span className="eyebrow">New campaign</span>
            <h2>Define the brief</h2>
            <p>Give the agent a clear objective, audience, and call to action.</p>
          </div>
        </div>
        <label>
          <span>Campaign name</span>
          <input name="name" placeholder="e.g. Builder judgment in practice" required />
        </label>
        <label>
          <span>Business objective</span>
          <textarea
            name="objective"
            placeholder="What should this campaign change or make clearer?"
            rows={3}
            required
          />
        </label>
        <div className="form-grid">
          <label>
            <span>Priority</span>
            <select name="priority" defaultValue="HIGH">
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </label>
          <label>
            <span>Starting status</span>
            <select name="status" defaultValue="DRAFT">
              <option value="DRAFT">Draft</option>
              <option value="ACTIVE">Active</option>
            </select>
          </label>
          <label>
            <span>Starts</span>
            <input name="startsAt" type="datetime-local" required />
          </label>
          <label>
            <span>Ends</span>
            <input name="endsAt" type="datetime-local" required />
          </label>
        </div>
        <label>
          <span>Audience</span>
          <input name="audience" placeholder="Students, builders, technical learners" />
        </label>
        <label>
          <span>Call to action</span>
          <input name="callToAction" placeholder="What should the audience do next?" required />
        </label>
        <button className="primary form-submit" type="submit">
          <Icon name="plus" /> Create campaign
        </button>
      </form>
      <section className="campaign-list">
        <div className="section-heading">
          <div>
            <span className="eyebrow">Campaign portfolio</span>
            <h2>
              {items.length} campaign{items.length === 1 ? '' : 's'}
            </h2>
          </div>
        </div>
        {items.map((item) => (
          <article className="campaign-card" key={String(item.id)}>
            <div className="card-topline">
              <span className="eyebrow">{String(item.priority ?? 'MEDIUM')} priority</span>
              <StatusBadge value={String(item.status ?? 'DRAFT')} />
            </div>
            <h2>{String(item.name ?? 'Untitled campaign')}</h2>
            <p>{String(item.objective)}</p>
            {Array.isArray(item.audience) && (
              <div className="chip-row">
                {item.audience.map((audience) => (
                  <span key={String(audience)}>{String(audience)}</span>
                ))}
              </div>
            )}
            <div className="campaign-cta">
              <Icon name="flag" />
              <span>
                <small>Call to action</small>
                <b>{String(item.callToAction ?? 'Not set')}</b>
              </span>
            </div>
            <footer>
              <span>
                <Icon name="calendar" /> {formatDate(item.startsAt)} – {formatDate(item.endsAt)}
              </span>
              <div className="actions compact">
                {['ACTIVE', 'PAUSED', 'COMPLETED'].map((status) => (
                  <button
                    className={String(item.status) === status ? 'active' : ''}
                    key={status}
                    onClick={() => void setStatus(String(item.id), status)}
                  >
                    {humanize(status.toLowerCase())}
                  </button>
                ))}
              </div>
            </footer>
          </article>
        ))}
      </section>
    </section>
  );
}

function Settings({
  data,
  mutate,
  reload,
}: {
  data: unknown;
  mutate: (path: string, init?: RequestInit) => Promise<unknown>;
  reload: () => Promise<void>;
}) {
  const items = Array.isArray(data) ? (data as JsonRecord[]) : [];
  const settings = Object.fromEntries(items.map((item) => [String(item.key), item.value]));
  const [dailyTarget, setDailyTarget] = useState(3);
  const [thresholds, setThresholds] = useState<QualityThresholds>(defaultThresholds);
  const [approvalRequired, setApprovalRequired] = useState(true);
  const [canDisableApproval, setCanDisableApproval] = useState(false);
  const [approvalReason, setApprovalReason] = useState('Checking production policy…');
  const [pillars, setPillars] = useState<ContentPillarDefinition[]>(defaultPillars);
  const [sources, setSources] = useState<ResearchSource[]>(defaultResearchSources);
  const [publishing, setPublishing] = useState<PublishingPreferences>(defaultPublishing);
  const [saveStates, setSaveStates] = useState<Record<string, SaveState>>({});
  const [newPillar, setNewPillar] = useState({ label: '', description: '' });
  const [newSource, setNewSource] = useState({ name: '', url: '', category: '', primary: true });
  const [activeSection, setActiveSection] = useState('workflow');

  const baselineDailyTarget = normalizedDailyTarget(settings.daily_content_target);
  const baselineThresholds = normalizeThresholds(settings.quality_thresholds);
  const baselinePillars = normalizePillars(settings.content_pillars);
  const baselineSources = normalizeSources(settings.research_sources);
  const baselinePublishing = normalizePublishing(settings.publishing_preferences);
  const dirtyBySection: Record<string, boolean> = {
    workflow: dailyTarget !== baselineDailyTarget,
    quality: !sameSetting(thresholds, baselineThresholds),
    pillars: !sameSetting(pillars, baselinePillars),
    research: !sameSetting(sources, baselineSources),
    publishing: !sameSetting(publishing, baselinePublishing),
    codex: false,
  };
  const unsavedCount = Object.values(dirtyBySection).filter(Boolean).length;

  useEffect(() => {
    setDailyTarget(normalizedDailyTarget(settings.daily_content_target));
    setThresholds(normalizeThresholds(settings.quality_thresholds));
    setApprovalRequired(settings.approval_mode !== 'HYBRID');
    setPillars(normalizePillars(settings.content_pillars));
    setSources(normalizeSources(settings.research_sources));
    setPublishing(normalizePublishing(settings.publishing_preferences));
  }, [data]);

  useEffect(() => {
    let active = true;
    void mutate('/api/settings/capabilities').then((result) => {
      if (!active || !isRecord(result)) return;
      setCanDisableApproval(Boolean(result.canDisableManualApproval));
      setApprovalReason(String(result.reason ?? 'Manual approval policy is active.'));
    });
    return () => {
      active = false;
    };
  }, [mutate]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((left, right) => left.boundingClientRect.top - right.boundingClientRect.top);
        if (visible[0]?.target.id) setActiveSection(visible[0].target.id);
      },
      { rootMargin: '-18% 0px -68% 0px', threshold: [0, 0.2, 0.6] },
    );
    for (const section of settingsSections) {
      const element = document.getElementById(section.id);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (unsavedCount === 0) return;
    const warnBeforeLeaving = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warnBeforeLeaving);
    return () => window.removeEventListener('beforeunload', warnBeforeLeaving);
  }, [unsavedCount]);

  const save = async (key: string, value: unknown) => {
    setSaveStates((current) => ({ ...current, [key]: 'saving' }));
    try {
      await mutate(`/api/settings/${encodeURIComponent(key)}`, {
        method: 'PUT',
        body: JSON.stringify({ value }),
      });
      setSaveStates((current) => ({ ...current, [key]: 'saved' }));
      await reload();
    } catch {
      setSaveStates((current) => ({ ...current, [key]: 'error' }));
    }
  };

  const updatePillar = (id: string, patch: Partial<ContentPillarDefinition>) => {
    setPillars((current) =>
      current.map((pillar) => (pillar.id === id ? { ...pillar, ...patch } : pillar)),
    );
  };

  const addPillar = () => {
    const label = newPillar.label.trim();
    if (label.length < 2) return;
    const baseId = settingIdentifier(label, 'PILLAR');
    let id = baseId;
    let suffix = 2;
    while (pillars.some((pillar) => pillar.id === id)) id = `${baseId}_${suffix++}`;
    setPillars((current) => [
      ...current,
      { id, label, description: newPillar.description.trim(), enabled: true },
    ]);
    setNewPillar({ label: '', description: '' });
  };

  const updateSource = (id: string, patch: Partial<ResearchSource>) => {
    setSources((current) =>
      current.map((source) => (source.id === id ? { ...source, ...patch } : source)),
    );
  };

  const addSource = () => {
    const name = newSource.name.trim();
    const url = newSource.url.trim();
    const category = newSource.category.trim();
    if (name.length < 2 || !url || category.length < 2) return;
    setSources((current) => [
      ...current,
      {
        id: `source-${crypto.randomUUID()}`,
        name,
        url,
        category,
        primary: newSource.primary,
        enabled: true,
      },
    ]);
    setNewSource({ name: '', url: '', category: '', primary: true });
  };

  const configuredCount = Math.min(6, items.filter((item) => item.value !== null).length);

  return (
    <section className="settings-shell">
      <div className="settings-summary panel">
        <div className="summary-copy">
          <span className="settings-icon settings-icon-large" aria-hidden="true">
            <Icon name="sliders" />
          </span>
          <div>
            <span className="eyebrow">Workspace configuration</span>
            <h2>Set the guardrails. Keep the workflow simple.</h2>
            <p>
              Every control below maps to an operational setting. Changes only apply when saved.
            </p>
          </div>
        </div>
        <div className="settings-summary-aside">
          <div className="settings-summary-pills" aria-label="Current configuration summary">
            <span>
              <Icon name="shield" /> {approvalRequired ? 'Manual approval' : 'Hybrid dry run'}
            </span>
            <span>
              <Icon name="grid" /> {pillars.filter((pillar) => pillar.enabled).length} active
              pillars
            </span>
          </div>
          <div className="setup-meter" aria-label={`${configuredCount} of 6 settings configured`}>
            <div>
              <span>
                {unsavedCount
                  ? `${unsavedCount} section${unsavedCount === 1 ? '' : 's'} to save`
                  : 'Setup'}
              </span>
              <strong>
                {configuredCount}
                <small>/6</small>
              </strong>
            </div>
            <div className="meter-track">
              <span style={{ width: `${(configuredCount / 6) * 100}%` }} />
            </div>
            <small className={unsavedCount ? 'unsaved-summary' : ''}>
              {unsavedCount
                ? 'Review and save your changes below'
                : configuredCount === 6
                  ? 'All settings configured'
                  : `${6 - configuredCount} optional settings left`}
            </small>
          </div>
        </div>
      </div>

      <nav className="settings-nav" aria-label="Settings sections">
        <span className="settings-nav-label">Settings</span>
        {settingsSections.map((section) => (
          <a
            className={activeSection === section.id ? 'active' : ''}
            href={`#${section.id}`}
            aria-current={activeSection === section.id ? 'location' : undefined}
            key={section.id}
            onClick={() => setActiveSection(section.id)}
          >
            <Icon name={section.icon} />
            <span>{section.label}</span>
            {dirtyBySection[section.id] && <i aria-label="Unsaved changes" />}
          </a>
        ))}
        <div className={`settings-nav-state ${unsavedCount ? 'dirty' : ''}`}>
          <span>{unsavedCount ? `${unsavedCount} unsaved` : 'All changes saved'}</span>
          <small>{unsavedCount ? 'Save each section' : 'Configuration is current'}</small>
        </div>
      </nav>

      <div className="settings-content">
        <SettingsCard
          id="workflow"
          icon="shield"
          eyebrow="Safety & output"
          title="Workflow"
          description="Control how work is approved and how much content the team aims to prepare each day."
        >
          <div className="setting-row">
            <div className="setting-copy">
              <h3>Approval mode</h3>
              <p>{approvalReason}</p>
            </div>
            <button
              type="button"
              className={`approval-choice approval-toggle ${approvalRequired ? 'selected' : ''}`}
              aria-pressed={approvalRequired}
              disabled={!canDisableApproval || saveStates.approval_mode === 'saving'}
              onClick={() => {
                const next = !approvalRequired;
                setApprovalRequired(next);
                void save('approval_mode', next ? 'MANUAL' : 'HYBRID');
              }}
            >
              <span className="choice-check">
                <Icon name={approvalRequired ? 'check' : 'refresh'} />
              </span>
              <span>
                <b>{approvalRequired ? 'Manual review required' : 'Hybrid dry run'}</b>
                <small>
                  {canDisableApproval ? 'Select to toggle' : 'Locked by production policy'}
                </small>
              </span>
              <span className="recommended-badge">{approvalRequired ? 'On' : 'Off'}</span>
            </button>
          </div>
          <div className="setting-divider" />
          <div className="setting-row target-row">
            <div className="setting-copy">
              <h3>Daily content target</h3>
              <p>A planning target, not a quota. Quality gates still decide what moves forward.</p>
            </div>
            <div className="target-control">
              <button
                className="step-button"
                type="button"
                aria-label="Decrease daily target"
                disabled={dailyTarget <= 1}
                onClick={() => setDailyTarget((value) => Math.max(1, value - 1))}
              >
                −
              </button>
              <output aria-live="polite">
                <strong>{dailyTarget}</strong>
                <span>pieces / day</span>
              </output>
              <button
                className="step-button"
                type="button"
                aria-label="Increase daily target"
                disabled={dailyTarget >= 8}
                onClick={() => setDailyTarget((value) => Math.min(8, value + 1))}
              >
                +
              </button>
            </div>
          </div>
          <CardFooter
            note="Manual approval is locked by the current production policy."
            state={saveStates.daily_content_target}
            dirty={dirtyBySection.workflow}
            onReset={() => setDailyTarget(baselineDailyTarget)}
            onSave={() => void save('daily_content_target', dailyTarget)}
          />
        </SettingsCard>

        <SettingsCard
          id="quality"
          icon="spark"
          eyebrow="Review standards"
          title="Quality gates"
          description="Set the minimum score a piece must earn before it can move to approval."
        >
          <div className="threshold-list">
            {qualityFields.map((field) => {
              const value = thresholds[field.key];
              return (
                <label className="threshold-control" key={field.key}>
                  <span className="threshold-label">
                    <span>
                      <b>{field.label}</b>
                      <small>{field.help}</small>
                    </span>
                    <output>{value}</output>
                  </span>
                  <span className="range-wrap">
                    <input
                      type="range"
                      min={field.min}
                      max="100"
                      step="1"
                      value={value}
                      style={{ '--range-progress': `${value}%` } as React.CSSProperties}
                      onChange={(event) =>
                        setThresholds((current) => ({
                          ...current,
                          [field.key]: Number(event.target.value),
                        }))
                      }
                    />
                    <span className="range-scale">
                      <span>{field.min}</span>
                      <span>100</span>
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          <CardFooter
            note="Required minimums are enforced for human voice, originality, and editorial quality."
            state={saveStates.quality_thresholds}
            dirty={dirtyBySection.quality}
            onReset={() => setThresholds(baselineThresholds)}
            onSave={() => void save('quality_thresholds', thresholds)}
          />
        </SettingsCard>

        <SettingsCard
          id="pillars"
          icon="grid"
          eyebrow="Editorial focus"
          title="Content pillars"
          description="Choose the subjects the agent may use when developing ideas. Select at least one."
        >
          <div className="settings-crud-list">
            {pillars.map((pillar) => (
              <div className="settings-crud-row" key={pillar.id}>
                <span className="pillar-mark">
                  <Icon
                    name={defaultPillars.find((item) => item.id === pillar.id)?.icon ?? 'grid'}
                  />
                </span>
                <div className="settings-crud-fields">
                  <input
                    aria-label={`Name for ${pillar.id}`}
                    value={pillar.label}
                    maxLength={80}
                    onChange={(event) => updatePillar(pillar.id, { label: event.target.value })}
                  />
                  <input
                    aria-label={`Description for ${pillar.id}`}
                    value={pillar.description}
                    maxLength={240}
                    placeholder="What belongs in this pillar?"
                    onChange={(event) =>
                      updatePillar(pillar.id, { description: event.target.value })
                    }
                  />
                  <small>{pillar.id}</small>
                </div>
                <button
                  type="button"
                  className={`crud-toggle ${pillar.enabled ? 'active' : ''}`}
                  aria-label={`${pillar.enabled ? 'Disable' : 'Enable'} ${pillar.label}`}
                  aria-pressed={pillar.enabled}
                  onClick={() => updatePillar(pillar.id, { enabled: !pillar.enabled })}
                >
                  <span className="switch">
                    <i />
                  </span>
                </button>
                <button
                  type="button"
                  className="crud-remove"
                  aria-label={`Remove ${pillar.label}`}
                  onClick={() =>
                    setPillars((current) => current.filter((item) => item.id !== pillar.id))
                  }
                >
                  Remove
                </button>
              </div>
            ))}
            <div className="settings-add-row">
              <span className="settings-add-title">
                <Icon name="plus" /> Add a content pillar
              </span>
              <input
                value={newPillar.label}
                maxLength={80}
                placeholder="New pillar name"
                aria-label="New pillar name"
                onChange={(event) =>
                  setNewPillar((current) => ({ ...current, label: event.target.value }))
                }
              />
              <input
                value={newPillar.description}
                maxLength={240}
                placeholder="Short description"
                aria-label="New pillar description"
                onChange={(event) =>
                  setNewPillar((current) => ({ ...current, description: event.target.value }))
                }
              />
              <button
                type="button"
                className="primary"
                disabled={newPillar.label.trim().length < 2}
                onClick={addPillar}
              >
                <Icon name="plus" /> Add pillar
              </button>
            </div>
          </div>
          <CardFooter
            note={`${pillars.filter((pillar) => pillar.enabled).length} active · ${pillars.length} configured`}
            state={saveStates.content_pillars}
            dirty={dirtyBySection.pillars}
            onReset={() => setPillars(baselinePillars)}
            disabled={
              !pillars.some((pillar) => pillar.enabled) ||
              pillars.some((pillar) => pillar.label.trim().length < 2)
            }
            onSave={() => void save('content_pillars', pillars)}
          />
        </SettingsCard>

        <SettingsCard
          id="research"
          icon="radar"
          eyebrow="Signal sources"
          title="Research sources"
          description="Turn trusted feeds on or off. Primary sources receive priority during daily research."
        >
          <div className="settings-crud-list research-crud-list">
            {sources.map((source) => (
              <div className="settings-crud-row research-crud-row" key={source.id}>
                <span className="source-logo">{source.name.slice(0, 1).toUpperCase() || '?'}</span>
                <div className="settings-crud-fields research-source-fields">
                  <input
                    aria-label={`Name for ${source.id}`}
                    value={source.name}
                    maxLength={120}
                    onChange={(event) => updateSource(source.id, { name: event.target.value })}
                  />
                  <input
                    type="url"
                    aria-label={`Feed URL for ${source.name}`}
                    value={source.url}
                    onChange={(event) => updateSource(source.id, { url: event.target.value })}
                  />
                  <input
                    aria-label={`Category for ${source.name}`}
                    value={source.category}
                    maxLength={100}
                    onChange={(event) => updateSource(source.id, { category: event.target.value })}
                  />
                </div>
                <label className="crud-checkbox">
                  <input
                    type="checkbox"
                    checked={source.primary}
                    onChange={(event) => updateSource(source.id, { primary: event.target.checked })}
                  />
                  <span>Primary</span>
                </label>
                <button
                  type="button"
                  className={`crud-toggle ${source.enabled ? 'active' : ''}`}
                  aria-label={`${source.enabled ? 'Disable' : 'Enable'} ${source.name}`}
                  aria-pressed={source.enabled}
                  onClick={() => updateSource(source.id, { enabled: !source.enabled })}
                >
                  <span className="switch">
                    <i />
                  </span>
                </button>
                <button
                  type="button"
                  className="crud-remove"
                  aria-label={`Remove ${source.name}`}
                  onClick={() =>
                    setSources((current) => current.filter((item) => item.id !== source.id))
                  }
                >
                  Remove
                </button>
              </div>
            ))}
            <div className="settings-add-row research-add-row">
              <span className="settings-add-title">
                <Icon name="plus" /> Add a research source
              </span>
              <input
                value={newSource.name}
                maxLength={120}
                placeholder="Source name"
                aria-label="New research source name"
                onChange={(event) =>
                  setNewSource((current) => ({ ...current, name: event.target.value }))
                }
              />
              <input
                type="url"
                value={newSource.url}
                placeholder="https://example.com/feed.xml"
                aria-label="New research source URL"
                onChange={(event) =>
                  setNewSource((current) => ({ ...current, url: event.target.value }))
                }
              />
              <input
                value={newSource.category}
                maxLength={100}
                placeholder="Category"
                aria-label="New research source category"
                onChange={(event) =>
                  setNewSource((current) => ({ ...current, category: event.target.value }))
                }
              />
              <label className="crud-checkbox">
                <input
                  type="checkbox"
                  checked={newSource.primary}
                  onChange={(event) =>
                    setNewSource((current) => ({ ...current, primary: event.target.checked }))
                  }
                />
                <span>Primary</span>
              </label>
              <button
                type="button"
                className="primary"
                disabled={
                  newSource.name.trim().length < 2 ||
                  !newSource.url.trim() ||
                  newSource.category.trim().length < 2
                }
                onClick={addSource}
              >
                <Icon name="plus" /> Add source
              </button>
            </div>
          </div>
          <CardFooter
            note={`${sources.filter((source) => source.enabled).length} active · ${sources.length} configured`}
            state={saveStates.research_sources}
            dirty={dirtyBySection.research}
            onReset={() => setSources(baselineSources)}
            onSave={() => void save('research_sources', sources)}
          />
        </SettingsCard>

        <SettingsCard
          id="publishing"
          icon="calendar"
          eyebrow="Planning defaults"
          title="Publishing preferences"
          description="Choose the days and working rhythm used when preparing the hand-off to Postiz."
        >
          <div className="preference-grid">
            <div className="preference-block">
              <span className="input-label">Working timezone</span>
              <div className="timezone-choice">
                <Icon name="globe" />
                <span>
                  <b>Asia / Dubai</b>
                  <small>UTC +04:00</small>
                </span>
                <span className="recommended-badge">Local</span>
              </div>
            </div>
            <div className="preference-block">
              <span className="input-label">Publishing rhythm</span>
              <div className="segmented-control" role="group" aria-label="Publishing rhythm">
                {(['STEADY', 'FOCUSED', 'FLEXIBLE'] as const).map((rhythm) => (
                  <button
                    type="button"
                    key={rhythm}
                    className={publishing.rhythm === rhythm ? 'selected' : ''}
                    onClick={() => setPublishing((current) => ({ ...current, rhythm }))}
                  >
                    {humanize(rhythm.toLowerCase())}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="preference-block days-block">
            <span className="input-label">Active days</span>
            <div className="day-selector">
              {weekdays.map((day) => {
                const selected = publishing.days.includes(day.id);
                return (
                  <button
                    type="button"
                    aria-pressed={selected}
                    className={selected ? 'selected' : ''}
                    key={day.id}
                    onClick={() =>
                      setPublishing((current) => ({
                        ...current,
                        days: selected
                          ? current.days.filter((item) => item !== day.id)
                          : [...current.days, day.id],
                      }))
                    }
                  >
                    {day.short}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="toggle-row">
            <span>
              <b>Pause on public holidays</b>
              <small>Keep planned content in review until the next active day.</small>
            </span>
            <input
              type="checkbox"
              checked={publishing.pauseOnHolidays}
              onChange={(event) =>
                setPublishing((current) => ({ ...current, pauseOnHolidays: event.target.checked }))
              }
            />
            <span className="switch" aria-hidden="true">
              <i />
            </span>
          </label>
          <CardFooter
            note="Postiz remains the publishing calendar and delivery system."
            state={saveStates.publishing_preferences}
            dirty={dirtyBySection.publishing}
            onReset={() => setPublishing(baselinePublishing)}
            disabled={publishing.days.length === 0}
            onSave={() => void save('publishing_preferences', publishing)}
          />
        </SettingsCard>

        <CodexSettings mutate={mutate} />
      </div>
    </section>
  );
}

function CodexSettings({
  mutate,
}: {
  mutate: (path: string, init?: RequestInit) => Promise<unknown>;
}) {
  const [status, setStatus] = useState<JsonRecord | null>(null);
  const [logs, setLogs] = useState<JsonRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loginError, setLoginError] = useState('');

  const refresh = async () => {
    try {
      const [nextStatus, nextLogs] = await Promise.all([
        mutate('/api/codex/status'),
        mutate('/api/codex/logs?limit=20'),
      ]);
      if (isRecord(nextStatus)) setStatus(nextStatus);
      if (isRecord(nextLogs) && Array.isArray(nextLogs.items)) {
        setLogs(nextLogs.items.filter(isRecord));
      }
      setLoginError('');
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Codex status unavailable');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => void refresh(), 2_000);
    return () => window.clearInterval(interval);
  }, [mutate]);

  const login = async () => {
    setLoginError('');
    try {
      await mutate('/api/codex/login', { method: 'POST' });
      await refresh();
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Could not start Codex login');
    }
  };

  const loginState = isRecord(status?.login) ? status.login : {};
  const loggedIn = status?.loggedIn === true;
  const loginRunning = loginState.running === true;
  const loginOutput = String(loginState.output ?? '');

  return (
    <SettingsCard
      id="codex"
      icon="pulse"
      eyebrow="AI runtime"
      title="Codex CLI"
      description="Use the ChatGPT-authenticated Codex CLI for generation, review, and analysis."
    >
      <div className="codex-status-row">
        <div className="codex-status-copy">
          <span className={`codex-dot ${loggedIn ? 'online' : 'offline'}`} />
          <div>
            <b>{loading ? 'Checking…' : loggedIn ? 'Logged in' : 'Not logged in'}</b>
            <small>
              {loggedIn
                ? `ChatGPT authentication · checked ${formatDateTime(status?.checkedAt)}`
                : 'Device authentication is required before workflows can run.'}
            </small>
          </div>
        </div>
        {!loggedIn && (
          <button
            className="primary codex-login-button"
            type="button"
            disabled={loginRunning}
            onClick={() => void login()}
          >
            <Icon name="globe" /> {loginRunning ? 'Waiting for browser…' : 'Log in with browser'}
          </button>
        )}
      </div>
      {!loggedIn && (loginRunning || loginOutput) && (
        <div className="codex-login-output" role="status" aria-live="polite">
          <span className="input-label">Browser sign-in instructions</span>
          <pre>{loginOutput || 'Starting Codex device login…'}</pre>
        </div>
      )}
      {loginError && <div className="codex-error">{loginError}</div>}
      <div className="codex-log-header">
        <div>
          <span className="eyebrow">Recent run logs</span>
          <small>{logs.length} loaded · refreshes every 2 seconds · newest first</small>
        </div>
        <div className="codex-log-actions">
          <button
            className="codex-refresh-button"
            type="button"
            aria-label="Refresh Codex status and logs"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              void refresh();
            }}
          >
            <Icon name="refresh" /> {loading ? 'Checking…' : 'Refresh'}
          </button>
          <StatusBadge value={loginRunning ? 'RUNNING' : loggedIn ? 'READY' : 'OFFLINE'} />
        </div>
      </div>
      {logs.length === 0 ? (
        <p className="codex-empty-logs">No Codex run logs have been recorded yet.</p>
      ) : (
        <div className="codex-log-list" role="log" aria-live="polite">
          {logs.map((log, index) => (
            <details className="codex-log-entry" open={index === 0} key={String(log.path)}>
              <summary>
                <span>{String(log.path ?? 'Codex log')}</span>
                <small>{formatDateTime(log.modifiedAt)}</small>
              </summary>
              <pre>{String(log.content ?? '')}</pre>
            </details>
          ))}
        </div>
      )}
    </SettingsCard>
  );
}

type SaveState = 'saving' | 'saved' | 'error';
type IconName =
  | 'sliders'
  | 'shield'
  | 'spark'
  | 'grid'
  | 'radar'
  | 'calendar'
  | 'check'
  | 'brain'
  | 'people'
  | 'book'
  | 'building'
  | 'chip'
  | 'question'
  | 'community'
  | 'camera'
  | 'globe'
  | 'inbox'
  | 'flag'
  | 'chart'
  | 'pulse'
  | 'key'
  | 'refresh'
  | 'send'
  | 'alert'
  | 'plus'
  | 'search';
type ThresholdKey = 'trend' | 'clip' | 'humanVoice' | 'originality' | 'editorial';
type QualityThresholds = Record<ThresholdKey, number>;
type ContentPillarDefinition = {
  id: string;
  label: string;
  description: string;
  enabled: boolean;
};
type ResearchSource = {
  id: string;
  name: string;
  url: string;
  category: string;
  primary: boolean;
  enabled: boolean;
};
type PublishingPreferences = {
  timezone: string;
  rhythm: 'STEADY' | 'FOCUSED' | 'FLEXIBLE';
  days: string[];
  pauseOnHolidays: boolean;
};

const settingsSections: Array<{ id: string; label: string; icon: IconName }> = [
  { id: 'workflow', label: 'Workflow', icon: 'shield' },
  { id: 'quality', label: 'Quality gates', icon: 'spark' },
  { id: 'pillars', label: 'Content pillars', icon: 'grid' },
  { id: 'research', label: 'Research', icon: 'radar' },
  { id: 'publishing', label: 'Publishing', icon: 'calendar' },
  { id: 'codex', label: 'Codex runtime', icon: 'pulse' },
];

const insightTypes: { id: string; label: string; help: string; icon: IconName }[] = [
  { id: 'TOPIC', label: 'Topic', help: 'Pillars and subjects audiences value', icon: 'brain' },
  {
    id: 'FORMAT',
    label: 'Format',
    help: 'Text, image, carousel, and video patterns',
    icon: 'grid',
  },
  {
    id: 'PLATFORM',
    label: 'Platform',
    help: 'Channel-specific performance differences',
    icon: 'globe',
  },
  {
    id: 'TIMING',
    label: 'Timing',
    help: 'Publishing hours that change outcomes',
    icon: 'calendar',
  },
  { id: 'HOOK', label: 'Hook', help: 'Opening styles that earn attention', icon: 'spark' },
  { id: 'CAMPAIGN', label: 'Campaign', help: 'Campaign-level lift and lessons', icon: 'flag' },
];

const defaultThresholds: QualityThresholds = {
  trend: 65,
  clip: 75,
  humanVoice: 85,
  originality: 75,
  editorial: 85,
};
const qualityFields: { key: ThresholdKey; label: string; help: string; min: number }[] = [
  {
    key: 'humanVoice',
    label: 'Human voice',
    help: 'Feels naturally written and distinctly 1122',
    min: 85,
  },
  {
    key: 'originality',
    label: 'Originality',
    help: 'Adds a fresh angle instead of repeating recent work',
    min: 75,
  },
  {
    key: 'editorial',
    label: 'Editorial quality',
    help: 'Clear, useful, and ready for a final review',
    min: 85,
  },
  {
    key: 'trend',
    label: 'Trend relevance',
    help: 'Strong enough to deserve 1122’s attention',
    min: 0,
  },
  {
    key: 'clip',
    label: 'Clip potential',
    help: 'A source moment worth turning into short-form content',
    min: 0,
  },
];
const defaultPillars: Array<ContentPillarDefinition & { icon: IconName }> = [
  {
    id: 'AI_EDUCATION',
    label: 'AI education',
    description: 'Practical understanding',
    icon: 'brain',
    enabled: true,
  },
  {
    id: 'BUILDERS',
    label: 'Builders',
    description: 'People making things',
    icon: 'people',
    enabled: true,
  },
  {
    id: 'LEARNING',
    label: 'Learning',
    description: 'Ideas worth practicing',
    icon: 'book',
    enabled: true,
  },
  {
    id: '1122',
    label: 'Inside 1122',
    description: 'Programs and perspective',
    icon: 'building',
    enabled: true,
  },
  {
    id: 'TECHNOLOGY',
    label: 'Technology',
    description: 'Tools and shifts',
    icon: 'chip',
    enabled: true,
  },
  {
    id: 'QUESTIONS',
    label: 'Big questions',
    description: 'Prompts for reflection',
    icon: 'question',
    enabled: true,
  },
  {
    id: 'COMMUNITY',
    label: 'Community',
    description: 'Members and moments',
    icon: 'community',
    enabled: true,
  },
  {
    id: 'BEHIND_THE_SCENES',
    label: 'Behind the scenes',
    description: 'How the work happens',
    icon: 'camera',
    enabled: true,
  },
];
const defaultResearchSources: ResearchSource[] = [
  {
    id: 'openai-news',
    name: 'OpenAI News',
    url: 'https://openai.com/news/rss.xml',
    category: 'AI_EDUCATION_AND_BUILDERS',
    primary: true,
    enabled: true,
  },
  {
    id: 'google-deepmind',
    name: 'Google DeepMind',
    url: 'https://deepmind.google/blog/rss.xml',
    category: 'AI_TECHNOLOGY',
    primary: true,
    enabled: true,
  },
  {
    id: 'mit-ai-news',
    name: 'MIT AI News',
    url: 'https://news.mit.edu/rss/topic/artificial-intelligence2',
    category: 'AI_EDUCATION_AND_RESEARCH',
    primary: true,
    enabled: true,
  },
  {
    id: 'arxiv-ai',
    name: 'arXiv AI',
    url: 'https://rss.arxiv.org/rss/cs.AI',
    category: 'AI_RESEARCH',
    primary: true,
    enabled: true,
  },
];
const weekdays = [
  { id: 'MONDAY', short: 'Mon' },
  { id: 'TUESDAY', short: 'Tue' },
  { id: 'WEDNESDAY', short: 'Wed' },
  { id: 'THURSDAY', short: 'Thu' },
  { id: 'FRIDAY', short: 'Fri' },
  { id: 'SATURDAY', short: 'Sat' },
  { id: 'SUNDAY', short: 'Sun' },
];
const defaultPublishing: PublishingPreferences = {
  timezone: 'Asia/Dubai',
  rhythm: 'STEADY',
  days: weekdays.slice(0, 5).map((day) => day.id),
  pauseOnHolidays: true,
};

function normalizedDailyTarget(value: unknown): number {
  const target = Number(value);
  return Number.isFinite(target) ? Math.min(8, Math.max(1, target)) : 3;
}

function sameSetting(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function normalizeThresholds(value: unknown): QualityThresholds {
  const input = isRecord(value) ? value : {};
  return Object.fromEntries(
    qualityFields.map((field) => {
      const number = Number(input[field.key] ?? defaultThresholds[field.key]);
      return [
        field.key,
        Math.min(
          100,
          Math.max(field.min, Number.isFinite(number) ? number : defaultThresholds[field.key]),
        ),
      ];
    }),
  ) as QualityThresholds;
}

function normalizePillars(value: unknown): ContentPillarDefinition[] {
  if (!Array.isArray(value)) {
    return defaultPillars.map((pillar) => ({
      id: pillar.id,
      label: pillar.label,
      description: pillar.description,
      enabled: pillar.enabled,
    }));
  }
  return value.flatMap((item): ContentPillarDefinition[] => {
    if (typeof item === 'string') {
      const id = item === 'ONE_ONE_TWO_TWO' ? '1122' : item;
      const known = defaultPillars.find((pillar) => pillar.id === id);
      return [
        known
          ? { id: known.id, label: known.label, description: known.description, enabled: true }
          : { id, label: humanize(id), description: '', enabled: true },
      ];
    }
    if (!isRecord(item) || typeof item.id !== 'string' || typeof item.label !== 'string') return [];
    return [
      {
        id: item.id === 'ONE_ONE_TWO_TWO' ? '1122' : item.id,
        label: item.label,
        description: typeof item.description === 'string' ? item.description : '',
        enabled: item.enabled !== false,
      },
    ];
  });
}

function normalizeSources(value: unknown): ResearchSource[] {
  if (!Array.isArray(value)) return defaultResearchSources;
  return value.flatMap((source, index): ResearchSource[] => {
    if (
      !isRecord(source) ||
      typeof source.name !== 'string' ||
      typeof source.url !== 'string' ||
      typeof source.category !== 'string' ||
      typeof source.primary !== 'boolean'
    )
      return [];
    return [
      {
        id:
          typeof source.id === 'string'
            ? source.id
            : `source-${index + 1}-${settingIdentifier(source.name, 'FEED').toLowerCase()}`,
        name: source.name,
        url: source.url,
        category: source.category,
        primary: source.primary,
        enabled: source.enabled !== false,
      },
    ];
  });
}

function settingIdentifier(value: string, fallback: string): string {
  const normalized = value
    .normalize('NFKC')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/gu, '_')
    .replace(/^_+|_+$/gu, '')
    .slice(0, 50);
  return /^[A-Z]/u.test(normalized) ? normalized : `${fallback}_${normalized || 'NEW'}`;
}

function normalizePublishing(value: unknown): PublishingPreferences {
  if (!isRecord(value)) return defaultPublishing;
  const validDays = new Set(weekdays.map((day) => day.id));
  const days = Array.isArray(value.days)
    ? value.days.filter((day): day is string => typeof day === 'string' && validDays.has(day))
    : defaultPublishing.days;
  const rhythm = ['STEADY', 'FOCUSED', 'FLEXIBLE'].includes(String(value.rhythm))
    ? (value.rhythm as PublishingPreferences['rhythm'])
    : defaultPublishing.rhythm;
  return {
    timezone: 'Asia/Dubai',
    rhythm,
    days,
    pauseOnHolidays: typeof value.pauseOnHolidays === 'boolean' ? value.pauseOnHolidays : true,
  };
}

function SettingsCard({
  id,
  icon,
  eyebrow,
  title,
  description,
  children,
}: {
  id: string;
  icon: IconName;
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <article className="settings-card" id={id}>
      <header className="settings-card-header">
        <span className="settings-icon" aria-hidden="true">
          <Icon name={icon} />
        </span>
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
      </header>
      <div className="settings-card-body">{children}</div>
    </article>
  );
}

function CardFooter({
  note,
  state,
  dirty,
  onSave,
  onReset,
  disabled = false,
}: {
  note: string;
  state?: SaveState;
  dirty: boolean;
  onSave: () => void;
  onReset: () => void;
  disabled?: boolean;
}) {
  const visibleState = dirty && state === 'saved' ? undefined : state;
  const label =
    visibleState === 'saving'
      ? 'Saving…'
      : visibleState === 'saved'
        ? 'Saved'
        : visibleState === 'error'
          ? 'Try again'
          : dirty
            ? 'Save changes'
            : 'Up to date';
  const statusLabel =
    visibleState === 'error'
      ? 'Could not save'
      : visibleState === 'saved'
        ? 'Changes saved'
        : dirty
          ? 'Unsaved changes'
          : 'No pending changes';
  return (
    <footer className={`settings-card-footer ${dirty ? 'has-changes' : ''}`}>
      <span className={visibleState === 'error' ? 'save-error' : ''} aria-live="polite">
        {visibleState === 'saved' && <Icon name="check" />}
        <span>
          <b>{statusLabel}</b>
          <small>
            {visibleState === 'error' ? 'Check your connection, then try again.' : note}
          </small>
        </span>
      </span>
      <div className="settings-footer-actions">
        {dirty && visibleState !== 'saving' && (
          <button className="discard-button" type="button" onClick={onReset}>
            Discard
          </button>
        )}
        <button
          className={`primary save-button ${visibleState === 'saved' ? 'saved' : ''}`}
          type="button"
          disabled={disabled || !dirty || visibleState === 'saving'}
          onClick={onSave}
        >
          {visibleState === 'saved' && <Icon name="check" />}
          {label}
        </button>
      </div>
    </footer>
  );
}

function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, ReactNode> = {
    sliders: (
      <>
        <path d="M4 6h10M18 6h2M14 4v4M4 12h3M11 12h9M7 10v4M4 18h9M17 18h3M13 16v4" />
      </>
    ),
    shield: (
      <path d="M12 3 4.5 6v5.3c0 4.6 3.1 7.9 7.5 9.7 4.4-1.8 7.5-5.1 7.5-9.7V6L12 3Zm-3 9 2 2 4-4" />
    ),
    spark: (
      <>
        <path d="m12 3 1.4 4.1L17.5 8.5l-4.1 1.4L12 14l-1.4-4.1-4.1-1.4 4.1-1.4L12 3Z" />
        <path d="m18 14 .8 2.2L21 17l-2.2.8L18 20l-.8-2.2L15 17l2.2-.8L18 14Z" />
      </>
    ),
    grid: (
      <>
        <rect x="4" y="4" width="6" height="6" rx="1" />
        <rect x="14" y="4" width="6" height="6" rx="1" />
        <rect x="4" y="14" width="6" height="6" rx="1" />
        <rect x="14" y="14" width="6" height="6" rx="1" />
      </>
    ),
    radar: (
      <>
        <circle cx="12" cy="12" r="8" />
        <circle cx="12" cy="12" r="3" />
        <path d="M12 12 18 6M12 2v2M22 12h-2M12 22v-2M2 12h2" />
      </>
    ),
    calendar: (
      <>
        <rect x="3.5" y="5" width="17" height="16" rx="2" />
        <path d="M8 3v4M16 3v4M3.5 10h17M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    brain: (
      <>
        <path d="M9.5 4.5A3 3 0 0 0 5 7a3 3 0 0 0 0 5 3.2 3.2 0 0 0 4.5 4.5V4.5ZM14.5 4.5A3 3 0 0 1 19 7a3 3 0 0 1 0 5 3.2 3.2 0 0 1-4.5 4.5V4.5Z" />
        <path d="M7 9h2.5M17 9h-2.5M7 14h2.5M17 14h-2.5" />
      </>
    ),
    people: (
      <>
        <circle cx="9" cy="8" r="3" />
        <circle cx="17" cy="9" r="2" />
        <path d="M3.5 20v-2.5A4.5 4.5 0 0 1 8 13h2a4.5 4.5 0 0 1 4.5 4.5V20M14.5 14.5a4 4 0 0 1 6 3.5v2" />
      </>
    ),
    book: (
      <>
        <path d="M4 5.5A3.5 3.5 0 0 1 7.5 2H11v17H7.5A3.5 3.5 0 0 0 4 22V5.5ZM20 5.5A3.5 3.5 0 0 0 16.5 2H13v17h3.5A3.5 3.5 0 0 1 20 22V5.5Z" />
      </>
    ),
    building: (
      <>
        <path d="M4 21h16M6 21V7l6-4 6 4v14M9 10h2M13 10h2M9 14h2M13 14h2M10 21v-3h4v3" />
      </>
    ),
    chip: (
      <>
        <rect x="7" y="7" width="10" height="10" rx="2" />
        <path d="M9 1v3M15 1v3M9 20v3M15 20v3M1 9h3M1 15h3M20 9h3M20 15h3M10 10h4v4h-4z" />
      </>
    ),
    question: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M9.6 9a2.5 2.5 0 1 1 3.2 2.4c-.8.3-.8 1.1-.8 1.6M12 17h.01" />
      </>
    ),
    community: (
      <>
        <path d="M4 19v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2" />
        <circle cx="12" cy="7" r="4" />
      </>
    ),
    camera: (
      <>
        <path d="M4 7h3l1.5-2h7L17 7h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z" />
        <circle cx="12" cy="13" r="4" />
      </>
    ),
    globe: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.2 2.5 3.2 5.5 3.2 9S14.2 18.5 12 21c-2.2-2.5-3.2-5.5-3.2-9S9.8 5.5 12 3Z" />
      </>
    ),
    inbox: (
      <>
        <path d="M4 4h16v15H4zM4 14h4l2 3h4l2-3h4" />
      </>
    ),
    flag: (
      <>
        <path d="M5 21V4M5 5h11l-1.5 4L16 13H5" />
      </>
    ),
    chart: (
      <>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </>
    ),
    pulse: (
      <>
        <path d="M3 12h4l2-6 4 12 2-6h6" />
      </>
    ),
    key: (
      <>
        <circle cx="8" cy="15" r="4" />
        <path d="m11 12 8-8M15 8l2 2M17 6l2 2" />
      </>
    ),
    refresh: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M6.1 8a7 7 0 0 1 11.7-1L20 12M4 12l2.2 5a7 7 0 0 0 11.7-1" />
      </>
    ),
    send: (
      <>
        <path d="m3 11 18-8-8 18-2-8-8-2Z" />
        <path d="m11 13 5-5" />
      </>
    ),
    alert: (
      <>
        <path d="M12 3 2.5 20h19L12 3Z" />
        <path d="M12 9v4M12 17h.01" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
  };
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function VideoLibrary({
  data,
  mutate,
  reload,
}: {
  data: unknown;
  mutate: (path: string, init?: RequestInit) => Promise<unknown>;
  reload: () => Promise<void>;
}) {
  const items = Array.isArray(data) ? (data as JsonRecord[]) : [];
  const action = async (id: string, name: string) => {
    await mutate(`/api/videos/${id}/action`, {
      method: 'POST',
      body: JSON.stringify({ action: name }),
    });
    await reload();
  };
  if (items.length === 0)
    return (
      <Empty
        message="No processed videos are available yet. New footage will appear here after analysis."
        icon="camera"
      />
    );
  return (
    <section className="content-grid">
      {items.map((item) => (
        <article className="video-card" key={String(item.id)}>
          <div className="video-preview">
            <Icon name="camera" />
            <span>{formatDuration(Number(item.durationMs ?? 0))}</span>
          </div>
          <div className="card-topline">
            <span className="eyebrow">Source footage</span>
            <StatusBadge value={String(item.status ?? 'ANALYZED')} />
          </div>
          <h2>{String(item.originalFilename ?? 'Untitled video')}</h2>
          <p>{String(item.summary ?? 'Analysis pending')}</p>
          <div className="chip-row">
            <span>{Array.isArray(item.clips) ? item.clips.length : 0} clip candidates</span>
            <span>Verified source</span>
          </div>
          <div className="actions compact">
            {['generate-shorts', 'regenerate-clips', 'archive', 'reject', 'reprocess'].map(
              (name) => (
                <button key={name} onClick={() => void action(String(item.id), name)}>
                  {humanize(name)}
                </button>
              ),
            )}
          </div>
        </article>
      ))}
    </section>
  );
}

function ScoreRow({ item }: { item: JsonRecord }) {
  return (
    <div className="scores">
      {[
        ['Voice', item.humanVoiceScore],
        ['Originality', item.originalityScore],
        ['Brand', item.brandScore],
        ['Facts', item.factConfidence],
        ['Editorial', item.editorialScore],
      ].map(([label, value]) => (
        <span
          className={Number(value ?? 0) >= 85 ? 'pass' : Number(value ?? 0) > 0 ? 'warn' : 'fail'}
          key={String(label)}
        >
          {String(label)} <b>{String(value ?? '—')}</b>
        </span>
      ))}
    </div>
  );
}

function Empty({
  message,
  icon = 'spark',
  action,
}: {
  message: string;
  icon?: IconName;
  action?: string;
}) {
  return (
    <section className="panel empty-state">
      <span className="empty-icon">
        <Icon name={icon} />
      </span>
      <h2>Nothing needs your attention</h2>
      <p>{message}</p>
      {action && <span className="empty-action">{action}</span>}
    </section>
  );
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function StatusBadge({ value }: { value: string }) {
  const normalized = value.toLowerCase();
  const tone = ['active', 'ready', 'verified', 'completed', 'published', 'used'].includes(
    normalized,
  )
    ? 'positive'
    : ['failed', 'rejected', 'blocked', 'offline'].includes(normalized)
      ? 'negative'
      : ['paused', 'pending', 'discovered', 'draft', 'new'].includes(normalized)
        ? 'neutral'
        : 'info';
  return (
    <span className={`status-badge ${tone}`}>
      <i />
      {humanize(normalized)}
    </span>
  );
}

function ScoreBar({ label, value }: { label: string; value: number }) {
  const score = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
  return (
    <div className="score-bar">
      <span>
        <small>{label}</small>
        <b>{score}</b>
      </span>
      <i>
        <span style={{ width: `${score}%` }} />
      </i>
    </div>
  );
}

function formatDate(value: unknown): string {
  if (!value) return 'Not scheduled';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' }).format(
    date,
  );
}

function formatDateTime(value: unknown): string {
  if (!value) return '—';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat('en', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function durationBetween(start: unknown, end: unknown): string {
  if (!start || !end) return 'Running';
  const duration = new Date(String(end)).getTime() - new Date(String(start)).getTime();
  if (!Number.isFinite(duration) || duration < 0) return '—';
  if (duration < 1000) return `${duration} ms`;
  if (duration < 60_000) return `${Math.round(duration / 1000)} sec`;
  return `${Math.round(duration / 60_000)} min`;
}

function formatDuration(milliseconds: number): string {
  const seconds = Math.max(0, Math.round(milliseconds / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** index;
  return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
}

function shortReference(value: unknown): string {
  if (!value) return 'No output reference';
  const text = String(value).replace(/[-_]/gu, ' ');
  return text.length > 44 ? `${text.slice(0, 44)}…` : text;
}

function agentRunIcon(type: string): IconName {
  if (type.includes('VIDEO')) return 'camera';
  if (type.includes('RESEARCH') || type.includes('TREND')) return 'radar';
  if (type.includes('CONTENT')) return 'brain';
  if (type.includes('PUBLISH') || type.includes('POSTIZ')) return 'send';
  return 'pulse';
}

function humanize(value: string): string {
  return value
    .replace(/[_-]+/gu, ' ')
    .replace(/([A-Z])/gu, ' $1')
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/^./u, (character) => character.toUpperCase());
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
