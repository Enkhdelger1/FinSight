import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api';
import { useAuth } from '../auth';
import { useApi, useDataChanged } from '../hooks';
import { money, date, todayIso, number } from '../format';
import ExpenseForm from '../components/ExpenseForm';
import Icon from '../components/Icon';

/** Turn a parse result into an ExpenseForm draft. */
function toDraft(parsed, suggestion, receiptId, baseCurrency) {
  return {
    receiptId,
    amount: parsed.total ?? '',
    currency: parsed.currency || baseCurrency,
    merchant: parsed.merchant || '',
    expenseDate: parsed.date || todayIso(),
    categoryId: suggestion?.categoryId ?? '',
    suggestion,
    tax: parsed.tax || 0,
    items: parsed.items.map((i) => ({ name: i.name, quantity: i.quantity, unitPrice: i.unitPrice, total: i.total })),
  };
}

export default function ScanReceipt() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null); // { receiptId, rawText, parsed, suggestion, ocrConfidence, processingMs }
  const [rawText, setRawText] = useState('');
  const [draftKey, setDraftKey] = useState(0);
  const [saved, setSaved] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [pasteMode, setPasteMode] = useState(false);
  const inputRef = useRef(null);
  const cameraRef = useRef(null);
  const [v, setV] = useState(0);
  useDataChanged(useCallback(() => setV((x) => x + 1), []));
  const history = useApi('/receipts', null, [v]);

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  async function upload(f) {
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setResult(null);
    setSaved(null);
    setError(null);
    setBusy(true);
    const fd = new FormData();
    fd.append('image', f);
    try {
      const r = await api.post('/receipts', fd);
      setResult(r);
      setRawText(r.rawText);
      setDraftKey((k) => k + 1);
      setV((x) => x + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function reparse() {
    setBusy(true);
    try {
      const r = await api.post('/receipts/parse-text', { text: rawText });
      setResult((prev) => ({ ...(prev || {}), ...r, rawText }));
      setDraftKey((k) => k + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setFile(null); setPreview(null); setResult(null); setSaved(null); setError(null); setRawText(''); setPasteMode(false);
  }

  const onDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) upload(f);
  };

  const parsed = result?.parsed;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>{t('scan.title')}</h1>
          <p className="muted">{t('scan.subtitle')}</p>
        </div>
        {(file || result) && <button type="button" className="btn btn-ghost" onClick={reset}><Icon name="scan" /> {t('scan.another')}</button>}
      </div>

      {saved && (
        <div className="alert alert-success" role="status">
          <Icon name="check" /> {t('scan.savedMsg')} <Link to="/expenses">{t('nav.expenses')} →</Link>
          {saved.alerts.length > 0 && <div className="mt-1"><Icon name="warning" size={14} /> {saved.alerts.join(' ')}</div>}
        </div>
      )}
      {error && <p className="alert alert-error">{error}</p>}

      {!file && !result && (
        <>
          <div
            className={`dropzone ${dragging ? 'dragging' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            onClick={() => inputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && inputRef.current?.click()}
          >
            <Icon name="upload" size={36} />
            <strong>{t('scan.drop')}</strong>
            <span className="muted">{t('scan.formats')}</span>
            <div className="dropzone-actions" onClick={(e) => e.stopPropagation()}>
              <button type="button" className="btn btn-ghost" onClick={() => cameraRef.current?.click()}><Icon name="camera" /> {t('scan.camera')}</button>
            </div>
            <input ref={inputRef} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
            <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => upload(e.target.files?.[0])} />
          </div>

          <div className="card">
            <button type="button" className="link-btn" onClick={() => setPasteMode((p) => !p)}>{t('scan.pasteText')}</button>
            {pasteMode && (
              <div className="paste-box">
                <textarea rows={8} value={rawText} onChange={(e) => setRawText(e.target.value)} placeholder={'STORE NAME\n2026-03-14\nMilk   2.49\nBread  3.10\nTOTAL  5.59'} />
                <button type="button" className="btn btn-primary" disabled={!rawText.trim() || busy} onClick={reparse}>{t('scan.parseText')}</button>
              </div>
            )}
          </div>
        </>
      )}

      {(file || result) && !saved && (
        <div className="scan-grid">
          <div className="card scan-image">
            {preview ? <img src={preview} alt="" /> : <div className="receipt-text-preview"><pre>{rawText}</pre></div>}
            {busy && (
              <div className="scan-overlay">
                <div className="scan-line" />
                <div className="spinner" />
                <strong>{t('scan.processing')}</strong>
                <small>{t('scan.processingHint')}</small>
              </div>
            )}
          </div>

          {parsed && (
            <div className="scan-result">
              <div className="card">
                <div className="scan-stats">
                  <div><span className="stat-label">{t('scan.confidence')}</span><strong>{Math.round(parsed.confidence * 100)}%</strong></div>
                  {result.ocrConfidence != null && <div><span className="stat-label">{t('scan.ocrConfidence')}</span><strong>{result.ocrConfidence}%</strong></div>}
                  {result.processingMs != null && <div><span className="stat-label">{t('scan.time')}</span><strong>{number(result.processingMs / 1000, 1)} s</strong></div>}
                </div>
                {parsed.warnings.length > 0 && (
                  <ul className="warning-list">
                    {parsed.warnings.map((w) => <li key={w}><Icon name="warning" size={14} /> {t(`scan.warnings.${w}`)}</li>)}
                  </ul>
                )}
              </div>
              <div className="card">
                <h3 className="card-title">{t('scan.review')}</h3>
                <ExpenseForm
                  key={draftKey}
                  initial={toDraft(parsed, result.suggestion, result.receiptId, user.base_currency)}
                  submitLabel={t('scan.saveExpense')}
                  onSaved={(expense, alerts) => setSaved({ expense, alerts })}
                />
              </div>
              <details className="card">
                <summary>{t('scan.rawText')}</summary>
                <p className="muted small">{t('scan.editHint')}</p>
                <textarea className="mono" rows={12} value={rawText} onChange={(e) => setRawText(e.target.value)} />
                <button type="button" className="btn btn-ghost" onClick={reparse} disabled={busy}>{t('scan.reparse')}</button>
              </details>
            </div>
          )}
        </div>
      )}

      <div className="card">
        <h3 className="card-title">{t('scan.history')}</h3>
        {history.data?.length === 0 && <p className="muted">{t('scan.noHistory')}</p>}
        {history.data?.length > 0 && (
          <div className="table-scroll">
            <table className="table compact">
              <thead><tr><th>{t('common.date')}</th><th>{t('expenses.merchant')}</th><th className="num">{t('common.total')}</th><th>OCR</th><th /></tr></thead>
              <tbody>
                {history.data.slice(0, 10).map((r) => (
                  <tr key={r.id}>
                    <td className="nowrap">{date(r.created_at)}</td>
                    <td>{r.merchant || r.original_name}</td>
                    <td className="num">{r.total != null ? money(r.total, r.currency || user.base_currency) : '—'}</td>
                    <td>{r.ocr_confidence != null ? `${Math.round(r.ocr_confidence)}%` : '—'}</td>
                    <td><span className={`tag tag-${r.expense_id ? 'ok' : r.status === 'failed' ? 'critical' : 'neutral'}`}>{t(`scan.status.${r.expense_id ? 'saved' : r.status === 'failed' ? 'failed' : 'processed'}`)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
