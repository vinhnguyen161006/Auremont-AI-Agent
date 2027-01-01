interface AdminMetricCardProps {
  label: string;
  value: string | number;
  hint: string;
  tone?: "default" | "success" | "warning" | "caution" | "danger";
  trend?: { label: string; tone: "up" | "down" | "neutral" };
  tooltip?: string;
  active?: boolean;
  onClick?: () => void;
}

/** One cell of a metric strip; place several inside a `.metrics` grid. */
export function AdminMetricCard({
  label,
  value,
  hint,
  tone = "default",
  trend,
  tooltip,
  active = false,
  onClick,
}: AdminMetricCardProps) {
  const className = `metric metric--${tone}${active ? " is-active" : ""}`;
  const content = (
    <>
      <span className="metric-label">{label}</span>
      <span className="metric-row">
        <strong className="metric-value">{value}</strong>
        {trend && <span className={`metric-trend metric-trend--${trend.tone}`}>{trend.label}</span>}
      </span>
      <span className="metric-hint">{hint}</span>
    </>
  );

  if (onClick) {
    return (
      <button type="button" className={className} onClick={onClick} aria-pressed={active} title={tooltip}>
        {content}
      </button>
    );
  }

  return <article className={className} title={tooltip}>{content}</article>;
}
