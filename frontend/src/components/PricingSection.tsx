import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { billingApi, formatVnd, type Plan } from "../api/billing";
import { CheckIcon } from "./Icons";

// Priced per seat (the number of Sales using the AI), like most B2B CRMs — easier to
// compare than a whole-company conversation count, which nobody can estimate before they
// have used the product. Every plan carries the full feature set; only the seat minimum,
// the pooled quota and the support level differ.
//
// The rows come from GET /billing/plans so the marketing page and the biller can never
// quote different numbers. FALLBACK_PLANS exists only for the window where that request
// fails: a pricing section that renders nothing is worse than one that renders the prices
// we shipped with, and the Đăng ký flow re-reads the live plan anyway.
const FALLBACK_PLANS: Plan[] = [
  {
    id: "starter",
    name: "Starter",
    description: null,
    price_per_seat_vnd: 390_000,
    min_seats: 1,
    conversations_per_seat: 150,
    overage_price_vnd: 2_000,
    support_note: "Hỗ trợ qua email, phản hồi trong 24h",
    sort_order: 1,
  },
  {
    id: "growth",
    name: "Growth",
    description: null,
    price_per_seat_vnd: 550_000,
    min_seats: 3,
    conversations_per_seat: 400,
    overage_price_vnd: 2_000,
    support_note: "Hỗ trợ ưu tiên trong giờ hành chính",
    sort_order: 2,
  },
  {
    id: "enterprise",
    name: "Enterprise",
    description: null,
    price_per_seat_vnd: 420_000,
    min_seats: 20,
    conversations_per_seat: null,
    overage_price_vnd: 2_000,
    support_note: "SLA riêng, hỗ trợ kỹ thuật 24/7",
    sort_order: 3,
  },
];

const CTA_LABEL = "Đăng ký";
const FEATURED_PLAN_ID = "growth";

const SHARED_FEATURES = [
  "AI tư vấn khách hàng 24/7",
  "Phân loại lead COLD / WARM / HOT",
  "Sales tiếp quản và theo dõi hội thoại",
  "Phân quyền theo team / dự án",
  "Dashboard, báo cáo hiệu suất đầy đủ",
  "Tích hợp CRM / Zalo OA",
] as const;

function seatsNote(plan: Plan): string {
  // Enterprise's lower per-seat price is a volume discount, so the minimum is part of the
  // price rather than a footnote — "Từ ... — tối thiểu 20 seat" says that in one line.
  return plan.min_seats > 1 ? `Từ ${plan.min_seats} seat trở lên` : "Tối thiểu 1 seat";
}

function quotaLabel(plan: Plan): string {
  return plan.conversations_per_seat === null
    ? "Không giới hạn cứng"
    : plan.conversations_per_seat.toLocaleString("vi-VN");
}

export function PricingSection() {
  const [plans, setPlans] = useState<Plan[]>(FALLBACK_PLANS);

  useEffect(() => {
    billingApi
      .listPlans()
      .then((rows) => {
        if (rows.length > 0) setPlans(rows);
      })
      .catch(() => {
        /* Keep the shipped prices on screen; the sign-up flow reads the live plan itself. */
      });
  }, []);

  const overageNote = `Vượt hạn mức: ${formatVnd(plans[0]?.overage_price_vnd ?? 2000)}/cuộc, không tạm ngưng AI giữa tháng.`;

  return (
    <section className="container home-section" id="bang-gia" aria-labelledby="business-pricing-title">
      <h2 className="home-section-title" id="business-pricing-title">Giá theo số Sale đang dùng</h2>
      <p className="home-prose">
        Dành cho doanh nghiệp. Mọi gói đều có toàn bộ tính năng AI, chỉ khác nhau về hạn mức và mức hỗ trợ.
      </p>

      <div className="plans">
        {plans.map((plan) => {
          const featured = plan.id === FEATURED_PLAN_ID;
          return (
            <article key={plan.id} className={`plan${featured ? " plan--featured" : ""}`}>
              <h3 className="plan-name">
                {plan.name}
                {featured && <span className="badge">Phổ biến nhất</span>}
              </h3>
              <p className="plan-price" aria-label={`${plan.price_per_seat_vnd} đồng mỗi seat mỗi tháng`}>
                <strong>{plan.price_per_seat_vnd.toLocaleString("vi-VN")} đ</strong>
                <span>mỗi seat mỗi tháng</span>
              </p>
              <dl className="plan-facts">
                <div>
                  <dt>Hội thoại AI mỗi seat</dt>
                  <dd>{quotaLabel(plan)}</dd>
                </div>
                <div>
                  <dt>Số seat</dt>
                  <dd>{seatsNote(plan)}</dd>
                </div>
                <div>
                  <dt>Hỗ trợ</dt>
                  <dd>{plan.support_note}</dd>
                </div>
              </dl>
              <Link
                to={`/register-business?plan=${plan.id}`}
                className={`btn btn-lg ${featured ? "btn-primary" : "btn-outline"}`}
                aria-label={`${CTA_LABEL} gói ${plan.name}`}
              >
                {CTA_LABEL}
              </Link>
            </article>
          );
        })}
      </div>

      <ul className="plan-shared" aria-label="Quyền lợi chung của mọi gói">
        {SHARED_FEATURES.map((feature) => (
          <li key={feature}>
            <CheckIcon size={15} />
            {feature}
          </li>
        ))}
      </ul>
      <p className="plan-note">
        {overageNote} Hạn mức gộp chung cho cả team và làm mới mỗi tháng. Có thể nâng hoặc hạ số seat bất cứ lúc nào.
      </p>
    </section>
  );
}
