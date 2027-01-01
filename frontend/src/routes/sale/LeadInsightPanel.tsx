import { useState } from "react";
import type { LeadDetail, LeadPurpose, LeadTier, LeadUrgency } from "../../types";
import { parseServerDate } from "../../utils/datetime";
import { CheckIcon, CopyIcon, PhoneIcon } from "../../components/Icons";
import { plainAiText } from "../../utils/plainAiText";

const TIER_META: Record<LeadTier, { label: string; subtitle: string; badge: string; progress: string }> = {
  hot: { label: "HOT", subtitle: "Rất sẵn sàng, nên liên hệ ngay", badge: "badge badge-danger", progress: "progress--danger" },
  warm: { label: "WARM", subtitle: "Đang cân nhắc, nên theo dõi sát", badge: "badge badge-warning", progress: "progress--warning" },
  cold: { label: "COLD", subtitle: "Mới bắt đầu tìm hiểu", badge: "badge badge-muted", progress: "" },
};

const URGENCY_LABEL: Record<LeadUrgency, string> = {
  immediate: "Cần gấp",
  near_term: "Có mốc thời gian",
  exploring: "Đang tìm hiểu",
};

const PURPOSE_LABEL: Record<LeadPurpose, string> = {
  living: "Mua để ở",
  investment: "Đầu tư",
  business: "Kinh doanh",
  unknown: "Chưa rõ mục đích",
};

function formatScoredAt(iso: string | null): string {
  if (!iso) return "";
  const date = parseServerDate(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

function CallActions({ phone }: { phone: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(phone);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard is blocked on insecure origins and in some embedded webviews. The number
      // is on screen either way, so a failed copy is a silent non-event, not an error worth
      // interrupting the Sale mid-conversation.
    }
  };

  return (
    <div className="lead-panel-actions">
      {/* `<a href="tel:">` is safe here: unlike the inbox rows, this panel is an <aside>,
          not a <button>, so there is no invalid nesting. */}
      <a className="btn btn-primary btn-sm" href={`tel:${phone}`}>
        <PhoneIcon size={15} />
        Gọi ngay
      </a>
      <button type="button" className="btn btn-outline btn-sm" onClick={copy} title="Sao chép số">
        {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
        {copied ? "Đã chép" : "Chép số"}
      </button>
    </div>
  );
}

interface Props {
  lead: LeadDetail | null;
  loading: boolean;
  /** Only matters on narrow screens, where the panel is a drawer. */
  open: boolean;
}

/** The "vì sao" panel beside a live chat: what tier this customer is, and the actual
 * evidence behind it — not just the badge. A tier with no visible evidence is a verdict a
 * Sale cannot check, which is exactly the objection this panel exists to answer. */
export function LeadInsightPanel({ lead, loading, open }: Props) {
  const className = `lead-panel ${open ? "lead-panel--open" : ""}`;

  if (loading) {
    return (
      <aside className={className}>
        <p className="lead-panel-facts">Đang tải đánh giá...</p>
      </aside>
    );
  }

  if (!lead) {
    return (
      <aside className={className}>
        <h3>Chưa có đánh giá</h3>
        <p className="lead-panel-facts">
          Chưa đủ dữ liệu về mức độ quan tâm. Hệ thống sẽ chấm lại sau tin nhắn tiếp theo của khách.
        </p>
      </aside>
    );
  }

  const tier = TIER_META[lead.lead_tier];

  return (
    <aside className={className}>
      <section>
        <h2 className="lead-panel-name">{lead.customer_name ?? lead.customer_label}</h2>
        {(lead.urgency || lead.purpose) && (
          <p className="lead-panel-facts">
            {[lead.purpose && PURPOSE_LABEL[lead.purpose], lead.urgency && URGENCY_LABEL[lead.urgency]]
              .filter(Boolean)
              .join(", ")}
          </p>
        )}
        {lead.customer_phone && (
          <>
            <p className="lead-panel-phone">{lead.customer_phone}</p>
            <CallActions phone={lead.customer_phone} />
          </>
        )}
      </section>

      <section>
        <h3>Mức độ quan tâm</h3>
        <div className="lead-panel-score">
          <strong>{lead.lead_score}</strong>
          <span>/100</span>
          <span className={tier.badge}>{tier.label}</span>
        </div>
        <div className={`progress ${tier.progress}`}>
          <i style={{ width: `${Math.min(100, Math.max(0, lead.lead_score))}%` }} />
        </div>
        <p className="lead-panel-facts">{tier.subtitle}</p>
      </section>

      {lead.next_action && (
        <section>
          <h3>Nên làm gì tiếp theo</h3>
          <p className="lead-panel-next">{lead.next_action}</p>
        </section>
      )}

      <section>
        <h3>Vì sao ở mức này</h3>
        {lead.llm_reason && <p className="lead-panel-reason">{plainAiText(lead.llm_reason)}</p>}
        {lead.signals.length === 0 ? (
          <p className="lead-panel-facts">Chưa ghi nhận tín hiệu cụ thể nào.</p>
        ) : (
          <ul className="lead-panel-signals">
            {lead.signals.map((signal) => (
              <li key={signal.label}>
                <span>{signal.label}</span>
                <b>+{signal.points}</b>
              </li>
            ))}
          </ul>
        )}
      </section>

      <p className="lead-panel-meta">
        Đã hỏi {lead.turn_count} lượt, chấm lúc {formatScoredAt(lead.scored_at)}
      </p>
    </aside>
  );
}
