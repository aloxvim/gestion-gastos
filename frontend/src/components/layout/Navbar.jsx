import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import {
  Home,
  CreditCard,
  TrendingUp,
  Settings,
  LogOut,
  User,
  Shield,
  Menu,
  X,
  Sparkles,
  CalendarDays,
  BarChart3,
  ChevronDown,
  LineChart as LineChartIcon,
} from 'lucide-react';
import { useState, useEffect, useRef } from 'react';

// Secciones del día a día, siempre visibles en la barra
const MAIN_LINKS = [
  { name: 'Inicio', href: '/dashboard', icon: Home },
  { name: 'Cuentas', href: '/accounts', icon: CreditCard },
  { name: 'Movimientos', href: '/movements', icon: TrendingUp },
];

// Agrupadas en el desplegable "Informes"
const REPORT_LINKS = [
  { name: 'Resumen mensual', href: '/summary', icon: CalendarDays },
  { name: 'Gráficas', href: '/charts', icon: LineChartIcon },
  { name: 'Análisis IA', href: '/analysis', icon: Sparkles },
];

const ROLE_LABELS = {
  propietario: 'Propietario',
  administrador: 'Administrador',
  usuario: 'Usuario',
  solicita: 'Usuario (solicitud de admin pendiente)',
};

const isActivePath = (pathname, href) => pathname === href || pathname.startsWith(`${href}/`);

const linkClass = (active) =>
  `flex items-center gap-2 px-3 py-2 rounded-lg transition-colors ${active
    ? 'bg-primary-50 text-primary-700'
    : 'text-gray-700 hover:bg-gray-100'
  }`;

// Desplegable que se cierra al hacer clic fuera, con Escape o al cambiar de página
const Dropdown = ({ button, children, align = 'left', label }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      {button({ open, toggle: () => setOpen((o) => !o), label })}
      {open && (
        <div
          role="menu"
          aria-label={label}
          className={`absolute ${align === 'right' ? 'right-0' : 'left-0'} mt-2 w-56 bg-surface border border-gray-200 rounded-lg shadow-lg py-1 z-50`}
        >
          {children}
        </div>
      )}
    </div>
  );
};

const MenuItem = ({ to, icon: Icon, children, active, danger, onClick }) => {
  const className = `w-full flex items-center gap-3 px-4 py-2 text-sm text-left transition-colors ${danger
    ? 'text-red-600 hover:bg-red-50'
    : active
      ? 'bg-primary-50 text-primary-700'
      : 'text-gray-700 hover:bg-gray-100'
  }`;

  return to ? (
    <Link to={to} role="menuitem" className={className}>
      <Icon size={18} />
      {children}
    </Link>
  ) : (
    <button type="button" role="menuitem" onClick={onClick} className={className}>
      <Icon size={18} />
      {children}
    </button>
  );
};

const Avatar = ({ user, size = 'w-8 h-8' }) =>
  user?.foto_perfil ? (
    <img src={`/uploads/profiles/${user.foto_perfil}`} alt="" className={`${size} rounded-full object-cover`} />
  ) : (
    <span className={`${size} rounded-full bg-primary-100 flex items-center justify-center`}>
      <User size={16} className="text-primary-600" />
    </span>
  );

