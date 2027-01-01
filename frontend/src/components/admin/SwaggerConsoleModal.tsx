import { useEffect, useState } from "react";
import { API_SERVER_URL } from "../../api/client";
import { ExternalLinkIcon, XIcon } from "../Icons";

interface SwaggerConsoleModalProps {
  open: boolean;
  onClose: () => void;
}

export function SwaggerConsoleModal({ open, onClose }: SwaggerConsoleModalProps) {
  const [mode, setMode] = useState<"docs" | "redoc">("docs");

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open, onClose]);

  if (!open) return null;
  const url = `${API_SERVER_URL}/${mode}`;

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="modal modal--full"
        role="dialog"
        aria-modal="true"
        aria-label="Tài liệu API"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-head">
          <div>
            <h2>Tài liệu API</h2>
          </div>
          <div className="modal-head-actions">
            <div className="segmented">
              <button type="button" className={mode === "docs" ? "is-active" : ""} onClick={() => setMode("docs")}>Swagger</button>
              <button type="button" className={mode === "redoc" ? "is-active" : ""} onClick={() => setMode("redoc")}>ReDoc</button>
            </div>
            <a className="btn btn-sm btn-outline" href={url} target="_blank" rel="noreferrer">
              <ExternalLinkIcon size={14} /> Mở tab mới
            </a>
            <button className="icon-btn" type="button" onClick={onClose} aria-label="Đóng console">
              <XIcon size={19} />
            </button>
          </div>
        </header>
        <iframe className="swagger-frame" title={`FastAPI ${mode}`} src={url} />
      </section>
    </div>
  );
}
