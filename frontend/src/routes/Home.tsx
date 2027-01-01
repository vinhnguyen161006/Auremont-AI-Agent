import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { CategoryCard } from "../components/CategoryCard";
import { PricingSection } from "../components/PricingSection";
import { FloorPlanTabs } from "./sale/inventory/shared";
import { fetchCategories, fetchProjectOverview } from "../api/projects";
import type { ProjectOverview } from "../api/projects";
import type { CategorySummary } from "../types/project";
import { ArrowRightIcon } from "../components/Icons";
import { PROJECT_IMAGES_BASE_URL } from "../config";

const HERO_IMAGE_URL =
  `${PROJECT_IMAGES_BASE_URL}/vinhomes-ocean-park/masteri-grand-coast-bg-homepage.jpg`;

const OVERVIEW_IMAGE_URL =
  `${PROJECT_IMAGES_BASE_URL}/vinhomes-ocean-park/masterise-vinhomes-ocean-park-night.jpg`;

const PROJECT_IMG = `${PROJECT_IMAGES_BASE_URL}/vinhomes-ocean-park`;

const MASTER_PLAN_TABS = [
  { label: "Mặt bằng phân khu", src: `${PROJECT_IMG}/mat-bang-phan-khu-vinhomes-ocean-park.jpg` },
  { label: "Mặt bằng tiện ích", src: `${PROJECT_IMG}/mat-bang-tien-ich-ocean-park-2048x1024.jpg` },
  { label: "Phân khu chung cư", src: `${PROJECT_IMG}/cac-phan-khu-chung-cu-vinhomes-ocean-park.jpg` },
  { label: "Tổng thể dự án", src: `${PROJECT_IMG}/tong-the-vinhomes-ocean-park.jpg` },
  { label: "Vị trí dự án", src: `${PROJECT_IMG}/vi-tri-vinhomes-ocean-park-moi.jpg` },
  { label: "Kết nối vùng", src: `${PROJECT_IMG}/ket-noi-vung-vinhomes-ocean-park-1.jpg` },
];

const MAP_EMBED_SRC = "https://www.google.com/maps?q=Vinhomes+Ocean+Park,+Gia+L%C3%A2m,+H%C3%A0+N%E1%BB%99i&output=embed";

const EXAMPLE_QUESTIONS = [
  "Căn 2 phòng ngủ The Zurich giá bao nhiêu?",
  "The Sapphire còn căn nào trống?",
  "Chính sách thanh toán hiện tại thế nào?",
];

const FEATURES = [
  {
    title: "Tìm đúng đoạn trong kho tài liệu",
    desc: "Bảng giá, mặt bằng, chính sách bán hàng. Hỏi bằng câu nói thường ngày, không cần nhớ từ khoá.",
  },
  {
    title: "Tồn kho lấy tại thời điểm hỏi",
    desc: "Tình trạng căn đọc trực tiếp từ hệ thống tồn kho, không dùng dữ liệu đã lưu sẵn.",
  },
  {
    title: "Câu trả lời kèm nguồn",
    desc: "Mỗi câu dẫn tới tài liệu gốc để bạn kiểm tra lại khi cần.",
  },
  {
    title: "Giá và cam kết phải được xác nhận",
    desc: "Nội dung về giá hoặc cam kết được kiểm chứng và chờ chuyên viên xác nhận trước khi gửi khách.",
  },
];

