import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { fetchNewsArticle, type NewsArticle } from "../api/news";
import { ArrowLeftIcon } from "../components/Icons";

const TOPIC_LABELS: Record<string, string> = {
  official_update: "Thông tin chính thức",
  project_progress: "Tiến độ dự án",
  infrastructure: "Hạ tầng",
  market_potential: "Tiềm năng phát triển",
  promotion: "Ưu đãi",
};

function formatDate(value: string | null, fallback: string): string {
  return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
    new Date(value ?? fallback),
  );
}

export function NewsDetailPage() {
  const { articleId } = useParams();
  const [article, setArticle] = useState<NewsArticle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const id = Number(articleId);
    if (!Number.isInteger(id) || id <= 0) {
      setError("Đường dẫn bài viết không hợp lệ.");
      setLoading(false);
      return;
    }
    fetchNewsArticle(id)
      .then(setArticle)
      .catch((err) => setError(err instanceof Error ? err.message : "Không thể tải bài viết."))
      .finally(() => setLoading(false));
  }, [articleId]);

  if (loading) {
    return (
      <div className="page">
        <div className="empty-state">
          <p className="empty-state-text">Đang tải bài viết...</p>
        </div>
      </div>
    );
  }
  if (error || !article) {
    return (
      <div className="page">
        <div className="empty-state">
          <h1 className="empty-state-title">Không mở được bài viết</h1>
          <p className="empty-state-text">{error || "Không tìm thấy bài viết."}</p>
          <Link className="btn btn-outline" to="/news">Về trang Tin tức</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="page news-detail-page">
      <Link className="detail-back" to="/news"><ArrowLeftIcon size={15} /> Tin tức</Link>
      <article className="news-detail-article">
        <header>
          <h1>{article.title}</h1>
          <p className="news-card-meta">
            {TOPIC_LABELS[article.topic]}, {formatDate(article.publishedAt, article.fetchedAt)}, Sale Auremont đăng
          </p>
          {article.projectNames.length > 0 && <p className="news-projects">Dự án: {article.projectNames.join(", ")}</p>}
        </header>
        {article.imageUrl && <img className="news-detail-cover" src={article.imageUrl} alt="" />}
        {article.summary && <p className="news-detail-summary">{article.summary}</p>}
        <div className="news-detail-content">{article.content}</div>
      </article>
    </div>
  );
}