export const Navbar = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isAdmin = ['administrador', 'propietario'].includes(user?.rol);
  const reportsActive = REPORT_LINKS.some((item) => isActivePath(pathname, item.href));

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <nav className="bg-surface shadow-sm border-b border-gray-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16 gap-4">
          {/* Logo */}
          <Link to="/dashboard" className="flex items-center gap-2 flex-shrink-0">
            <div className="w-8 h-8 bg-gradient-to-br from-primary-600 to-secondary-600 rounded-lg flex items-center justify-center">
              <span className="text-white font-bold text-lg">G</span>
            </div>
            <span className="font-bold text-xl text-gray-900 hidden lg:block">
              Gestión de Gastos
            </span>
          </Link>

          {/* Navegación de escritorio */}
          <div className="hidden md:flex items-center gap-1">
            {MAIN_LINKS.map((item) => (
              <Link key={item.href} to={item.href} className={linkClass(isActivePath(pathname, item.href))}>
                <item.icon size={20} />
                <span>{item.name}</span>
              </Link>
            ))}

            <Dropdown
              label="Informes"
              button={({ open, toggle }) => (
                <button
                  type="button"
                  onClick={toggle}
                  aria-haspopup="menu"
                  aria-expanded={open}
                  className={linkClass(reportsActive)}
                >
                  <BarChart3 size={20} />
                  <span>Informes</span>
                  <ChevronDown size={16} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
              )}
            >
              {REPORT_LINKS.map((item) => (
                <MenuItem key={item.href} to={item.href} icon={item.icon} active={isActivePath(pathname, item.href)}>
                  {item.name}
                </MenuItem>
              ))}
            </Dropdown>
          </div>

          <div className="flex items-center gap-2">
            {/* Menú de usuario (escritorio) */}
            <div className="hidden md:block">
              <Dropdown
                label="Menú de usuario"
                align="right"
                button={({ open, toggle }) => (
                  <button
                    type="button"
                    onClick={toggle}
                    aria-haspopup="menu"
                    aria-expanded={open}
                    className="flex items-center gap-2 pl-1 pr-2 py-1 rounded-full text-gray-700 hover:bg-gray-100 transition-colors"
                  >
                    <Avatar user={user} />
                    <span className="hidden lg:inline max-w-[10rem] truncate text-sm font-medium">
                      {user?.nombre_usuario}
                    </span>
                    <ChevronDown size={16} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
                  </button>
                )}
              >
                <div className="px-4 py-2 border-b border-gray-200 mb-1">
                  <p className="text-sm font-medium text-gray-900 truncate">{user?.nombre_usuario}</p>
                  <p className="text-xs text-gray-500">{ROLE_LABELS[user?.rol] || user?.rol}</p>
                </div>
                <MenuItem to="/settings" icon={Settings} active={isActivePath(pathname, '/settings')}>
                  Configuración
                </MenuItem>
                {isAdmin && (
                  <MenuItem to="/admin" icon={Shield} active={isActivePath(pathname, '/admin')}>
                    Administración
                  </MenuItem>
                )}
                <div className="border-t border-gray-200 my-1" />
                <MenuItem icon={LogOut} danger onClick={handleLogout}>
                  Cerrar sesión
                </MenuItem>
              </Dropdown>
            </div>

            {/* Botón del menú móvil */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2 rounded-lg text-gray-600 hover:bg-gray-100"
              aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>
        </div>

        {/* Navegación móvil */}
        {mobileMenuOpen && (
          <div className="md:hidden py-4 border-t border-gray-200">
            <div className="flex items-center gap-3 px-4 pb-3 mb-2 border-b border-gray-200">
              <Avatar user={user} size="w-10 h-10" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">{user?.nombre_usuario}</p>
                <p className="text-xs text-gray-500">{ROLE_LABELS[user?.rol] || user?.rol}</p>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              {MAIN_LINKS.map((item) => (
                <Link
                  key={item.href}
                  to={item.href}
                  className={`${linkClass(isActivePath(pathname, item.href))} py-3`}
                >
                  <item.icon size={20} />
                  <span>{item.name}</span>
                </Link>
              ))}

              <p className="px-3 pt-3 pb-1 text-xs font-semibold text-gray-500 uppercase tracking-wider">
                Informes
              </p>
              {REPORT_LINKS.map((item) => (
                <Link
                  key={item.href}
                  to={item.href}
                  className={`${linkClass(isActivePath(pathname, item.href))} py-3`}
                >
                  <item.icon size={20} />
                  <span>{item.name}</span>
                </Link>
              ))}

              <div className="border-t border-gray-200 my-2" />
              <Link to="/settings" className={`${linkClass(isActivePath(pathname, '/settings'))} py-3`}>
                <Settings size={20} />
                <span>Configuración</span>
              </Link>
              {isAdmin && (
                <Link to="/admin" className={`${linkClass(isActivePath(pathname, '/admin'))} py-3`}>
                  <Shield size={20} />
                  <span>Administración</span>
                </Link>
              )}
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 px-3 py-3 rounded-lg text-red-600 hover:bg-red-50 transition-colors"
              >
                <LogOut size={20} />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </nav>
  );
};
