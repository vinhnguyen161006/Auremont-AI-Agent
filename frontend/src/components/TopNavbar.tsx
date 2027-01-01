import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../hooks/useAuth";
import {
  AuremontLogoIcon,
  ChevronRightIcon,
  LogOutIcon,
  MenuIcon,
  MoonIcon,
  SunIcon,
  XIcon,
} from "./Icons";
import { Sidebar } from "./Sidebar";
import { CATEGORIES, zoneLinks, type NavZone } from "./navigation";

const CHAT_LINKS: NavZone[] = [
  { label: "Chat với Auremont AI", to: "/chat", children: [] },
  { label: "Chat với chuyên viên tư vấn", to: "/chat/tu-van", children: [] },
];

const MENUS = [
  ...CATEGORIES.map((category) => ({
    key: category.slug,
    label: category.name,
    to: `/inventory/${category.slug}`,
    links: zoneLinks(category),
  })),
  { key: "chat", label: "Chat", to: "/chat", links: CHAT_LINKS },
];

const navClass = ({ isActive }: { isActive: boolean }) => `navlist-link${isActive ? " navlist-link--active" : ""}`;

/** Picks the navigation for the current role: a workspace sidebar for staff, a top bar for the public. */
export function TopNavbar() {
  const { role } = useAuth();
  return role === "admin" || role === "sale" ? <Sidebar /> : <PublicNavbar />;
}

function PublicNavbar() {
  const { theme, toggleTheme } = useTheme();
  const { isAuthenticated, username, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const homeHref = isAuthenticated ? "/home" : "/";

  useEffect(() => {
    setOpenMenu(null);
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!openMenu && !drawerOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpenMenu(null);
      setDrawerOpen(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [openMenu, drawerOpen]);

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  // The cursor stays over the menu after an in-app navigation, so a click closes it explicitly.
  const closeAfterClick = (event: React.MouseEvent<HTMLElement>) => {
    setOpenMenu(null);
    event.currentTarget.blur();
  };

  const linkClass = ({ isActive }: { isActive: boolean }) => `topnav-link${isActive ? " topnav-link--active" : ""}`;

  return (
    <header className="topnav">
      <div className="topnav-inner">
        <Link to={homeHref} className="brand">
          <AuremontLogoIcon size={28} />
          <span>Auremont</span>
        </Link>

        <nav className="topnav-links" aria-label="Điều hướng chính">
          <NavLink to={homeHref} end className={linkClass}>Trang chủ</NavLink>
          {MENUS.map((menu) => (
            <div
              key={menu.key}
              className="topnav-item"
              onMouseEnter={() => setOpenMenu(menu.key)}
              onMouseLeave={() => setOpenMenu(null)}
              onFocus={() => setOpenMenu(menu.key)}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setOpenMenu(null);
              }}
            >
              <NavLink to={menu.to} className={linkClass} onClick={closeAfterClick} aria-expanded={openMenu === menu.key}>
                {menu.label}
                <ChevronRightIcon size={12} className="topnav-caret" />
              </NavLink>
              <div className={`topnav-dropdown${openMenu === menu.key ? " topnav-dropdown--open" : ""}`}>
                {menu.links.map((link) => (
                  <div key={link.to}>
                    <NavLink to={link.to} end className="topnav-dropdown-item" onClick={closeAfterClick}>{link.label}</NavLink>
                    {link.children.length > 0 && (
                      <div className="topnav-dropdown-sub">
                        {link.children.map((child) => (
                          <Link key={child.to} to={child.to} onClick={closeAfterClick}>{child.label}</Link>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
          <NavLink to="/news" className={linkClass}>Tin tức</NavLink>
        </nav>

        <div className="topnav-right">
          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            title={theme === "dark" ? "Giao diện sáng" : "Giao diện tối"}
            aria-label={theme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
          >
            {theme === "dark" ? <SunIcon size={18} /> : <MoonIcon size={18} />}
          </button>
          {isAuthenticated ? (
            <>
              <span className="topnav-user">{username}</span>
              <button type="button" className="icon-btn" onClick={handleLogout} title="Đăng xuất" aria-label="Đăng xuất">
                <LogOutIcon size={17} />
              </button>
            </>
          ) : (
            <Link to="/login" className="btn btn-primary">Đăng nhập</Link>
          )}
          <button
            type="button"
            className="icon-btn topnav-menu-toggle"
            onClick={() => setDrawerOpen(true)}
            aria-label="Mở menu"
            aria-expanded={drawerOpen}
          >
            <MenuIcon size={20} />
          </button>
        </div>
      </div>

      {drawerOpen && <button type="button" className="drawer-scrim" aria-label="Đóng menu" onClick={() => setDrawerOpen(false)} />}
      <aside className={`sidebar sidebar--right${drawerOpen ? " sidebar--open" : ""}`}>
        <div className="sidebar-head">
          <strong>Menu</strong>
          <button type="button" className="icon-btn sidebar-close" onClick={() => setDrawerOpen(false)} aria-label="Đóng menu">
            <XIcon size={18} />
          </button>
        </div>
        <nav className="sidebar-scroll navlist" aria-label="Menu di động">
          <NavLink to={homeHref} end className={navClass}>Trang chủ</NavLink>
          <NavLink to="/news" className={navClass}>Tin tức</NavLink>
          {MENUS.map((menu) => (
            <div key={menu.key}>
              <NavLink to={menu.to} end className={navClass}>{menu.label}</NavLink>
              <div className="navlist-sub">
                {menu.links.map((link) => (
                  <NavLink key={link.to} to={link.to} end className={navClass}>{link.label}</NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
      </aside>
    </header>
  );
}
