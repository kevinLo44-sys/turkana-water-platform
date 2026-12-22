import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useLocale } from '../i18n/useLocale';
import type { MessageKey } from '../i18n/messages';
import { useRole } from '../hooks/useRole';
import { useSyncStatus } from '../hooks/useSyncStatus';
import { readSupabaseConfig } from '../sync/config';
import { syncChip, syncMessage } from '../sync/messages';

interface NavItem {
  to: string;
  label: string;
}

function items(role: 'field' | 'manager', compact: boolean, t: (key: MessageKey) => string): NavItem[] {
  if (compact && role === 'field') return [
    { to: '/map', label: t('nav.map') },
    { to: '/faults', label: t('nav.faults') },
    { to: '/production', label: t('nav.log') },
    { to: '/more', label: t('nav.more') },
  ];
  if (compact) return [
    { to: '/dashboard', label: t('nav.home') },
    { to: '/map', label: t('nav.map') },
    { to: '/faults', label: t('nav.faults') },
    { to: '/more', label: t('nav.more') },
  ];
  const links = [
    { to: '/map', label: t('nav.map') },
    { to: '/faults', label: t('nav.faults') },
    { to: '/production', label: t('nav.production') },
    { to: '/balance', label: t('nav.balance') },
    { to: '/permits', label: t('nav.permits') },
  ];
  if (role === 'manager') {
    return [{ to: '/dashboard', label: t('nav.dashboard') }, ...links, { to: '/monitoring', label: t('nav.monitoring') }, { to: '/sms', label: t('nav.sms') }, { to: '/payments', label: t('nav.payments') }, { to: '/report', label: t('nav.report') }, { to: '/more', label: t('nav.tools') }];
  }
  return [...links, { to: '/more', label: t('nav.tools') }];
}

function NavList({ links, className, label }: { links: NavItem[]; className: string; label: string }) {
  return (
    <nav className={className} aria-label={label}>
      {links.map((item) => (
        <NavLink key={item.to} to={item.to} end className={({ isActive }) => (isActive ? 'active' : undefined)}>
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}

const CHIP_KEY = {
  Offline: 'sync.offline',
  'On device': 'sync.onDevice',
  Queued: 'sync.queued',
  'Sync failed': 'sync.failed',
  Synced: 'sync.synced',
} as const;

export function Shell() {
  const [role, chooseRole] = useRole();
  const { locale, setLocale, t } = useLocale();
  const sync = useSyncStatus();
  const navigate = useNavigate();
  const location = useLocation();
  const message = syncMessage(sync.online, sync, sync.mode);
  const isMap = location.pathname === '/map';
  const chip = syncChip(sync.online, sync, sync.mode);
  const chipKey = CHIP_KEY[chip as keyof typeof CHIP_KEY];
  const chipLabel = chipKey ? t(chipKey) : chip;

  return (
    <div className="app">
      <a className="skip" href="#content">
        {t('skip')}
      </a>
      <header className="topbar">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 64 64" aria-hidden="true">
            <rect width="64" height="64" rx="14" fill="#f3efe6" />
            <path fill="#0f5c58" d="M32 8c9 11 18 20 18 32a18 18 0 0 1-36 0c0-12 9-21 18-32z" />
          </svg>
          <div>
            <p className="brand-name">Turkana Water</p>
            <p className="brand-sub">TUWASCO pilot · Lodwar</p>
          </div>
        </div>
        <div className="top-actions">
          <div className="role-switch" role="group" aria-label={t('lang.group')} data-testid="locale-switch">
            <button type="button" aria-pressed={locale === 'en'} onClick={() => setLocale('en')}>
              {t('lang.en')}
            </button>
            <button type="button" aria-pressed={locale === 'sw'} onClick={() => setLocale('sw')}>
              {t('lang.sw')}
            </button>
          </div>
          <div className="role-switch" role="group" aria-label={t('role.group')} data-testid="role-switch">
            <button
              type="button"
              aria-pressed={role === 'field'}
              onClick={() => {
                chooseRole('field');
                navigate('/map');
              }}
            >
              {t('role.field')}
            </button>
            <button
              type="button"
              aria-pressed={role === 'manager'}
              onClick={() => {
                chooseRole('manager');
                navigate('/dashboard');
              }}
            >
              {t('role.manager')}
            </button>
          </div>
          <button type="button" className={sync.online ? 'sync-chip' : 'sync-chip offline'} title={message} onClick={() => navigate('/more')}>
            {chipLabel}
          </button>
        </div>
      </header>
      <p className="banner">{t('banner')}</p>
      {readSupabaseConfig() ? <p className="banner banner-server" data-testid="sample-server-banner">{t('banner.server')}</p> : null}
      <div className="body">
        <NavList className="sidebar" label="Primary" links={items(role, false, t)} />
        <main id="content" className={isMap ? 'main main-map' : 'main'}>
          <Outlet />
        </main>
      </div>
      <NavList className="bottom-nav" label="Mobile" links={items(role, true, t)} />
    </div>
  );
}