/** Home page for visitors, customers and Sale. Admin uses AdminHome instead. */
export function Home() {
  const { username, role } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [question, setQuestion] = useState("");
  const [categories, setCategories] = useState<CategorySummary[]>([]);
  const [overview, setOverview] = useState<ProjectOverview | null>(null);

  useEffect(() => {
    fetchCategories().then(setCategories).catch(() => setCategories([]));
    fetchProjectOverview().then(setOverview).catch(() => setOverview(null));
  }, []);

  // Arriving here fresh with a hash (e.g. from Footer's "Tra cứu dự án" link on another
  // page) is a full client-side navigation, not a same-page click — the browser's native
  // "jump to #id" behavior only fires on a real page load, so React Router landing here
  // needs its own scroll-into-view once the section exists in the DOM.
  useEffect(() => {
    if (!location.hash) return;
    const id = location.hash.slice(1);
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [location.hash]);

  const ask = (event: React.FormEvent) => {
    event.preventDefault();
    navigate("/chat", { state: { prefill: question.trim() } });
  };

  return (
    <div className="home">
      <section className="container home-hero">
        <div className="home-hero-text">
          <h1 className="home-hero-title">Mọi thông tin, <span>một chạm</span></h1>
          <p className="home-hero-lead">
            Chào {username ?? "bạn"}, giá bán, mặt bằng và tồn kho Vinhomes Ocean Park đều ở đây, kèm nguồn để kiểm
            tra lại.
          </p>

          {role === "sale" ? (
            <div className="home-hero-actions">
              <Link to="/live-inbox" className="btn btn-primary btn-lg">Xem khách đang chờ</Link>
              <Link to="/chat" className="btn btn-outline btn-lg">Hỏi Auremont AI</Link>
            </div>
          ) : (
            <>
              <form className="home-ask" onSubmit={ask}>
                <input
                  value={question}
                  onChange={(event) => setQuestion(event.target.value)}
                  placeholder="Hỏi về giá, mặt bằng, tồn kho"
                  aria-label="Câu hỏi cho Auremont AI"
                />
                <button type="submit" className="btn btn-primary">Hỏi Auremont</button>
              </form>
              <ul className="home-examples">
                {EXAMPLE_QUESTIONS.map((example) => (
                  <li key={example}>
                    <Link to="/chat" state={{ prefill: example }}>{example}</Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <img className="home-hero-image" src={HERO_IMAGE_URL} alt="Phối cảnh khu căn hộ bên hồ, Vinhomes Ocean Park" />
      </section>

      <section className="container home-section" id="tra-cuu-du-an">
        <div className="home-section-head">
          <h2 className="home-section-title">Tra cứu theo loại hình</h2>
          <Link to="/inventory/chung-cu" className="text-link">
            Xem toàn bộ danh sách
            <ArrowRightIcon size={14} />
          </Link>
        </div>
        <div className="inv-grid">
          {categories.map((category) => (
            <CategoryCard key={category.slug} category={category} />
          ))}
        </div>
      </section>

      {overview && (
        <section className="container home-section home-intro-grid">
          <div>
            <h2 className="home-section-title">{overview.name}</h2>
            <p className="home-prose">{overview.description}</p>
            {overview.highlights.length > 0 && (
              <dl className="home-facts">
                {overview.highlights.slice(0, 6).map((highlight) => {
                  const [lead, ...rest] = highlight.split(" - ");
                  return (
                    <div key={highlight}>
                      <dt>{lead}</dt>
                      {rest.length > 0 && <dd>{rest.join(" - ")}</dd>}
                    </div>
                  );
                })}
              </dl>
            )}
          </div>
          <img
            className="home-intro-image"
            src={OVERVIEW_IMAGE_URL}
            alt={overview.name}
            onError={(event) => {
              event.currentTarget.style.display = "none";
            }}
          />
        </section>
      )}

      <section className="container home-section">
        <h2 className="home-section-title">Tổng mặt bằng dự án</h2>
        <p className="home-prose">
          420 ha chia thành hai khu chức năng: khu chung cư khoảng 66 tòa căn hộ, xây theo từng giai đoạn; khu thấp
          tầng gần 3.000 căn biệt thự, liền kề, shophouse và shop thương mại dịch vụ.
        </p>
        <FloorPlanTabs tabs={MASTER_PLAN_TABS} />
      </section>

      <section className="container home-section">
        <h2 className="home-section-title">Bản đồ giao thông</h2>
        <iframe
          className="home-map"
          src={MAP_EMBED_SRC}
          title="Bản đồ vị trí Vinhomes Ocean Park"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      </section>

      <section className="home-band">
        <div className="container home-assist">
          <div>
            <h2 className="home-section-title">Auremont trả lời thế nào</h2>
            <p className="home-prose">
              Không chỉ tìm theo từ khoá: Auremont đối chiếu tài liệu với tồn kho rồi tự kiểm chứng trước khi trả lời.
            </p>
            <Link to="/chat" className="btn btn-primary btn-lg">Mở trợ lý AI</Link>
          </div>
          <dl className="home-assist-list">
            {FEATURES.map((feature) => (
              <div key={feature.title}>
                <dt>{feature.title}</dt>
                <dd>{feature.desc}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <PricingSection />
    </div>
  );
}
