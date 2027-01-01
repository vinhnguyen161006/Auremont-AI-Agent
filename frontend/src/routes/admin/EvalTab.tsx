import { useCallback, useEffect, useState } from "react";
import { api } from "../../api/client";
import { AdminMetricCard } from "../../components/admin/AdminMetricCard";
import { AdminPageHeader } from "../../components/admin/AdminPageHeader";
import {
  RefreshIcon,
  XIcon,
} from "../../components/Icons";

interface FailedQuestion {
  message_id: number;
  question: string;
  feedback_count: number;
}

interface EvalScores {
  faithfulness_avg: number | null;
  answer_relevancy_avg: number | null;
  top_failed_questions: FailedQuestion[];
}

interface DeepEvalMetric {
  total: number;
  passed: number;
  failed: number;
  mean_score: number;
  examples: string[];
}

interface DeepEvalCase {
  attempts: number;
  passed: number;
  pass_rate: number;
  flaky: boolean;
}

interface DeepEvalReport {
  cases: number;
  runs: number;
  passed: number;
  failed: number;
  pass_rate: number;
  deterministic_pass_rate: number | null;
  judged_pass_rate: number | null;
  complete: boolean;
  answer_model: string;
  judge_model: string;
  independent_judge: boolean;
  deterministic_metrics: string[];
  metrics: Record<string, DeepEvalMetric>;
  per_case: Record<string, DeepEvalCase>;
  flaky_cases: string[];
}

interface PipelineGrader {
  total: number;
  passed: number;
  failed: number;
  examples: string[];
}

interface PipelineEvalReport {
  runs: number;
  passed: number;
  failed: number;
  pass_rate: number;
  outcomes: Record<string, number>;
  failure_modes: Record<string, number>;
  graders: Record<string, PipelineGrader>;
  latency_ms: { p50: number | null; p95: number | null; max: number | null };
  retries: number;
}

interface EvalArtifact<T> {
  status: "ready" | "missing" | "invalid";
  source: "artifact" | "live_traces" | null;
  generated_at: string | null;
  report: T | null;
  message: string | null;
}

interface EvalReports {
  deepeval: EvalArtifact<DeepEvalReport>;
  evaluation: EvalArtifact<PipelineEvalReport>;
}

const METRIC_LABELS: Record<string, string> = {
  Faithfulness: "Bám sát nguồn",
  AnswerRelevancy: "Độ liên quan",
  "Answer Correctness [GEval]": "Độ chính xác",
  "No Invented Figures [GEval]": "Không bịa số liệu",
  "Required Facts": "Đủ thông tin bắt buộc",
  "Forbidden Content": "Không có nội dung cấm",
  "Listing Discipline": "Kỷ luật gợi ý căn",
  answered_runs_are_grounded: "Câu trả lời có nguồn",
  retrieval_ran_when_needed: "Truy xuất khi cần",
  inventory_tool_called_when_needed: "Tra tồn kho khi cần",
  retries_carry_a_correction: "Thử lại có hiệu chỉnh",
  latency_within_budget: "Độ trễ trong giới hạn",
};

function metricLabel(name: string): string {
  return METRIC_LABELS[name] ?? name.replaceAll("_", " ");
}

function percent(value: number | null): string {
  return value == null ? "-" : `${Math.round(value * 100)}%`;
}

function scoreTone(value: number | null): "success" | "warning" | "danger" {
  if (value == null || value < 0.7) return "danger";
  return value >= 0.85 ? "success" : "warning";
}

function formatGeneratedAt(value: string | null): string {
  if (!value) return "Chưa có lần chạy";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "Không rõ thời gian";
  return parsed.toLocaleString("vi-VN");
}

function formatLatency(value: number | null): string {
  return value == null ? "-" : `${Math.round(value).toLocaleString("vi-VN")} ms`;
}

function QualityMeter({ label, value, description }: { label: string; value: number | null; description: string }) {
  return (
    <article className="eval-meter">
      <div><h3>{label}</h3><strong>{percent(value)}</strong></div>
      <ProgressBar rate={value ?? 0} tone={scoreTone(value)} label={`${label}: ${percent(value)}`} />
      <p>{description}</p>
    </article>
  );
}

function ProgressBar({ rate, tone, label }: { rate: number; tone: string; label: string }) {
  return (
    <div className={`progress progress--${tone}`} role="img" aria-label={label}>
      <i style={{ width: `${Math.round(rate * 100)}%` }} />
    </div>
  );
}

