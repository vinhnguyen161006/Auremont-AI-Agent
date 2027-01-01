import { useEffect, useMemo, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import {
  approveNews,
  archiveNews,
  createNewsDraft,
  deleteNewsDraft,
  fetchAdminNews,
  fetchMyNews,
  rejectNews,
  requestNewsChanges,
  submitNewsDraft,
  updateNewsDraft,
  uploadNewsImage,
  type NewsDraftPayload,
  type NewsStatus,
  type NewsTopic,
  type NewsWorkflowArticle,
} from "../api/news";
import {
          PlusIcon,
  RefreshIcon,
  TrashIcon,
  UploadCloudIcon,
  } from "../components/Icons";
import { AdminPageHeader } from "../components/admin/AdminPageHeader";
import { useAuth } from "../hooks/useAuth";

const TOPICS: Array<{ value: NewsTopic; label: string }> = [
  { value: "official_update", label: "Thông tin chính thức" },
  { value: "project_progress", label: "Tiến độ dự án" },
  { value: "infrastructure", label: "Hạ tầng" },
  { value: "market_potential", label: "Tiềm năng phát triển" },
  { value: "promotion", label: "Ưu đãi" },
];

const PROJECTS = ["Vinhomes Ocean Park 1", "Vinhomes Ocean Park 2", "Vinhomes Ocean Park 3"];

const STATUS_META: Record<NewsStatus, { label: string; tone: string }> = {
  draft: { label: "Bản nháp", tone: "muted" },
  pending_review: { label: "Chờ Admin duyệt", tone: "warning" },
  changes_requested: { label: "Cần chỉnh sửa", tone: "warning" },
  rejected: { label: "Đã từ chối", tone: "danger" },
  published: { label: "Đã xuất bản", tone: "success" },
  archived: { label: "Đã lưu trữ", tone: "muted" },
};

const EMPTY_DRAFT: NewsDraftPayload = {
  title: "",
  summary: null,
  content: "",
  image_url: null,
  topic: "official_update",
  project_names: [],
};

function formatDate(value: string | null): string {
  if (!value) return "-";
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function StatusBadge({ status }: { status: NewsStatus }) {
  const meta = STATUS_META[status];
  return <span className={`badge badge-${meta.tone}`}>{meta.label}</span>;
}

function ArticleQueue({
  items,
  selectedId,
  onSelect,
  emptyText,
}: {
  items: NewsWorkflowArticle[];
  selectedId: number | null;
  onSelect: (article: NewsWorkflowArticle) => void;
  emptyText: string;
}) {
  if (!items.length) {
    return (
      <div className="panel-empty">
        {emptyText}
      </div>
    );
  }
  return (
    <div className="news-workflow-queue-list">
      {items.map((article) => (
        <button
          type="button"
          key={article.id}
          className={`news-workflow-queue-item ${selectedId === article.id ? "is-selected" : ""}`}
          onClick={() => onSelect(article)}
        >
          <div>
            <strong>{article.title}</strong>
            <StatusBadge status={article.status} />
          </div>
          <p>{article.summary || "Chưa có mô tả ngắn."}</p>
          <small>Cập nhật {formatDate(article.updatedAt)}</small>
        </button>
      ))}
    </div>
  );
}

function SummaryCards({ items, admin }: { items: NewsWorkflowArticle[]; admin: boolean }) {
  const values = admin
    ? [
        ["Chờ duyệt", items.filter((item) => item.status === "pending_review").length],
        ["Đã xuất bản", items.filter((item) => item.status === "published").length],
        ["Cần chỉnh sửa", items.filter((item) => item.status === "changes_requested").length],
        ["Đã từ chối", items.filter((item) => item.status === "rejected").length],
      ]
    : [
        ["Tổng bài của tôi", items.length],
        ["Bản nháp", items.filter((item) => item.status === "draft").length],
        ["Đang chờ duyệt", items.filter((item) => item.status === "pending_review").length],
        ["Đã xuất bản", items.filter((item) => item.status === "published").length],
      ];
  return (
    <div className="metrics metrics--four">
      {values.map(([label, value]) => (
        <div className="metric" key={String(label)}>
          <span className="metric-label">{label}</span>
          <span className="metric-row">
            <strong className="metric-value">{value}</strong>
          </span>
        </div>
      ))}
    </div>
  );
}

function SaleNewsWorkspace() {
  const [items, setItems] = useState<NewsWorkflowArticle[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [draft, setDraft] = useState<NewsDraftPayload>(EMPTY_DRAFT);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const editable = !selected || ["draft", "changes_requested", "rejected"].includes(selected.status);

  const load = async (keepSelection = true) => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchMyNews();
      setItems(result.items);
      if (keepSelection && selectedId) {
        const fresh = result.items.find((item) => item.id === selectedId);
        if (fresh) selectArticle(fresh);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải danh sách bài viết.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const selectArticle = (article: NewsWorkflowArticle) => {
    setSelectedId(article.id);
    setDraft({
      title: article.title,
      summary: article.summary,
      content: article.content ?? "",
      image_url: article.imageUrl,
      topic: article.topic,
      project_names: article.projectNames,
    });
    setMessage(null);
    setError(null);
  };

  const newDraft = () => {
    setSelectedId(null);
    setDraft(EMPTY_DRAFT);
    setMessage(null);
    setError(null);
  };

  const validate = (): boolean => {
    if (draft.title.trim().length < 5 || draft.content.trim().length < 50) {
      setError("Tiêu đề cần ít nhất 5 ký tự và nội dung cần ít nhất 50 ký tự.");
      return false;
    }
    return true;
  };

  const save = async (): Promise<NewsWorkflowArticle | null> => {
    if (!validate()) return null;
    setSaving(true);
    setError(null);
    try {
      const saved = selectedId
        ? await updateNewsDraft(selectedId, draft)
        : await createNewsDraft(draft);
      setSelectedId(saved.id);
      setMessage("Đã lưu bản nháp.");
      await load(false);
      return saved;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể lưu bài viết.");
      return null;
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    const saved = await save();
    if (!saved) return;
    setSaving(true);
    try {
      await submitNewsDraft(saved.id);
      setMessage("Đã gửi bài cho Admin duyệt.");
      await load(false);
      setSelectedId(saved.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể gửi duyệt.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!selected || !window.confirm("Xóa vĩnh viễn bản nháp này?")) return;
    setSaving(true);
    try {
      await deleteNewsDraft(selected.id);
      newDraft();
      await load(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xóa bài viết.");
    } finally {
      setSaving(false);
    }
  };

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const url = await uploadNewsImage(file);
      setDraft((current) => ({ ...current, image_url: url }));
      setMessage("Đã tải ảnh đại diện lên.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải ảnh.");
    } finally {
      setUploading(false);
      event.target.value = "";
    }
  };

  const toggleProject = (project: string) => {
    setDraft((current) => ({
      ...current,
      project_names: current.project_names.includes(project)
        ? current.project_names.filter((item) => item !== project)
        : [...current.project_names, project],
    }));
  };

  const submitForm = (event: FormEvent) => {
    event.preventDefault();
    void save();
  };

  return (
    <>
      <SummaryCards items={items} admin={false} />
      <div className="news-workflow-grid">
        <aside className="business-panel news-workflow-queue">
          <div className="business-panel-head">
            <h2>Bài viết của tôi</h2>
            <button type="button" className="icon-btn" onClick={() => void load()} aria-label="Làm mới"><RefreshIcon size={16} /></button>
          </div>
          <button type="button" className="btn btn-outline news-new-button" onClick={newDraft}><PlusIcon size={16} /> Tạo bài viết mới</button>
          {loading ? <div className="panel-empty">Đang tải...</div> : (
            <ArticleQueue items={items} selectedId={selectedId} onSelect={selectArticle} emptyText="Bạn chưa tạo bài viết nào." />
          )}
        </aside>

        <form className="business-panel news-editor" onSubmit={submitForm}>
          <div className="business-panel-head">
            <h2>{selected ? "Chỉnh sửa bài viết" : "Bài viết mới"}</h2>
            {selected && <StatusBadge status={selected.status} />}
          </div>
          {selected?.reviewNote && (
            <div className="alert alert-warning"><div><strong>Phản hồi từ Admin</strong><p>{selected.reviewNote}</p></div></div>
          )}
          {error && <div className="alert alert-danger" role="alert">{error}</div>}
          {message && <div className="alert alert-success" role="status">{message}</div>}

          <fieldset className="news-fields" disabled={!editable || saving}>
            <label className="field">Tiêu đề <b>*</b><input value={draft.title} maxLength={500} onChange={(event) => setDraft({ ...draft, title: event.target.value })} placeholder="Tiêu đề rõ ràng, đúng nội dung" /></label>
            <label className="field">Chủ đề<select value={draft.topic} onChange={(event) => setDraft({ ...draft, topic: event.target.value as NewsTopic })}>{TOPICS.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}</select></label>
            <label className="field">Mô tả ngắn<textarea rows={3} maxLength={2000} value={draft.summary ?? ""} onChange={(event) => setDraft({ ...draft, summary: event.target.value || null })} placeholder="Tóm tắt ngắn hiển thị trên thẻ tin" /></label>
            <label className="field">Nội dung bài viết <b>*</b><textarea rows={13} maxLength={50000} value={draft.content} onChange={(event) => setDraft({ ...draft, content: event.target.value })} placeholder="Nhập nội dung chính xác, có thể kiểm chứng..." /><small className="field-hint">{draft.content.length.toLocaleString("vi-VN")} / 50.000 ký tự</small></label>
            <div className="news-project-field"><span>Dự án liên quan</span><div>{PROJECTS.map((project) => <label key={project}><input type="checkbox" checked={draft.project_names.includes(project)} onChange={() => toggleProject(project)} />{project.replace("Vinhomes ", "")}</label>)}</div></div>
            <div className="news-cover-field">
              <label className="field">Ảnh đại diện<input value={draft.image_url ?? ""} onChange={(event) => setDraft({ ...draft, image_url: event.target.value || null })} placeholder="Dán URL ảnh hoặc tải ảnh lên" /></label>
              <label className="btn btn-outline news-upload-button"><UploadCloudIcon size={17} />{uploading ? "Đang tải..." : "Tải ảnh lên"}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(event) => void upload(event)} disabled={uploading} /></label>
            </div>
            {draft.image_url && <img className="news-cover-preview" src={draft.image_url} alt="Xem trước ảnh đại diện" />}
          </fieldset>

          <div className="news-editor-actions">
            {selected && editable && <button type="button" className="btn btn-danger" onClick={() => void remove()} disabled={saving}><TrashIcon size={15} /> Xóa bản nháp</button>}
            <span />
            {editable && <button type="submit" className="btn btn-secondary" disabled={saving}>{saving ? "Đang lưu..." : "Lưu bản nháp"}</button>}
            {editable && <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={saving}>Gửi Admin duyệt</button>}
          </div>
        </form>
      </div>
    </>
  );
}

function AdminNewsWorkspace() {
  const [items, setItems] = useState<NewsWorkflowArticle[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [filter, setFilter] = useState<NewsStatus | "">("pending_review");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const visible = useMemo(() => filter ? items.filter((item) => item.status === filter) : items, [items, filter]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await fetchAdminNews();
      setItems(result.items);
      if (selectedId && !result.items.some((item) => item.id === selectedId)) setSelectedId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải hàng đợi kiểm duyệt.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const runAction = async (action: "approve" | "changes" | "reject" | "archive") => {
    if (!selected) return;
    if ((action === "changes" || action === "reject") && note.trim().length < 3) {
      setError("Hãy nhập lý do ít nhất 3 ký tự để Sale biết cần chỉnh sửa gì.");
      return;
    }
    setActing(true);
    setError(null);
    try {
      if (action === "approve") await approveNews(selected.id, note.trim() || null);
      if (action === "changes") await requestNewsChanges(selected.id, note.trim());
      if (action === "reject") await rejectNews(selected.id, note.trim());
      if (action === "archive") await archiveNews(selected.id, note.trim() || null);
      setSelectedId(null);
      setNote("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xử lý bài viết.");
    } finally {
      setActing(false);
    }
  };

  return (
    <>
      <SummaryCards items={items} admin />
      <div className="news-workflow-grid">
        <aside className="business-panel news-workflow-queue">
          <div className="business-panel-head">
            <h2>Bài viết từ Sale</h2>
            <button type="button" className="icon-btn" onClick={() => void load()} aria-label="Làm mới"><RefreshIcon size={16} /></button>
          </div>
          <select className="select-sm news-status-filter" aria-label="Lọc theo trạng thái" value={filter} onChange={(event) => { setFilter(event.target.value as NewsStatus | ""); setSelectedId(null); }}>
            <option value="">Tất cả trạng thái</option>
            {Object.entries(STATUS_META).map(([value, meta]) => <option value={value} key={value}>{meta.label}</option>)}
          </select>
          {loading ? <div className="panel-empty">Đang tải...</div> : (
            <ArticleQueue items={visible} selectedId={selectedId} onSelect={(article) => { setSelectedId(article.id); setNote(""); setError(null); }} emptyText="Không có bài viết trong trạng thái này." />
          )}
        </aside>

        <section className="business-panel news-review-panel">
          {!selected ? (
            <div className="panel-empty"><strong>Chọn bài viết cần kiểm duyệt</strong>Kiểm tra nội dung Sale đã soạn và dự án liên quan trước khi xuất bản.</div>
          ) : (
            <>
              <div className="business-panel-head"><h2>{selected.title}</h2><StatusBadge status={selected.status} /></div>
              {error && <div className="alert alert-danger" role="alert">{error}</div>}
              <div className="news-review-meta"><span>Tác giả <strong>{selected.authorName}</strong></span><span>Gửi duyệt <strong>{formatDate(selected.submittedAt)}</strong></span><span>Chủ đề <strong>{TOPICS.find((item) => item.value === selected.topic)?.label}</strong></span></div>
              {selected.imageUrl && <img className="news-review-cover" src={selected.imageUrl} alt="Ảnh đại diện" />}
              {selected.summary && <p className="news-review-summary">{selected.summary}</p>}
              <div className="news-review-content">{selected.content}</div>
              {selected.projectNames.length > 0 && <p className="news-projects">Dự án: {selected.projectNames.join(", ")}</p>}
              {selected.reviewNote && <div className="alert alert-warning"><div><strong>Phản hồi gần nhất</strong><p>{selected.reviewNote}</p></div></div>}
              <label className="field news-review-note">Ghi chú cho Sale<textarea rows={3} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Bắt buộc khi yêu cầu sửa hoặc từ chối..." /></label>
              <div className="news-editor-actions news-admin-actions">
                {selected.status === "pending_review" && <>
                  <button type="button" className="btn btn-danger" disabled={acting} onClick={() => void runAction("reject")}>Từ chối</button>
                  <span />
                  <button type="button" className="btn btn-secondary" disabled={acting} onClick={() => void runAction("changes")}>Yêu cầu sửa</button>
                  <button type="button" className="btn btn-primary" disabled={acting} onClick={() => void runAction("approve")}>Duyệt và xuất bản</button>
                </>}
                {selected.status === "published" && <><span /><span /><button type="button" className="btn btn-secondary" disabled={acting} onClick={() => void runAction("archive")}>Lưu trữ bài viết</button></>}
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}

export function NewsWorkspacePage() {
  const { role } = useAuth();
  const admin = role === "admin";
  return (
    <div className="page">
      <AdminPageHeader
        title={admin ? "Duyệt tin tức" : "Đăng tin tức"}
        description={
          admin
            ? "Kiểm tra và phê duyệt nội dung trước khi hiển thị trên website."
            : "Soạn bài, gửi Admin duyệt và theo dõi trạng thái. Chỉ bài đã duyệt mới hiện ở trang Tin tức."
        }
      />
      {admin ? <AdminNewsWorkspace /> : <SaleNewsWorkspace />}
    </div>
  );
}
