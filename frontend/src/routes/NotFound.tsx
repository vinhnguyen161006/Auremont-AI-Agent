import { Link } from "react-router-dom";
import { ArrowLeftIcon } from "../components/Icons";

export function NotFound() {
  return (
    <div className="page">
      <div className="empty-state">
        <h1 className="empty-state-title">Không tìm thấy trang</h1>
        <p className="empty-state-text">Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển.</p>
        <Link to="/home" className="btn btn-primary">
          <ArrowLeftIcon size={16} />
          Về trang chủ
        </Link>
      </div>
    </div>
  );
}
