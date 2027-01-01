import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../../api/client";
import { fetchProjectDetail, type ProjectFullDetail } from "../../api/projects";
import { CatalogueHeader } from "./inventory/shared";
import { useAuth } from "../../hooks/useAuth";
import type { ChatSessionResponse } from "../../types";
import {
      ChatIcon,
  CheckIcon,
  LoaderIcon,
  SearchIcon,
} from "../../components/Icons";

export function ProjectOverviewPage() {
  const { projectId } = useParams();
  const navigate = useNavigate();
  const { role } = useAuth();
  const [project, setProject] = useState<ProjectFullDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState(false);

  useEffect(() => {
    if (!projectId) return;
    setLoading(true);
    fetchProjectDetail(projectId)
      .then(setProject)
      .catch(() => setProject(null))
      .finally(() => setLoading(false));
  }, [projectId]);

  const bookViewing = async () => {
    if (!project || booking) return;
    const prefill = `Tôi muốn đặt lịch xem nhà cho ${project.name}.`;

    // Anonymous visitors and Customer accounts have no /sale/sessions access (that
    // endpoint is SALE/ADMIN-only) — they go through the public chat page instead,
    // which lazily creates its own session on the first message. A Sale keeps the
    // existing behaviour of jumping straight into a fresh consultation session.
    if (role !== "sale") {
      navigate("/chat", { state: { prefill } });
      return;
    }

    setBooking(true);
    try {
      const session = await api.post<ChatSessionResponse>("/sale/sessions", {});
      navigate(`/chat/sessions/${session.id}`, { state: { prefill } });
    } finally {
      setBooking(false);
    }
  };

  if (loading) {
    return (
      <div className="page">
        <div className="empty-state">
          <p className="empty-state-text" role="status">Đang tải thông tin dự án...</p>
        </div>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="page">
        <div className="empty-state">
          <div className="empty-state-icon">
            <SearchIcon size={26} />
          </div>
          <p className="empty-state-title">Không tìm thấy dự án này</p>
          <p className="empty-state-text">Đường dẫn có thể không đúng, hoặc dự án chưa có dữ liệu.</p>
          <Link to="/home" className="btn btn-primary">
            Về trang chủ
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page inv-page">
      <CatalogueHeader
        title={project.name}
        tagline={[project.type, project.location].filter(Boolean).join(", ")}
        back={{ to: "/home", label: "Trang chủ" }}
        images={[project.coverImage ?? project.gallery[0]].filter((src): src is string => Boolean(src))}
      />

      <div className="inv-layout">
        <div className="inv-main">
          {project.description && (
            <section className="section-block">
              <h2 className="section-title">Giới thiệu</h2>
              <p className="prose">
                {project.description}
              </p>
              {project.developer && (
                <p className="prose">
                  Chủ đầu tư: <strong>{project.developer}</strong>
                </p>
              )}
            </section>
          )}

          {project.gallery.length > 0 && (
            <section className="section-block">
              <h2 className="section-title">Hình ảnh thực tế</h2>
              <div className="detail-gallery">
                {project.gallery.map((src, i) => (
                  <a key={src} href={src} target="_blank" rel="noreferrer" className="detail-gallery-item">
                    <img src={src} alt={`${project.name} - ảnh ${i + 1}`} loading="lazy" />
                  </a>
                ))}
              </div>
            </section>
          )}

          {project.pricing.length > 0 && (
            <section className="section-block">
              <h2 className="section-title">Bảng giá theo loại hình</h2>
              <div className="data-table-wrap price-table">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Loại hình</th>
                      <th scope="col">Diện tích</th>
                      <th scope="col">Giá bán</th>
                      <th scope="col">Số tầng</th>
                    </tr>
                  </thead>
                  <tbody>
                    {project.pricing.map((t, i) => (
                      <tr key={`${t.apartmentType}-${i}`}>
                        <th scope="row">{t.apartmentType}</th>
                        <td>{t.sizeRange}</td>
                        <td>{t.priceRange}</td>
                        <td>{t.storeys ?? "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {project.highlights.length > 0 && (
            <section className="section-block">
              <h2 className="section-title">Điểm nổi bật</h2>
              <ul className="check-list">
                {project.highlights.map((h) => <li key={h}><CheckIcon size={15} />{h}</li>)}
              </ul>
            </section>
          )}

          {project.amenities.length > 0 && (
            <section className="section-block">
              <h2 className="section-title">Tiện ích</h2>
              <ul className="check-list">
                {project.amenities.map((a) => <li key={a}><CheckIcon size={15} />{a}</li>)}
              </ul>
            </section>
          )}
        </div>

        <aside className="inv-assist">
          <div className="inv-assist-panel">
            <div className="detail-quickfacts">
              <div className="detail-quickfact-row">
                <span>Dự án</span>
                <strong>{project.name}</strong>
              </div>
              <div className="detail-quickfact-row">
                <span>Loại hình</span>
                <strong>{project.type}</strong>
              </div>
              {project.priceFrom && (
                <div className="detail-quickfact-row">
                  <span>Giá từ</span>
                  <strong>{project.priceFrom}</strong>
                </div>
              )}
              {project.contact?.hotline && (
                <div className="detail-quickfact-row">
                  <span>Hotline</span>
                  <strong>{project.contact.hotline}</strong>
                </div>
              )}
            </div>

            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={bookViewing}
              disabled={booking}
            >
              {booking ? <LoaderIcon size={16} className="icon-spin" /> : <ChatIcon size={16} />}
              Chat với Auremont AI
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
