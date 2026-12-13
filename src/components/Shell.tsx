import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useRole } from '../hooks/useRole';
import { useSyncStatus } from '../hooks/useSyncStatus';
import { syncChip, syncMessage } from '../sync/messages';

interface NavItem {
  to: string;
  label: string;
}

function items(role: 'field' | 'manager', compact: boolean): NavItem[] {
  if (compact && role === 'field') return [
    { to: '/map', label: 'Map' },
    { to: '/faults', label: 'Faults' },
    { to: '/production', label: 'Log' },
    { to: '/more', label: 'More' },
  ];
  if (compact) return [
    { to: '/dashboard', label: 'Home' },
    { to: '/map', label: 'Map' },
    { to: '/faults', label: 'Faults' },
    { to: '/more', label: 'More' },
  ];
  const links = [
    { to: '/map', label: 'Map' },
    { to: '/faults', label: 'Faults' },
    { to: '/production', label: 'Production' },
    { to: '/balance', label: 'Water balance' },
    { to: '/permits', label: 'Permits' },
  ];
  if (role === 'manager') {
    return [{ to: '/dashboard', label: 'Dashboard' }, ...links, { to: '/report', label: 'Monthly report' }, { to: '/more', label: 'Data tools' }];
  }
  return [...links, { to: '/more', label: 'Data tools' }];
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

export function Shell() {
  const [role, chooseRole] = useRole();
  const sync = useSyncStatus();
  const navigate = useNavigate();
  const location = useLocation();
  const message = syncMessage(sync.online, sync, sync.mode);
  const isMap = location.pathname === '/map';

  return (
    <div className="app">
      <a className="skip" href="#content">
        Skip to content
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
          <div className="role-switch" role="group" aria-label="Role" data-testid="role-switch">
            <button
              type="button"
              aria-pressed={role === 'field'}
              onClick={() => {
                chooseRole('field');
                navigate('/map');
              }}
            >
              Field
            </button>
            <button
              type="button"
              aria-pressed={role === 'manager'}
              onClick={() => {
                chooseRole('manager');
                navigate('/dashboard');
              }}
            >
              Manager
            </button>
          </div>
          <button type="button" className={sync.online ? 'sync-chip' : 'sync-chip offline'} title={message} onClick={() => navigate('/more')}>
            {syncChip(sync.online, sync, sync.mode)}
          </button>
        </div>
      </header>
      <p className="banner">Sample data for Lodwar — not live TUWASCO records.</p>
      <div className="body">
        <NavList className="sidebar" label="Primary" links={items(role, false)} />
        <main id="content" className={isMap ? 'main main-map' : 'main'}>
          <Outlet />
        </main>
      </div>
      <NavList className="bottom-nav" label="Mobile" links={items(role, true)} />
    </div>
  );
}
