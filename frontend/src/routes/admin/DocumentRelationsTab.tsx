import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import { AdminMetricCard } from "../../components/admin/AdminMetricCard";
import { AdminPageHeader } from "../../components/admin/AdminPageHeader";
import type { DocumentRelationResponse, DocumentRelationType, DocumentResponse } from "../../types";
import { CheckIcon, LoaderIcon, RefreshIcon, XIcon } from "../../components/Icons";

const RELATIONS: Array<[DocumentRelationType, string]> = [
  ["replaces", "Thay thế hoàn toàn"],
  ["supersedes", "Thay phiên bản cũ"],
  ["updates", "Cập nhật"],
  ["amends", "Sửa đổi / bổ sung"],
  ["repeals", "Bãi bỏ"],
  ["guides", "Hướng dẫn thi hành"],
  ["related_to", "Liên quan"],
];

export function DocumentRelationsTab() {
  const [documents, setDocuments] = useState<DocumentResponse[]>([]);
  const [relations, setRelations] = useState<DocumentRelationResponse[]>([]);
  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [relationType, setRelationType] = useState<DocumentRelationType>("replaces");
  const [scopeNote, setScopeNote] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const names = useMemo(() => new Map(documents.map((item) => [item.id, item.title])), [documents]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [documentList, relationList] = await Promise.all([
        api.get<DocumentResponse[]>("/documents"),
        api.get<DocumentRelationResponse[]>("/document-relations?pending_only=true"),
      ]);
      setDocuments(documentList);
      setRelations(relationList);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tải được quan hệ tài liệu.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const create = async () => {
    if (!sourceId || !targetId) {
      setError("Hãy chọn cả tài liệu mới và tài liệu cũ.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const relation = await api.post<DocumentRelationResponse>("/document-relations", {
        source_document_id: Number(sourceId),
        target_document_id: Number(targetId),
        relation_type: relationType,
        scope_note: scopeNote || null,
      });
      setRelations((current) => [relation, ...current]);
      setTargetId("");
      setScopeNote("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không tạo được quan hệ.");
    } finally {
      setSaving(false);
    }
  };

  const review = async (relationId: number, approve: boolean) => {
    setSaving(true);
    setError(null);
    try {
      await api.post<DocumentRelationResponse>(`/document-relations/${relationId}/review`, { approve });
      setRelations((current) => current.filter((item) => item.id !== relationId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể xử lý quan hệ này.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page admin-relations-page">
      <AdminPageHeader
        title="Quan hệ tài liệu"
        description="Xác nhận tài liệu cập nhật, thay thế hoặc bãi bỏ nguồn cũ để AI luôn trả lời theo phiên bản đúng."
        actions={<><Link className="btn btn-outline" to="/documents">Kho tài liệu</Link><button className="btn btn-outline" type="button" disabled={loading} onClick={() => void load()}><RefreshIcon size={15} className={loading ? "is-spinning" : ""} /> Làm mới</button></>}
      />
      {error && <div className="alert alert-danger">{error}</div>}

      <div className="metrics">
        <AdminMetricCard label="Tài liệu có thể liên kết" value={documents.length} hint="Nguồn trong kho" tooltip="Tổng tài liệu backend trả về cho việc thiết lập quan hệ." />
        <AdminMetricCard label="Chờ duyệt" value={relations.length} hint="Quan hệ chưa có hiệu lực" tone={relations.length ? "warning" : "success"} tooltip="Nguồn cũ chưa bị loại khỏi phạm vi trả lời cho tới khi quan hệ được duyệt." />
        <AdminMetricCard label="Loại quan hệ" value={RELATIONS.length} hint="Quy tắc vòng đời hỗ trợ" tooltip="Thay thế, cập nhật, sửa đổi, bãi bỏ và các quan hệ nghiệp vụ khác." />
      </div>

      <section className="business-panel">
        <div className="business-panel-head"><div><h2>Tạo quan hệ mới</h2><p>Chọn chiều phiên bản chính xác trước khi gửi duyệt.</p></div></div>
        <div className="form-grid">
          <label>Tài liệu mới<select value={sourceId} onChange={(event) => setSourceId(event.target.value)}><option value="">Chọn tài liệu</option>{documents.map((doc) => <option key={doc.id} value={doc.id}>{doc.title}</option>)}</select></label>
          <label>Tài liệu cũ<select value={targetId} onChange={(event) => setTargetId(event.target.value)}><option value="">Chọn tài liệu</option>{documents.filter((doc) => String(doc.id) !== sourceId).map((doc) => <option key={doc.id} value={doc.id}>{doc.title}</option>)}</select></label>
          <label>Loại quan hệ<select value={relationType} onChange={(event) => setRelationType(event.target.value as DocumentRelationType)}>{RELATIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Phạm vi / ghi chú<input value={scopeNote} onChange={(event) => setScopeNote(event.target.value)} placeholder="Ví dụ: chỉ áp dụng phân khu The Beverly" /></label>
        </div>
        <button className="btn btn-primary" type="button" onClick={() => void create()} disabled={saving}>{saving && <LoaderIcon size={16} className="icon-spin" />} Tạo quan hệ chờ duyệt</button>
      </section>

      <section className="business-panel">
        <div className="business-panel-head"><div><h2>Quan hệ chờ duyệt</h2><p>Phê duyệt để áp dụng thay đổi vào phạm vi truy xuất.</p></div><span className="badge badge-muted">{relations.length}</span></div>
        {loading ? <div className="panel-empty">Đang tải quan hệ...</div> : relations.length === 0 ? <div className="panel-empty">Không có quan hệ nào chờ duyệt.</div> : <div className="relation-list">
          {relations.map((relation) => <div className="relation-row" key={relation.id}>
            <dl>
              <div><dt>Tài liệu mới</dt><dd>{names.get(relation.source_document_id) ?? `#${relation.source_document_id}`}</dd></div>
              <div><dt>{RELATIONS.find(([value]) => value === relation.relation_type)?.[1] ?? relation.relation_type}</dt><dd>{names.get(relation.target_document_id) ?? `#${relation.target_document_id}`}</dd></div>
              {relation.scope_note && <div><dt>Ghi chú</dt><dd>{relation.scope_note}</dd></div>}
            </dl>
            <div className="relation-actions"><button className="btn btn-primary" type="button" disabled={saving} onClick={() => void review(relation.id, true)}><CheckIcon size={16} /> Duyệt</button><button className="btn btn-danger" type="button" disabled={saving} onClick={() => void review(relation.id, false)}><XIcon size={16} /> Bác bỏ</button></div>
          </div>)}
        </div>}
      </section>
    </div>
  );
}