function ArtifactEmpty({ message }: { message: string | null }) {
  return (
    <div className="panel-empty">
      <strong>Chưa có dữ liệu đánh giá</strong>
      <span>{message ?? "Báo cáo gần nhất chưa sẵn sàng."}</span>
    </div>
  );
}

function MetricRow({ name, passed, total, score, examples, deterministic = false }: {
  name: string;
  passed: number;
  total: number;
  score?: number;
  examples: string[];
  deterministic?: boolean;
}) {
  const rate = total > 0 ? passed / total : 0;
  return (
    <article className="eval-report-metric-row">
      <div className="eval-report-metric-head">
        <div><strong>{metricLabel(name)}</strong><span>{deterministic ? "Kiểm tra bằng quy tắc" : "LLM chấm"}</span></div>
        <div><strong>{passed}/{total}</strong><span>{score == null ? percent(rate) : `trung bình ${score.toFixed(2)}`}</span></div>
      </div>
      <ProgressBar rate={rate} tone={scoreTone(rate)} label={`${metricLabel(name)}: đạt ${percent(rate)}`} />
      {examples.length > 0 ? <p>{examples[0]}</p> : null}
    </article>
  );
}

export function EvalTab() {
  const [scores, setScores] = useState<EvalScores | null>(null);
  const [reports, setReports] = useState<EvalReports | null>(null);
  const [scoresFailed, setScoresFailed] = useState(false);
  const [reportsFailed, setReportsFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<FailedQuestion | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [scoreResult, reportResult] = await Promise.allSettled([
      api.get<EvalScores>("/admin/eval/scores"),
      api.get<EvalReports>("/admin/eval/reports"),
    ]);

    if (scoreResult.status === "fulfilled") {
      setScores(scoreResult.value);
      setScoresFailed(false);
    } else {
      setScoresFailed(true);
    }
    if (reportResult.status === "fulfilled") {
      setReports(reportResult.value);
      setReportsFailed(false);
    } else {
      setReportsFailed(true);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void load(); }, [load]);

  const failed = scores?.top_failed_questions ?? [];
  const deepArtifact = reports?.deepeval ?? null;
  const deepReport = deepArtifact?.report ?? null;
  const pipelineArtifact = reports?.evaluation ?? null;
  const pipelineReport = pipelineArtifact?.report ?? null;
  // The rule-based gates are the number to act on; a judge sharing a model with the answer
  // can score its own defects 1.00, so the blended rate is only a fallback for old reports.
  const deepGateRate = deepReport?.deterministic_pass_rate ?? deepReport?.pass_rate ?? null;
  const selfGraded = deepReport != null && !deepReport.independent_judge;
  const deepCasesNeedingAttention = Object.entries(deepReport?.per_case ?? {})
    .filter(([, stats]) => stats.pass_rate < 1 || stats.flaky)
    .sort((left, right) => left[1].pass_rate - right[1].pass_rate);
  const failureModes = Object.entries(pipelineReport?.failure_modes ?? {}).sort((a, b) => b[1] - a[1]);

  return (
    <div className="page admin-eval-page">
      <AdminPageHeader
        title="Chất lượng trả lời"
        description="Điểm trên lưu lượng thật, kết quả bộ câu hỏi chuẩn và các kiểm tra bằng quy tắc của pipeline."
        actions={<button className="btn btn-outline" type="button" disabled={loading} onClick={() => void load()}><RefreshIcon size={15} className={loading ? "is-spinning" : ""} /> Làm mới</button>}
      />

      {scoresFailed ? <div className="alert alert-danger">Không tải được điểm đánh giá từ máy chủ.</div> : null}
      {reportsFailed ? <div className="alert alert-danger">Không tải được báo cáo đánh giá.</div> : null}

      <div className="metrics">
        <AdminMetricCard label="Bám sát nguồn" value={percent(scores?.faithfulness_avg ?? null)} hint="Trên câu trả lời thật" tone={scoreTone(scores?.faithfulness_avg ?? null)} tooltip="Điểm trung bình từ Verifier Agent trên các câu trả lời thực tế." />
        <AdminMetricCard label="Độ liên quan" value={percent(scores?.answer_relevancy_avg ?? null)} hint="Trên câu trả lời thật" tone={scoreTone(scores?.answer_relevancy_avg ?? null)} tooltip="Mức độ câu trả lời đáp ứng đúng trọng tâm câu hỏi." />
        <AdminMetricCard label="Đạt bộ câu hỏi chuẩn" value={percent(deepGateRate)} hint={deepReport ? `${deepReport.passed}/${deepReport.runs} lượt đạt toàn bộ` : "Chưa có lần chạy"} tone={scoreTone(deepGateRate)} tooltip="Tỷ lệ vượt qua các gate xác định (Đủ thông tin bắt buộc, Không có nội dung cấm, Kỷ luật gợi ý căn). Đây là con số đáng tin cậy nhất vì không do LLM chấm." />
        <AdminMetricCard label="Đạt kiểm tra pipeline" value={percent(pipelineReport?.pass_rate ?? null)} hint={pipelineReport ? `${pipelineReport.passed}/${pipelineReport.runs} lượt đạt` : "Chưa có lần chạy"} tone={scoreTone(pipelineReport?.pass_rate ?? null)} tooltip="Tỷ lệ trace vượt qua các grader grounding, tool-call, retry và latency." />
      </div>

      <div className="admin-two-column">
        <section className="business-panel">
          <div className="business-panel-head"><div><h2>Điểm trên lưu lượng thật</h2><p>Verifier chấm các câu trả lời đã gửi cho người dùng.</p></div></div>
          <div className="eval-meters">
            <QualityMeter label="Bám sát nguồn" value={scores?.faithfulness_avg ?? null} description="Đo mức độ các khẳng định được hỗ trợ bởi tài liệu truy xuất." />
            <QualityMeter label="Độ liên quan" value={scores?.answer_relevancy_avg ?? null} description="Đo mức độ câu trả lời tập trung đúng nhu cầu của người hỏi." />
          </div>
        </section>

        <section className="business-panel">
          <div className="business-panel-head"><div><h2>Ưu tiên cải thiện</h2><p>Các câu trả lời bị Sale đánh giá chưa đạt.</p></div><span className={`badge ${failed.length ? "badge-danger" : "badge-muted"}`}>{failed.length} câu</span></div>
          {loading && !scores ? <div className="panel-empty">Đang tải điểm đánh giá...</div> : failed.length === 0 ? (
            <div className="panel-empty"><strong>Chưa có câu hỏi thất bại</strong><span>Feedback tiêu cực mới sẽ xuất hiện tại đây.</span></div>
          ) : (
            <div className="eval-failed-list">
              {failed.map((item, index) => (
                <button type="button" key={item.message_id} className={selected?.message_id === item.message_id ? "is-active" : ""} onClick={() => setSelected(item)}>
                  <span>{index + 1}</span><strong>{item.question}</strong><em>{item.feedback_count} báo cáo</em>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>

      <section className="business-panel">
        <div className="business-panel-head">
          <div><h2>Bộ câu hỏi chuẩn (DeepEval)</h2><p>Kết quả chấm bằng quy tắc và bằng LLM trên bộ câu hỏi cố định.</p></div>
          <span className={`badge ${deepReport?.complete ? "badge-success" : "badge-warning"}`}>{deepReport ? (deepReport.complete ? "Hoàn tất" : "Chưa chạy đủ") : "Chưa có báo cáo"}</span>
        </div>
        {!deepReport ? <ArtifactEmpty message={deepArtifact?.message ?? null} /> : (
          <>
            <div className="eval-report-meta">
              <span>{formatGeneratedAt(deepArtifact?.generated_at ?? null)}</span>
              <span>Model trả lời: <strong>{deepReport.answer_model || "-"}</strong></span>
              <span>Model chấm: <strong>{deepReport.judge_model || "-"}</strong></span>
              <span>{deepReport.independent_judge ? "Người chấm độc lập" : "Chấm bằng chính model trả lời"}</span>
            </div>
            {selfGraded ? (
              <div className="alert alert-warning">
                <span>
                Model chấm trùng với model trả lời ({deepReport.answer_model || "-"}), nên điểm LLM bên dưới chỉ đo mức
                tự nhất quán, không phải chất lượng. Model này từng chấm 1.00 cho câu trả lời có lỗi đã xác nhận. Hãy
                căn cứ vào các kiểm tra bằng quy tắc và chạy lại với <code>--judge-model</code> khác để có ý kiến độc lập.
                </span>
              </div>
            ) : null}
            <div className="eval-report-facts">
              <div><span>Câu hỏi chuẩn</span><strong>{deepReport.cases}</strong></div>
              <div><span>Lượt chạy</span><strong>{deepReport.runs}</strong></div>
              <div><span>Đạt theo quy tắc</span><strong className={scoreTone(deepGateRate) === "success" ? "is-success" : "is-danger"}>{percent(deepGateRate)}</strong></div>
              <div><span>Đạt theo LLM {selfGraded ? "(tự chấm)" : ""}</span><strong>{percent(deepReport.judged_pass_rate ?? null)}</strong></div>
              <div><span>Không đạt</span><strong className={deepReport.failed ? "is-danger" : "is-success"}>{deepReport.failed}</strong></div>
            </div>
            <div className="eval-report-columns">
              <div>
                <h3>Từng tiêu chí</h3>
                <div className="eval-report-metric-list">
                  {Object.entries(deepReport.metrics).map(([name, metric]) => <MetricRow key={name} name={name} passed={metric.passed} total={metric.total} score={metric.mean_score} examples={metric.examples} deterministic={deepReport.deterministic_metrics.includes(name)} />)}
                </div>
              </div>
              <div>
                <h3>Câu hỏi cần chú ý</h3>
                {deepCasesNeedingAttention.length === 0 ? <div className="panel-empty">Tất cả câu hỏi đều đạt</div> : (
                  <div className="eval-case-list">
                    {deepCasesNeedingAttention.map(([caseId, stats]) => <div key={caseId}><span>{stats.flaky ? "Chập chờn" : "Không đạt"}</span><strong>{caseId}</strong><em>{stats.passed}/{stats.attempts} đạt, {percent(stats.pass_rate)}</em></div>)}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </section>

      <section className="business-panel">
        <div className="business-panel-head">
          <div><h2>Kiểm tra pipeline</h2><p>Chấm bằng quy tắc trên từng lượt: bám nguồn, truy xuất, tra tồn kho, thử lại và độ trễ.</p></div>
          <span className={`badge ${pipelineReport ? "badge-success" : "badge-muted"}`}>{pipelineReport ? "Đã có báo cáo" : "Chưa có báo cáo"}</span>
        </div>
        {!pipelineReport ? <ArtifactEmpty message={pipelineArtifact?.message ?? null} /> : (
          <>
            <div className="eval-report-meta"><span>{formatGeneratedAt(pipelineArtifact?.generated_at ?? null)}</span><span>{pipelineArtifact?.source === "live_traces" ? "Tổng hợp từ lượt chạy hiện tại" : "Báo cáo chạy riêng"}</span><span>{pipelineReport.retries} lượt phải thử lại</span></div>
            <div className="eval-report-facts eval-report-facts--pipeline">
              <div><span>Lượt đã chấm</span><strong>{pipelineReport.runs}</strong></div>
              <div><span>Tỷ lệ đạt</span><strong>{percent(pipelineReport.pass_rate)}</strong></div>
              <div><span>Độ trễ p50</span><strong>{formatLatency(pipelineReport.latency_ms.p50)}</strong></div>
              <div><span>Độ trễ p95</span><strong>{formatLatency(pipelineReport.latency_ms.p95)}</strong></div>
            </div>
            <div className="eval-report-columns">
              <div>
                <h3>Từng tiêu chí</h3>
                <div className="eval-report-metric-list">
                  {Object.entries(pipelineReport.graders).map(([name, grader]) => <MetricRow key={name} name={name} passed={grader.passed} total={grader.total} examples={grader.examples} deterministic />)}
                </div>
              </div>
              <div>
                <h3>Kiểu lỗi</h3>
                {failureModes.length === 0 ? <div className="panel-empty">Không ghi nhận lỗi</div> : (
                  <div className="eval-failure-mode-list">{failureModes.map(([name, count]) => <div key={name}><span>{name}</span><strong>{count}</strong></div>)}</div>
                )}
                <div className="eval-latency-max"><span>Độ trễ cao nhất</span><strong>{formatLatency(pipelineReport.latency_ms.max)}</strong></div>
              </div>
            </div>
          </>
        )}
      </section>

      {selected ? (
        <aside className="detail-drawer" aria-live="polite">
          <div><div><h3>Câu hỏi #{selected.message_id}</h3><span>Ưu tiên kiểm tra tài liệu và câu trả lời gốc.</span></div><button type="button" onClick={() => setSelected(null)} aria-label="Đóng chi tiết"><XIcon size={17} /></button></div>
          <blockquote>{selected.question}</blockquote>
          <dl><div><dt>Số lượt báo cáo</dt><dd>{selected.feedback_count}</dd></div><div><dt>Hướng xử lý</dt><dd>Kiểm tra nguồn / bổ sung tài liệu</dd></div></dl>
        </aside>
      ) : null}
    </div>
  );
}
