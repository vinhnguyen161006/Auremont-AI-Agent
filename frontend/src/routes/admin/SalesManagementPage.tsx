import { useCallback, useEffect, useState } from "react";
import { adminDashboardApi } from "../../api/adminDashboard";
import { PlusIcon, RefreshIcon } from "../../components/Icons";
import { CreateSaleAccountModal } from "../../components/admin/CreateSaleAccountModal";
import { AdminMetricCard } from "../../components/admin/AdminMetricCard";
import { AdminPageHeader } from "../../components/admin/AdminPageHeader";
import type { SalesBoard, SaleStatus } from "../../types/admin";
import { parseServerDate } from "../../utils/datetime";

const PRESENCE_LABEL = { online: "Trực tuyến", offline: "Ngoại tuyến", busy: "Đang bận" } as const;

function displayDate(value: string | null) {
  return value ? parseServerDate(value).toLocaleString("vi-VN") : "Chưa có hoạt động";
}

function displayRate(value: number | null) {
  return value == null ? "Chưa có dữ liệu" : `${value.toLocaleString("vi-VN")}%`;
}

export function SalesManagementPage() {
  const [board, setBoard] = useState<SalesBoard | null>(null);
  const [view, setView] = useState<"table" | "grid">("table");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [assignments, setAssignments] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    try {
      setError(null);
      setBoard(await adminDashboardApi.sales());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được dữ liệu Sale.");
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 10_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const toggleActive = async (saleId: number, isActive: boolean) => {
    setBusyKey(`sale-${saleId}`);
    try {
      await adminDashboardApi.setSaleActive(saleId, !isActive);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không cập nhật được tài khoản Sale.");
    } finally {
      setBusyKey(null);
    }
  };

  const reassign = async (sessionId: number) => {
    const saleId = Number(assignments[sessionId]);
    if (!saleId) return;
    setBusyKey(`session-${sessionId}`);
    try {
      await adminDashboardApi.reassign(sessionId, saleId);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không chuyển được khách hàng.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaleCreated = useCallback((sale: SaleStatus) => {
    setBoard((current) => current ? {
      ...current,
      summary: {
        ...current.summary,
        total_sales: current.summary.total_sales + 1,
        active_accounts: current.summary.active_accounts + (sale.is_active ? 1 : 0),
      },
      sales: [...current.sales, sale].sort((left, right) => left.username.localeCompare(right.username, "vi")),
    } : current);
    setError(null);
    setNotice(`Đã tạo tài khoản Sale "${sale.username}" thành công.`);
    setCreateOpen(false);
    void load();
  }, [load]);

  return (
    <div className="page sales-workspace">
      <AdminPageHeader
        title="Quản lý Sale"
        description="Theo dõi tải xử lý, trạng thái hoạt động và phân phối khách hàng theo thời gian thực."
        actions={
          <>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setNotice(null);
              setCreateOpen(true);
            }}
          >
            <PlusIcon size={15} /> Tạo tài khoản Sale
          </button>
          <div className="segmented" aria-label="Chế độ xem">
            <button type="button" className={view === "table" ? "is-active" : ""} onClick={() => setView("table")}>Bảng</button>
            <button type="button" className={view === "grid" ? "is-active" : ""} onClick={() => setView("grid")}>Thẻ</button>
          </div>
          <button type="button" className="btn btn-outline" onClick={() => void load()}><RefreshIcon size={15} /> Làm mới</button>
          </>
        }
      />

      {error && <div className="alert alert-danger">{error}</div>}
      {notice ? <div className="alert alert-success" role="status">{notice}</div> : null}
      {!board ? <div className="panel-empty">Đang tải bảng điều phối Sale...</div> : (
        <>
          <div className="metrics">
            <AdminMetricCard label="Tài khoản Sale" value={board.summary.total_sales} hint={`${board.summary.active_accounts} đang kích hoạt`} tooltip="Tổng tài khoản Sale hợp lệ trong hệ thống." />
            <AdminMetricCard label="Đang trực tuyến" value={board.summary.online_sales} hint={`Ước tính trong ${board.presence_window_minutes} phút`} tone="success" tooltip="Trạng thái được suy ra từ hoạt động gần nhất." />
            <AdminMetricCard label="Đang bận" value={board.summary.busy_sales} hint={`${board.summary.live_customers} phiên đang hỗ trợ`} tone="warning" tooltip="Sale đang sở hữu ít nhất một phiên hỗ trợ trực tiếp." />
            <AdminMetricCard label="Khách chờ Sale" value={board.summary.waiting_customers} hint="Cần phân công" tone={board.summary.waiting_customers ? "danger" : "default"} tooltip="Các phiên đã yêu cầu con người nhưng chưa có Sale tiếp nhận." />
          </div>

          <section className="business-panel">
            <div className="business-panel-head">
              <div><h2>Trạng thái đội Sale</h2><p>Trực tuyến được ước tính từ hoạt động gần nhất. Đang bận là đang xử lý ít nhất một phiên.</p></div>
              <span className="panel-note">Cập nhật mỗi 10 giây</span>
            </div>

            {board.sales.length === 0 ? <div className="panel-empty">Chưa có tài khoản Sale.</div> : view === "table" ? (
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead><tr><th>Sale</th><th>Trạng thái</th><th>Phiên đang xử lý</th><th>Tương tác 30 ngày</th><th>Tỉ lệ chốt</th><th>Tài khoản</th></tr></thead>
                  <tbody>{board.sales.map((sale) => (
                    <tr key={sale.id}>
                      <td><strong>{sale.username}</strong><small>{sale.email}</small><small>{displayDate(sale.last_activity_at)}</small></td>
                      <td><span className={`presence presence--${sale.presence}`}><i />{PRESENCE_LABEL[sale.presence]}</span></td>
                      <td><strong>{sale.active_chat_sessions}</strong><small>trên {sale.handled_sessions} phiên đã nhận</small></td>
                      <td>{displayRate(sale.interaction_rate)}</td>
                      <td><span className="muted-value">Chưa tích hợp CRM</span></td>
                      <td><button type="button" role="switch" aria-label={`Kích hoạt tài khoản ${sale.username}`} aria-checked={sale.is_active} className={`admin-switch ${sale.is_active ? "is-on" : ""}`} disabled={busyKey === `sale-${sale.id}`} onClick={() => void toggleActive(sale.id, sale.is_active)}><span /></button></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : (
              <div className="sale-card-grid">{board.sales.map((sale) => (
                <article className="sale-card" key={sale.id}>
                  <div className="sale-card-head"><h3>{sale.username}</h3><span className={`presence presence--${sale.presence}`}><i />{PRESENCE_LABEL[sale.presence]}</span></div>
                  <p>{sale.email}</p>
                  <div className="sale-card-stats"><div><strong>{sale.active_chat_sessions}</strong><span>Đang xử lý</span></div><div><strong>{displayRate(sale.interaction_rate)}</strong><span>Tương tác</span></div></div>
                  <div className="sale-card-foot"><small>{displayDate(sale.last_activity_at)}</small><button type="button" role="switch" aria-label={`Kích hoạt tài khoản ${sale.username}`} aria-checked={sale.is_active} className={`admin-switch ${sale.is_active ? "is-on" : ""}`} onClick={() => void toggleActive(sale.id, sale.is_active)}><span /></button></div>
                </article>
              ))}</div>
            )}
          </section>

          <section className="business-panel" id="sessions">
            <div className="business-panel-head"><div><h2>Điều phối khách hàng</h2><p>Giao khách đang chờ hoặc chuyển phiên đang xử lý sang Sale khác.</p></div><span className="badge badge-muted">{board.live_sessions.length} phiên</span></div>
            {board.live_sessions.length === 0 ? <div className="panel-empty">Không có khách chờ hoặc phiên đang hoạt động.</div> : (
              <div className="routing-list">{board.live_sessions.map((session) => (
                <article className="routing-row" key={session.session_id}>
                  <div className="routing-customer"><strong>{session.customer_label}</strong><span>Phiên #{session.session_id}, {session.project_id ?? "chưa chọn dự án"}</span><p>{session.last_message_preview || "Chưa có tin nhắn"}</p></div>
                  <span className={`badge ${session.status === "waiting_sale" ? "badge-warning" : "badge-success"}`}>{session.status === "waiting_sale" ? "Đang chờ" : `Đang cùng ${session.current_sale_name ?? "Sale"}`}</span>
                  <div className="routing-action"><select aria-label={`Sale nhận khách ${session.customer_label}`} value={assignments[session.session_id] ?? ""} onChange={(event) => setAssignments((prev) => ({ ...prev, [session.session_id]: event.target.value }))}><option value="">Chọn Sale nhận khách</option>{board.sales.filter((sale) => sale.is_active).map((sale) => <option key={sale.id} value={sale.id}>{sale.username} ({PRESENCE_LABEL[sale.presence].toLowerCase()})</option>)}</select><button className="btn btn-sm btn-primary" type="button" disabled={!assignments[session.session_id] || busyKey === `session-${session.session_id}`} onClick={() => void reassign(session.session_id)}>Chuyển khách</button></div>
                </article>
              ))}</div>
            )}
          </section>
        </>
      )}
      <CreateSaleAccountModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={handleSaleCreated}
      />
    </div>
  );
}
