import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router-dom";
import { fetchNews, type NewsArticle, type NewsTopic } from "../api/news";
import {
  BuildingHomeIcon,
        PlusIcon,
  RefreshIcon,
  SearchIcon,
} from "../components/Icons";
import { useAuth } from "../hooks/useAuth";

const PAGE_SIZE = 12;

const TOPICS: Array<{ value: NewsTopic | ""; label: string }> = [
  { value: "", label: "Tất cả" },
  { value: "official_update", label: "Thông tin chính thức" },
  { value: "project_progress", label: "Tiến độ dự án" },
  { value: "infrastructure", label: "Hạ tầng" },
  { value: "market_potential", label: "Tiềm năng phát triển" },
  { value: "promotion", label: "Ưu đãi" },
];

const TOPIC_LABELS = Object.fromEntries(TOPICS.filter((item) => item.value).map((item) => [item.value, item.label]));

function formatDate(value: string | null, fallback: string): string {
  return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
    new Date(value ?? fallback),
  );
}

function ArticleImage({ article, featured = false }: { article: NewsArticle; featured?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!article.imageUrl || failed) {
    return (
      <div className={`news-image news-image--fallback ${featured ? "news-image--featured" : ""}`}>
        <BuildingHomeIcon size={featured ? 40 : 28} />
      </div>
    );
  }
  return (
    <div className={`news-image ${featured ? "news-image--featured" : ""}`}>
      <img src={article.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
    </div>
  );
}

function NewsMeta({ article }: { article: NewsArticle }) {
  return (
    <p className="news-card-meta">
      {TOPIC_LABELS[article.topic]}, {formatDate(article.publishedAt, article.fetchedAt)}
    </p>
  );
}

function NewsCard({ article }: { article: NewsArticle }) {
  return (
    <Link className="news-card" to={`/news/${article.id}`}>
      <ArticleImage article={article} />
      <div className="news-card-body">
        <NewsMeta article={article} />
        <h3>{article.title}</h3>
        {article.summary && <p>{article.summary}</p>}
        {article.projectNames.length > 0 && (
          <p className="news-projects">{article.projectNames.slice(0, 3).join(", ")}</p>
        )}
      </div>
    </Link>
  );
}

export function NewsPage() {
  const { isAuthenticated, role } = useAuth();
  const [items, setItems] = useState<NewsArticle[]>([]);
  const [total, setTotal] = useState(0);
  const [topic, setTopic] = useState<NewsTopic | "">("");
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (offset = 0) => {
    if (offset === 0) setLoading(true);
    else setLoadingMore(true);
    setError(null);
    try {
      const result = await fetchNews({ offset, limit: PAGE_SIZE, topic: topic || undefined, query });
      setItems((current) => offset === 0 ? result.items : [...current, ...result.items]);
      setTotal(result.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tải tin tức lúc này.");
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    void load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topic, query]);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    setQuery(queryInput.trim());
  };

  const featured = items[0];
  const remaining = items.slice(1);

  return (
    <div className="page news-page">
      <header className="page-head">
        <div>
          <h1 className="page-title">Tin tức</h1>
          <p className="page-sub">
            Dự án Vinhomes, hạ tầng, chính sách và tiềm năng phát triển. Đội ngũ Sale biên soạn, Admin kiểm tra trước khi
            xuất bản.
          </p>
        </div>
        {isAuthenticated && (role === "sale" || role === "admin") && (
          <div className="page-actions">
            <Link className="btn btn-primary" to="/news-workspace">
              <PlusIcon size={16} />
              {role === "admin" ? "Mở hàng đợi duyệt" : "Đăng tin mới"}
            </Link>
          </div>
        )}
      </header>

      <section className="news-toolbar" aria-label="Bộ lọc tin tức">
        <div className="tabs">
          {TOPICS.map((item) => (
            <button type="button" key={item.value || "all"} className="tab" aria-pressed={topic === item.value} onClick={() => setTopic(item.value)}>{item.label}</button>
          ))}
        </div>
        <form className="news-search" onSubmit={submitSearch}>
          <SearchIcon size={16} />
          <input value={queryInput} onChange={(event) => setQueryInput(event.target.value)} placeholder="Tìm dự án, chủ đề..." aria-label="Tìm tin tức" />
          <button className="btn btn-outline" type="submit">Tìm</button>
        </form>
      </section>

      {error && (
        <div className="empty-state">
          <p className="empty-state-text">{error}</p>
          <button className="btn btn-outline" type="button" onClick={() => void load(0)}>
            <RefreshIcon size={15} />
            Thử lại
          </button>
        </div>
      )}
      {loading && <div className="news-grid" aria-label="Đang tải tin tức">{Array.from({ length: 6 }).map((_, index) => <div className="skeleton news-skeleton" key={index} />)}</div>}
      {!loading && !error && !featured && (
        <div className="empty-state">
          <h2 className="empty-state-title">Chưa có tin phù hợp</h2>
          <p className="empty-state-text">Chưa có bài viết đã duyệt cho bộ lọc này.</p>
        </div>
      )}

      {!loading && !error && featured && (
        <>
          <Link className="news-featured" to={`/news/${featured.id}`}>
            <ArticleImage article={featured} featured />
            <div className="news-featured-body">
              <NewsMeta article={featured} />
              <h2>{featured.title}</h2>
              {featured.summary && <p>{featured.summary}</p>}
            </div>
          </Link>
          {remaining.length > 0 && (
            <div className="news-section-heading">
              <h2>Các tin khác</h2>
              <span>{total} bản tin</span>
            </div>
          )}
          <div className="news-grid">{remaining.map((article) => <NewsCard key={article.id} article={article} />)}</div>
          {items.length < total && <button className="btn btn-outline news-load-more" type="button" disabled={loadingMore} onClick={() => void load(items.length)}>{loadingMore ? "Đang tải..." : "Xem thêm tin tức"}</button>}
        </>
      )}
    </div>
  );
}
