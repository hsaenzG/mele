import { useEffect, useMemo, useState } from "react";
import {
  api,
  type ChartValidationResult,
  type SongChart,
  type ValidationIssue,
} from "./api";
import { Fretboard } from "./Fretboard";
import { SongStaff } from "./SongStaff";
import { flattenTimedChords } from "./songTiming";

type Props = {
  chart: SongChart;
  onBack: () => void;
  onConfirmed: (chart: SongChart) => void;
};

export function ChartReviewView({ chart: initial, onBack, onConfirmed }: Props) {
  const [chart, setChart] = useState(initial);
  const [report, setReport] = useState<ChartValidationResult | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const sequence = useMemo(() => flattenTimedChords(chart), [chart]);
  const bpm = chart.tempo_bpm || 60;

  async function runValidate(useLlm = true) {
    setBusy(true);
    setError(null);
    try {
      const result = await api.validateSong(chart.id, useLlm);
      setReport(result);
      if (result.chart) setChart(result.chart);
    } catch (err) {
      setError(String((err as Error).message ?? err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void runValidate(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- validate once when opening review
  }, [chart.id]);

  async function confirm(force = false) {
    setBusy(true);
    setError(null);
    try {
      const confirmed = await api.confirmSong(chart.id, force);
      onConfirmed(confirmed);
    } catch (err) {
      setError(String((err as Error).message ?? err));
      setBusy(false);
    }
  }

  const status = report?.status ?? "pending";
  const canPractice = report?.can_practice ?? false;
  const issues = report?.issues ?? [];

  return (
    <main className="review">
      <header className="review-toolbar">
        <button type="button" className="back" onClick={onBack} disabled={busy}>
          ← Volver
        </button>
        <div className="review-title">
          <h2>Validar partitura</h2>
          <p>
            {chart.title} · {chart.artist}
            {chart.key ? ` · tono ${chart.key}` : ""} · {bpm} BPM
          </p>
        </div>
        <div className="review-actions">
          <button type="button" className="linkish" onClick={() => void runValidate(true)} disabled={busy}>
            {busy ? "Validando…" : "Revalidar"}
          </button>
          {canPractice && (
            <button type="button" className="play-song" onClick={() => void confirm(false)} disabled={busy}>
              Confirmar y practicar
            </button>
          )}
          {!canPractice && status === "failed" && (
            <button type="button" className="danger" disabled title="Hay errores que bloquean la práctica">
              Corregir errores primero
            </button>
          )}
        </div>
      </header>

      {error && <div className="banner error">{error}</div>}

      <section className={`review-status status-${status}`} aria-live="polite">
        <h3>
          {status === "passed" && "Partitura OK"}
          {status === "passed_with_warnings" && "OK con avisos"}
          {status === "failed" && "Hay errores"}
          {status === "pending" && "Validando…"}
        </h3>
        <p>{report?.summary ?? "Revisando estructura, diagramas y plausibilidad musical…"}</p>
        {report?.llm_reviewed && <p className="muted">Incluye revisión musical con Ollama.</p>}
      </section>

      <div className="review-grid">
        <section className="review-panel">
          <h3>Hallazgos</h3>
          {busy && !report ? (
            <p className="muted">Ejecutando validación…</p>
          ) : issues.length === 0 ? (
            <p className="muted">Sin hallazgos. La partitura y los acordes se ven coherentes.</p>
          ) : (
            <ul className="review-issues">
              {issues.map((issue, i) => (
                <IssueRow key={`${issue.code}-${i}`} issue={issue} />
              ))}
            </ul>
          )}
          {chart.warnings && chart.warnings.length > 0 && (
            <div className="review-chart-warnings">
              <h4>Avisos del chart</h4>
              <ul>
                {chart.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="review-panel">
          <h3>Vocabulario de acordes</h3>
          <div className="review-shapes">
            {(chart.chord_vocabulary.length
              ? chart.chord_vocabulary
              : Object.keys(chart.shapes)
            ).map((chord) => {
              const shape = chart.shapes[chord] ?? { frets: [0, 0, 0, 0], fingers: [] };
              return (
                <div key={chord} className="review-shape-card">
                  <Fretboard
                    chord={chord}
                    shape={shape}
                    size="100%"
                    instrument={chart.instrument}
                  />
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <section className="review-panel review-staff">
        <SongStaff sequence={sequence} activeIndex={0} bpm={bpm} title={chart.title} />
      </section>
    </main>
  );
}

function IssueRow({ issue }: { issue: ValidationIssue }) {
  const label =
    issue.severity === "error" ? "Error" : issue.severity === "warning" ? "Aviso" : "Nota";
  return (
    <li className={`issue issue-${issue.severity}`}>
      <span className="issue-sev">{label}</span>
      <span className="issue-msg">{issue.message}</span>
    </li>
  );
}
