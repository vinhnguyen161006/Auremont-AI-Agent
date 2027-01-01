import { useEffect, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { saleLiveApi } from "../api/saleLive";
import { useTheme } from "../context/ThemeContext";
import { useAuth } from "../hooks/useAuth";
import {
  ActivityIcon,
  AlertIcon,
  AuremontLogoIcon,
  BuildingHomeIcon,
  BuildingIcon,
  ChartIcon,
  ChatIcon,
  CheckIcon,
  ClipboardListIcon,
  DocumentIcon,
  GlobeIcon,
  HomeIcon,
  InboxIcon,
  LayersIcon,
  LogOutIcon,
  MenuIcon,
  MoonIcon,
  ScrollTextIcon,
  SunIcon,
  UsersIcon,
  XIcon,
} from "./Icons";
import { CATEGORIES, zoneLinks } from "./navigation";

const LIVE_INBOX_POLL_MS = 10000;

interface NavEntry {
  to: string;
  label: string;
  icon: (props: { size?: number }) => React.ReactElement;
  end?: boolean;
}

interface NavGroup {
  heading?: string;
  entries: NavEntry[];
}

const ADMIN_NAV: NavGroup[] = [
  { entries: [{ to: "/home", label: "Tổng quan", icon: HomeIcon, end: true }] },
  {
    heading: "Kinh doanh",
    entries: [
      { to: "/sales", label: "Quản lý Sale", icon: UsersIcon },
      { to: "/billing-requests", label: "Đăng ký doanh nghiệp", icon: BuildingIcon },
    ],
  },
  {
    heading: "Tri thức",
    entries: [
      { to: "/documents", label: "Kho tài liệu", icon: DocumentIcon },
      { to: "/document-review", label: "Duyệt metadata", icon: CheckIcon },
      { to: "/document-relations", label: "Quan hệ tài liệu", icon: LayersIcon },
      { to: "/conflicts", label: "Cảnh báo mâu thuẫn", icon: AlertIcon },
    ],
  },
  {
    heading: "Chất lượng AI",
    entries: [
      { to: "/observability", label: "Giám sát hệ thống", icon: ActivityIcon },
      { to: "/eval", label: "Chất lượng trả lời", icon: ChartIcon },
    ],
  },
  {
    heading: "Nội dung",
    entries: [
      { to: "/news", label: "Tin tức", icon: GlobeIcon },
      { to: "/news-workspace", label: "Duyệt tin", icon: ScrollTextIcon },
    ],
  },
];

const SALE_NAV: NavGroup[] = [
  {
    entries: [
      { to: "/home", label: "Trang chủ", icon: HomeIcon, end: true },
      { to: "/live-inbox", label: "Khách đang chờ", icon: InboxIcon },
      { to: "/chat", label: "Hỏi Auremont AI", icon: ChatIcon },
    ],
  },
  {
    heading: "Dự án",
    entries: CATEGORIES.map((category, index) => ({
      to: `/inventory/${category.slug}`,
      label: category.name,
      icon: [BuildingIcon, BuildingHomeIcon, LayersIcon][index % 3],
    })),
  },
  {
    heading: "Nội dung",
    entries: [
      { to: "/news", label: "Tin tức", icon: GlobeIcon },
      { to: "/news-workspace", label: "Đăng tin", icon: ClipboardListIcon },
    ],
  },
];

const navClass = ({ isActive }: { isActive: boolean }) => `navlist-link${isActive ? " navlist-link--active" : ""}`;

/** Workspace navigation for Sale and Admin: a fixed column on desktop, a drawer below 1024px. */
export function Sidebar() {
  const { role, username, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const isSale = role === "sale";

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  useEffect(() => {
    if (!isSale) return;
    const poll = () => saleLiveApi.listWaiting().then((rows) => setWaiting(rows.length)).catch(() => {});
    poll();
    const interval = setInterval(poll, LIVE_INBOX_POLL_MS);
    return () => clearInterval(interval);
  }, [isSale]);

  const openCategory = CATEGORIES.find((category) => pathname.startsWith(`/inventory/${category.slug}`));

  return (
    <>
      <div className="sidebar-mobilebar">
        <Link to="/home" className="brand">
          <AuremontLogoIcon size={24} />
          <span>Auremont</span>
        </Link>
        <button type="button" className="icon-btn" onClick={() => setOpen(true)} aria-label="Mở menu" aria-expanded={open}>
          <MenuIcon size={20} />
        </button>
      </div>
      {open && <button type="button" className="drawer-scrim" aria-label="Đóng menu" onClick={() => setOpen(false)} />}

      <aside className={`sidebar${open ? " sidebar--open" : ""}`}>
        <div className="sidebar-head">
          <Link to="/home" className="brand">
            <AuremontLogoIcon size={26} />
            <span>Auremont</span>
          </Link>
          <button type="button" className="icon-btn sidebar-close" onClick={() => setOpen(false)} aria-label="Đóng menu">
            <XIcon size={18} />
          </button>
        </div>

        <nav className="sidebar-scroll" aria-label="Điều hướng chính">
          {(isSale ? SALE_NAV : ADMIN_NAV).map((group) => (
            <div key={group.heading ?? "main"} className="navlist">
              {group.heading && <p className="navlist-heading">{group.heading}</p>}
              {group.entries.map((entry) => (
                <div key={entry.to}>
                  <NavLink to={entry.to} end={entry.end} className={navClass}>
                    <entry.icon size={17} />
                    {entry.label}
                    {entry.to === "/live-inbox" && waiting > 0 && (
                      <span className="navlist-count" aria-label={`${waiting} khách đang chờ`}>{waiting}</span>
                    )}
                  </NavLink>
                  {openCategory && entry.to === `/inventory/${openCategory.slug}` && (
                    <div className="navlist-sub">
                      {zoneLinks(openCategory).map((zone) => (
                        <NavLink key={zone.to} to={zone.to} className={navClass}>{zone.label}</NavLink>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ))}
        </nav>

        <div className="sidebar-foot">
          <div className="sidebar-user">
            <strong>{username ?? "-"}</strong>
            <span>{isSale ? "Nhân viên tư vấn" : "Quản trị viên"}</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            title={theme === "dark" ? "Giao diện sáng" : "Giao diện tối"}
            aria-label={theme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
          >
            {theme === "dark" ? <SunIcon size={17} /> : <MoonIcon size={17} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Đăng xuất"
            aria-label="Đăng xuất"
            onClick={() => {
              logout();
              navigate("/login", { replace: true });
            }}
          >
            <LogOutIcon size={17} />
          </button>
        </div>
      </aside>
    </>
  );
}
