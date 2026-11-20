import {
  MAX_BATCH_FILES,
  UPLOAD_ACCEPT,
  estimatePrice,
  formatInrMinor,
  isApiError,
  isMergeableKind,
  type ColorMode,
  type PublicQrInfoResponse,
  type UploadKind
} from "@tap2print/shared";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  CloudUpload,
  FileText,
  IndianRupee,
  QrCode,
  Sparkles
} from "lucide-react";
import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent
} from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { InlineNotice, LoadingState } from "@/components/StateViews";
import { PriceSummary } from "@/components/PriceSummary";
import { api } from "@/lib/api";
import { newBatchId, saveBatch, type BatchJob } from "@/lib/batch";
import { formatDateTime } from "@/lib/format";
import { newIdempotencyKey } from "@/lib/idempotency";
import { uploadToPresignedUrl } from "@/lib/pdf";
import { savePickupCode } from "@/lib/pickup";
import {
  UploadFileError,
  buildCombinedParts,
  buildUploadPart,
  newUploadId,
  prepareUpload,
  type PreparedUpload,
  type UploadErrorCode
} from "@/lib/uploads";

type Stage = "idle" | "preparing" | "uploading" | "completing";
type Mode = "combine" | "separate";
type RowStatus = "reading" | "ready" | "error" | "uploading" | "done" | "failed";

interface OptionsState {
  copies: string;
  color: ColorMode;
  paperSize: string;
  duplex: boolean;
  pageRange: string;
  schedule: string;
  label: string;
}

interface UploadRow {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
  status: RowStatus;
  prepared: PreparedUpload | null;
  errorCode: UploadErrorCode | null;
  errorMessage: string | null;
}

export function ShopQrPage() {
  const { token = "" } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const infoQuery = useQuery({
    queryKey: ["public-qr", token],
    queryFn: () => api.publicApi.qrInfo(token),
    enabled: token.length > 0,
    retry: false
  });

  if (infoQuery.isPending) {
    return (
      <main className="page page--centered">
        <LoadingState />
      </main>
    );
  }
  if (infoQuery.isError) {
    const notFound = isApiError(infoQuery.error) && infoQuery.error.status === 404;
    return (
      <main className="page page--narrow">
        <div className="state state--error" role="alert">
          <span className="state__icon" aria-hidden="true">
            <QrCode size={22} strokeWidth={1.9} />
          </span>
          <h1>{notFound ? t("qr.expiredTitle") : t("qr.notFoundTitle")}</h1>
          <p>{notFound ? t("qr.expiredBody") : t("qr.notFoundBody")}</p>
        </div>
      </main>
    );
  }

  return (
    <UploadView
      info={infoQuery.data}
      token={token}
      onUploaded={(trackingToken, pickupCode) => {
        savePickupCode(trackingToken, pickupCode);
        navigate(`/track/${trackingToken}`, { state: { justUploaded: true } });
      }}
    />
  );
}

function UploadView({
  info,
  token,
  onUploaded
}: {
  info: PublicQrInfoResponse;
  token: string;
  onUploaded: (trackingToken: string, pickupCode: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [rows, setRows] = useState<UploadRow[]>([]);
  const [mode, setMode] = useState<Mode>("combine");
  const [stage, setStage] = useState<Stage>("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [batch, setBatch] = useState<BatchJob[] | null>(null);
  const [options, setOptions] = useState<OptionsState>({
    copies: "1",
    color: "BW",
    paperSize: info.paperSizes[0] ?? "A4",
    duplex: false,
    pageRange: "",
    schedule: "",
    label: ""
  });
  const idempotency = useRef<string | null>(null);

  const copies = Number(options.copies);
  const ready = rows.flatMap((row) =>
    row.status === "ready" && row.prepared ? [row.prepared] : []
  );
  const reading = rows.some((row) => row.status === "reading");
  const hasRowErrors = rows.some((row) => row.status === "error");
  const canCombine = ready.length > 0 && ready.every((item) => isMergeableKind(item.kind));
  const hasNonMergeable = ready.some((item) => !isMergeableKind(item.kind));
  const totalPages = ready.reduce((sum, item) => sum + (item.pageCount ?? 0), 0);
  const unknownPages = ready.some((item) => item.pageCount === null);
  const activeMode: Mode = hasNonMergeable ? "separate" : mode;
  const combineEstimate =
    activeMode === "combine" && canCombine && !unknownPages
      ? safeEstimate(info, totalPages, options, copies)
      : null;
  const separateEstimate =
    activeMode === "separate" ? separateTotal(info, ready, options, copies) : null;
  const busy = stage !== "idle";

  function patchRow(id: string, patch: Partial<UploadRow>) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row))
    );
  }

  function uploadError(caught: unknown): string {
    if (caught instanceof UploadFileError) {
      return t(`upload.fileError.${caught.code}`);
    }
    if (isApiError(caught) && (caught.status === 400 || caught.status === 409)) {
      return caught.message;
    }
    if (isApiError(caught) && (caught.status === 404 || caught.status === 410)) {
      return t("qr.expiredBody");
    }
    if (caught instanceof Error && caught.message.includes("Upload failed")) {
      return t("upload.uploadFailed");
    }
    return t("upload.completeFailed");
  }

  function addFiles(files: File[]) {
    if (files.length === 0) {
      return;
    }
    setError(null);
    setBatch(null);
    idempotency.current = null;
    const room = Math.max(0, MAX_BATCH_FILES - rows.length);
    if (files.length > room) {
      setError(t("upload.tooManyFiles", { max: MAX_BATCH_FILES }));
    }
    const accepted = files.slice(0, room);
    const created = accepted.map<UploadRow>((file) => ({
      id: newUploadId(),
      file,
      name: file.name || t("upload.unnamedFile"),
      sizeBytes: file.size,
      status: "reading",
      prepared: null,
      errorCode: null,
      errorMessage: null
    }));
    if (created.length === 0) {
      return;
    }
    setRows((current) => [...current, ...created]);
    for (const row of created) {
      void prepareUpload(row.file, info.maxFileSizeMb)
        .then((prepared) => {
          patchRow(row.id, { status: "ready", prepared });
        })
        .catch((caught) => {
          const code = caught instanceof UploadFileError ? caught.code : "unreadable";
          patchRow(row.id, {
            status: "error",
            errorCode: code,
            errorMessage: caught instanceof Error ? caught.message : null
          });
        });
    }
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    addFiles(selected);
    event.target.value = "";
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (busy) {
      return;
    }
    addFiles(Array.from(event.dataTransfer.files ?? []));
  }

  function removeRow(id: string) {
    idempotency.current = null;
    setRows((current) => current.filter((row) => row.id !== id));
  }

  function moveRow(id: string, direction: -1 | 1) {
    idempotency.current = null;
    setRows((current) => {
      const index = current.findIndex((row) => row.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) {
        return current;
      }
      const next = [...current];
      const [row] = next.splice(index, 1);
      if (!row) {
        return current;
      }
      next.splice(target, 0, row);
      return next;
    });
  }

  function setOption<K extends keyof OptionsState>(key: K, value: OptionsState[K]) {
    idempotency.current = null;
    setOptions((current) => ({ ...current, [key]: value }));
  }

  function baseOptions() {
    return {
      copies,
      color: options.color,
      paperSize: options.paperSize,
      duplex: options.duplex,
      ...(options.pageRange.trim() ? { pageRange: options.pageRange.trim() } : {})
    };
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setBatch(null);
    if (reading) {
      setError(t("upload.stillReading"));
      return;
    }
    if (hasRowErrors) {
      setError(t("upload.fixErrors"));
      return;
    }
    if (ready.length === 0) {
      setError(t("upload.chooseFilesError"));
      return;
    }
    if (!Number.isInteger(copies) || copies < 1 || copies > 100) {
      setError(t("upload.priceError"));
      return;
    }
    const neededUploads = activeMode === "combine" ? 1 : ready.length;
    if (info.remainingUploads < neededUploads) {
      setError(t("upload.sessionLimit", { remaining: info.remainingUploads }));
      return;
    }
    const scheduledFor = scheduleToIso(options.schedule);
    if (scheduledFor === null) {
      setError(t("upload.scheduleHint"));
      return;
    }
    const label = options.label.trim();

    if (activeMode === "combine") {
      if (!canCombine) {
        setError(t("upload.modeDocsOnlySeparate"));
        return;
      }
      if (!combineEstimate && !unknownPages) {
        setError(t("upload.invalidRange"));
        return;
      }
      try {
        setStage("preparing");
        const parts = await buildCombinedParts(ready);
        if (!unknownPages && totalPages > info.maxPagesPerJob) {
          setStage("idle");
          setError(
            t("upload.tooManyPages", {
              count: totalPages,
              max: info.maxPagesPerJob
            })
          );
          return;
        }
        const totalBytes = parts.reduce((sum, part) => sum + part.bytes.byteLength, 0);
        if (totalBytes > info.maxFileSizeMb * 1024 * 1024) {
          setStage("idle");
          setError(t("upload.combineTooLarge", { size: info.maxFileSizeMb }));
          return;
        }
        if (!idempotency.current) {
          idempotency.current = newIdempotencyKey();
        }
        const key = idempotency.current;
        const single = parts.length === 1 ? parts[0] : null;
        const shared = {
          options: baseOptions(),
          ...(scheduledFor ? { scheduledFor } : {}),
          ...(label ? { customerLabel: label } : {})
        };
        const created = single
          ? await api.publicApi.createUpload(
              token,
              {
                filename: single.filename,
                contentType: single.contentType,
                sizeBytes: single.bytes.byteLength,
                ...shared
              },
              key
            )
          : await api.publicApi.createUpload(
              token,
              {
                filename: mergedFilename(ready),
                contentType: "application/pdf",
                sizeBytes: totalBytes,
                ...shared,
                parts: parts.map((part) => ({
                  filename: part.filename,
                  contentType: part.contentType,
                  sizeBytes: part.bytes.byteLength
                }))
              },
              key
            );
        setStage("uploading");
        setProgress(0);
        if (single) {
          await uploadToPresignedUrl(
            created.uploadUrl,
            single.bytes,
            single.contentType,
            (update) => setProgress(update.percent)
          );
        } else {
          const uploads = created.uploads ?? [];
          if (uploads.length !== parts.length) {
            throw new Error("Upload URLs were not returned");
          }
          for (let index = 0; index < parts.length; index += 1) {
            const part = parts[index];
            const upload = uploads.find((entry) => entry.index === index) ?? uploads[index];
            if (!part || !upload) {
              throw new Error("Upload URL missing");
            }
            await uploadToPresignedUrl(
              upload.uploadUrl,
              part.bytes,
              part.contentType,
              (update) =>
                setProgress(
                  Math.round(((index + update.percent / 100) / parts.length) * 100)
                )
            );
          }
        }
        setStage("completing");
        const completed = await api.publicApi.completeUpload(
          created.jobId,
          created.uploadToken
        );
        onUploaded(completed.trackingToken, completed.pickupCode);
      } catch (caught) {
        setStage("idle");
        setError(uploadError(caught));
      }
      return;
    }

    for (const item of ready) {
      if (item.pageCount !== null && item.pageCount > info.maxPagesPerJob) {
        setError(
          t("upload.tooManyPages", {
            count: item.pageCount,
            max: info.maxPagesPerJob
          })
        );
        return;
      }
      if (safeEstimate(info, item.pageCount ?? 0, options, copies) === null &&
          item.pageCount !== null &&
          options.pageRange.trim()) {
        setError(t("upload.invalidRange"));
        return;
      }
    }

    const jobs: BatchJob[] = [];
    setStage("preparing");
    for (let index = 0; index < ready.length; index += 1) {
      const item = ready[index];
      if (!item) {
        continue;
      }
      patchRow(item.id, { status: "uploading" });
      try {
        const payload = await buildUploadPart(item);
        setStage("uploading");
        setProgress(Math.round((index / ready.length) * 100));
        const created = await api.publicApi.createUpload(
          token,
          {
            filename: payload.filename,
            contentType: payload.contentType,
            sizeBytes: payload.bytes.byteLength,
            options: baseOptions(),
            ...(scheduledFor ? { scheduledFor } : {}),
            ...(label ? { customerLabel: label } : {})
          },
          newIdempotencyKey()
        );
        await uploadToPresignedUrl(
          created.uploadUrl,
          payload.bytes,
          payload.contentType,
          (update) =>
            setProgress(
              Math.round(((index + update.percent / 100) / ready.length) * 100)
            )
        );
        setStage("completing");
        const completed = await api.publicApi.completeUpload(
          created.jobId,
          created.uploadToken
        );
        jobs.push({
          trackingToken: completed.trackingToken,
          pickupCode: completed.pickupCode,
          name: item.name,
          pageCount: item.pageCount
        });
        savePickupCode(completed.trackingToken, completed.pickupCode);
        patchRow(item.id, { status: "done" });
      } catch (caught) {
        patchRow(item.id, {
          status: "failed",
          errorMessage: uploadError(caught)
        });
        setError(uploadError(caught));
        break;
      }
    }
    setStage("idle");
    setProgress(0);
    if (jobs.length > 0 && jobs.length === ready.length && ready.length === 1) {
      const only = jobs[0];
      if (only) {
        onUploaded(only.trackingToken, only.pickupCode);
      }
      return;
    }
    if (jobs.length > 0) {
      const batchId = newBatchId();
      saveBatch(batchId, jobs);
      setBatch(jobs);
    }
  }

  function renderRowStatus(row: UploadRow) {
    if (row.status === "reading") {
      return t("upload.itemReading");
    }
    if (row.status === "error") {
      return row.errorCode
        ? t(`upload.fileError.${row.errorCode}`)
        : t("upload.fileError.unreadable");
    }
    if (row.status === "uploading") {
      return t("upload.itemUploading");
    }
    if (row.status === "done") {
      return t("upload.itemDone");
    }
    if (row.status === "failed") {
      return row.errorMessage ?? t("upload.itemFailed");
    }
    const prepared = row.prepared;
    if (!prepared) {
      return t("upload.itemReading");
    }
    if (prepared.pageCount === null) {
      return t("upload.pagesPending");
    }
    const prefix = prepared.pageCountEstimated ? "~" : "";
    return `${prefix}${prepared.pageCount} ${t("upload.pages")}`;
  }

  function kindLabel(kind: UploadKind | undefined) {
    switch (kind) {
      case "pdf":
        return t("upload.kindPdf");
      case "image":
        return t("upload.kindImage");
      case "text":
        return t("upload.kindText");
      case "docx":
        return t("upload.kindDocx");
      case "legacy-doc":
        return t("upload.kindDoc");
      case "odt":
        return t("upload.kindOdt");
      case "rtf":
        return t("upload.kindRtf");
      case "pptx":
        return t("upload.kindPptx");
      case "xlsx":
        return t("upload.kindXlsx");
      default:
        return t("common.unknown");
    }
  }

  const submitLabel =
    stage === "uploading"
      ? t("upload.uploading")
      : stage === "completing"
        ? t("upload.completing")
        : stage === "preparing"
          ? t("upload.preparing")
          : activeMode === "separate" && ready.length > 1
            ? t("upload.submitBatch", { count: ready.length })
            : t("upload.submit");

  return (
    <main className="page page--narrow upload-page">
      <header className="page-heading">
        <div className="page-heading__main">
          <span className="page-heading__icon" aria-hidden="true">
            <CloudUpload size={22} strokeWidth={1.9} />
          </span>
          <div>
            <p className="eyebrow">{info.shopName}</p>
            <h1>{t("qr.verifyTitle", { shop: info.shopName })}</h1>
            <p className="muted">{t("qr.verifySubtitle")}</p>
          </div>
        </div>
        <span className="live-dot live-dot--open upload-page__session" role="status">
          <span aria-hidden="true" />
          {t("qr.sessionExpires")} {formatDateTime(info.expiresAt, i18n.language)}
        </span>
      </header>

      <section className="card card--rate-strip" aria-label={t("qr.ratesTitle")}>
        <div className="card__heading">
          <span className="card__icon" aria-hidden="true">
            <IndianRupee size={18} />
          </span>
          <h2>{t("qr.ratesTitle")}</h2>
        </div>
        <dl className="definition-list">
          <div>
            <dt>{t("qr.bwRate")}</dt>
            <dd>{formatInrMinor(info.pricePerPageBwMinor)} <span className="muted">{t("qr.perPage")}</span></dd>
          </div>
          <div>
            <dt>{t("qr.colorRate")}</dt>
            <dd>{formatInrMinor(info.pricePerPageColorMinor)} <span className="muted">{t("qr.perPage")}</span></dd>
          </div>
          <div>
            <dt>{t("qr.maxFile")}</dt>
            <dd>{info.maxFileSizeMb} MB</dd>
          </div>
          <div>
            <dt>{t("qr.maxPages")}</dt>
            <dd>{info.maxPagesPerJob}</dd>
          </div>
        </dl>
      </section>

      {error ? <InlineNotice tone="error">{error}</InlineNotice> : null}

      {batch ? (
        <section className="card batch-card" aria-label={t("upload.batchTitle")}>
          <div className="card__heading">
            <span className="card__icon card__icon--success" aria-hidden="true">
              <Sparkles size={18} />
            </span>
            <div>
              <h2>{t("upload.batchTitle")}</h2>
              <p className="muted">{t("upload.batchSubtitle")}</p>
            </div>
          </div>
          <ul className="batch-list">
            {batch.map((job) => (
              <li key={job.trackingToken} className="batch-list__item">
                <div>
                  <Link to={`/track/${job.trackingToken}`}>
                    {job.name}
                  </Link>
                  <p className="muted">
                    {job.pageCount === null
                      ? t("upload.pagesPending")
                      : `${job.pageCount} ${t("upload.pages")}`}
                  </p>
                </div>
                <div className="batch-list__code">
                  <span className="muted">{t("upload.batchCode")}</span>
                  <strong className="pickup-code" data-testid="batch-pickup-code">
                    {job.pickupCode}
                  </strong>
                </div>
              </li>
            ))}
          </ul>
          <p className="muted">{t("upload.batchCodeHint")}</p>
          <Link className="btn btn--primary" to={`/track/${batch[0]?.trackingToken ?? ""}`}>
            {t("upload.batchOpen")}
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </section>
      ) : (
        <form className="form upload-form" onSubmit={(event) => void onSubmit(event)}>
          <div
            className={`dropzone${dragging ? " dropzone--active" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              if (!busy) {
                setDragging(true);
              }
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <span className="dropzone__icon" aria-hidden="true">
              <CloudUpload size={26} strokeWidth={1.8} />
            </span>
            <label htmlFor="pdf-input" className="btn btn--primary">
              <FileText size={16} aria-hidden="true" />
              {rows.length > 0 ? t("upload.addFiles") : t("upload.chooseFiles")}
            </label>
            <input
              id="pdf-input"
              className="dropzone__input"
              type="file"
              multiple
              accept={UPLOAD_ACCEPT}
              onChange={onFileChange}
              disabled={busy}
            />
            <small className="muted dropzone__hint">
              {t("upload.dropHint")}
            </small>
            <small className="muted dropzone__hint">
              {t("upload.filesHint", {
                size: info.maxFileSizeMb,
                pages: info.maxPagesPerJob,
                max: MAX_BATCH_FILES
              })}
            </small>
          </div>

          {rows.length > 0 ? (
            <>
              <p className="muted">
                {t("upload.remainingUploads", {
                  remaining: info.remainingUploads,
                  max: info.maxUploads
                })}
              </p>
              <ul className="upload-list" aria-label={t("upload.selectedFiles")}>
                {rows.map((row, index) => (
                  <li key={row.id} className={`upload-list__item upload-list__item--${row.status}`}>
                    <div className="upload-list__main">
                      <p>
                        <strong>{row.name}</strong>
                      </p>
                      <p className="muted">
                        {kindLabel(row.prepared?.kind)} · {renderRowStatus(row)}
                      </p>
                    </div>
                    <div className="upload-list__actions">
                      <button
                        type="button"
                        className="btn btn--ghost btn--small"
                        onClick={() => moveRow(row.id, -1)}
                        disabled={busy || index === 0}
                        aria-label={t("upload.moveUp")}
                      >
                        {t("upload.moveUp")}
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--small"
                        onClick={() => moveRow(row.id, 1)}
                        disabled={busy || index === rows.length - 1}
                        aria-label={t("upload.moveDown")}
                      >
                        {t("upload.moveDown")}
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost btn--small"
                        onClick={() => removeRow(row.id)}
                        disabled={busy}
                        aria-label={t("upload.removeFile")}
                      >
                        {t("upload.removeFile")}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="card card--soft">
                <div className="row-between">
                  <span className="muted">{t("upload.totalPages")}</span>
                  <strong data-testid="total-pages">
                    {totalPages}
                    {unknownPages ? "+" : ""}
                  </strong>
                </div>
                {unknownPages ? (
                  <p className="muted">{t("upload.pagesPendingNote")}</p>
                ) : null}
              </div>

              <fieldset className="field field--group">
                <legend>{t("upload.modeTitle")}</legend>
                <label className="checkbox">
                  <input
                    type="radio"
                    name="upload-mode"
                    value="combine"
                    checked={activeMode === "combine"}
                    onChange={() => {
                      idempotency.current = null;
                      setMode("combine");
                    }}
                    disabled={busy || !canCombine}
                  />
                  <span>
                    {t("upload.modeCombine")}{" "}
                    <span className="muted">— {t("upload.modeCombineHint")}</span>
                  </span>
                </label>
                <label className="checkbox">
                  <input
                    type="radio"
                    name="upload-mode"
                    value="separate"
                    checked={activeMode === "separate"}
                    onChange={() => {
                      idempotency.current = null;
                      setMode("separate");
                    }}
                    disabled={busy}
                  />
                  <span>
                    {t("upload.modeSeparate")}{" "}
                    <span className="muted">— {t("upload.modeSeparateHint")}</span>
                  </span>
                </label>
                {hasNonMergeable ? (
                  <p className="muted">{t("upload.modeDocsOnlySeparate")}</p>
                ) : null}
              </fieldset>

              <div className="form form--grid">
                <div className="field">
                  <label htmlFor="copies">{t("upload.copies")}</label>
                  <input
                    id="copies"
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={options.copies}
                    onChange={(event) => setOption("copies", event.target.value)}
                    disabled={busy}
                  />
                </div>
                <div className="field">
                  <label htmlFor="color">{t("upload.color")}</label>
                  <select
                    id="color"
                    value={options.color}
                    onChange={(event) => setOption("color", event.target.value === "COLOR" ? "COLOR" : "BW")}
                    disabled={busy}
                  >
                    <option value="BW">{t("upload.bw")}</option>
                    <option value="COLOR">{t("upload.colorMode")}</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="paper-size">{t("upload.paperSize")}</label>
                  <select
                    id="paper-size"
                    value={options.paperSize}
                    onChange={(event) => setOption("paperSize", event.target.value)}
                    disabled={busy}
                  >
                    {(info.paperSizes.length > 0 ? info.paperSizes : ["A4"]).map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="page-range">
                    {t("upload.pageRange")} <span className="muted">({t("common.optional")})</span>
                  </label>
                  <input
                    id="page-range"
                    inputMode="numeric"
                    placeholder="1-3,5"
                    value={options.pageRange}
                    onChange={(event) => setOption("pageRange", event.target.value)}
                    disabled={busy}
                    aria-describedby="page-range-hint"
                  />
                  <small id="page-range-hint" className="muted">
                    {t("upload.pageRangeHint")}
                  </small>
                </div>
              </div>

              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={options.duplex}
                  onChange={(event) => setOption("duplex", event.target.checked)}
                  disabled={busy}
                />
                <span>
                  {t("upload.duplex")} <span className="muted">— {t("upload.duplexHint")}</span>
                </span>
              </label>

              <div className="form form--grid">
                <div className="field">
                  <label htmlFor="schedule">
                    {t("upload.schedule")} <span className="muted">({t("common.optional")})</span>
                  </label>
                  <input
                    id="schedule"
                    type="datetime-local"
                    value={options.schedule}
                    onChange={(event) => setOption("schedule", event.target.value)}
                    disabled={busy}
                    aria-describedby="schedule-hint"
                  />
                  <small id="schedule-hint" className="muted">
                    {t("upload.scheduleHint")}
                  </small>
                </div>
                <div className="field">
                  <label htmlFor="customer-label">
                    {t("upload.label")} <span className="muted">({t("common.optional")})</span>
                  </label>
                  <input
                    id="customer-label"
                    maxLength={60}
                    value={options.label}
                    onChange={(event) => setOption("label", event.target.value)}
                    disabled={busy}
                    aria-describedby="customer-label-hint"
                  />
                  <small id="customer-label-hint" className="muted">
                    {t("upload.labelHint")}
                  </small>
                </div>
              </div>

              {options.duplex ? <p className="muted">{t("upload.duplexEstimateNote")}</p> : null}

              {activeMode === "combine" ? (
                combineEstimate ? (
                  <PriceSummary
                    input={{
                      pageCount: totalPages,
                      copies,
                      color: options.color,
                      duplex: options.duplex,
                      pageRange: options.pageRange,
                      pricePerPageBwMinor: info.pricePerPageBwMinor,
                      pricePerPageColorMinor: info.pricePerPageColorMinor,
                      duplexDiscountPercent: 0
                    }}
                  />
                ) : unknownPages ? (
                  <p className="muted">{t("upload.estimatePending")}</p>
                ) : (
                  <p className="muted">{t("upload.invalidRange")}</p>
                )
              ) : (
                <div className="price-summary" aria-live="polite">
                  <div className="price-summary__row">
                    <span>{t("upload.estimateTitle")}</span>
                    <strong data-testid="price-total">
                      {separateEstimate === null
                        ? t("upload.estimatePending")
                        : formatInrMinor(separateEstimate)}
                    </strong>
                  </div>
                  <p className="muted">{t("upload.estimateSeparateHint")}</p>
                </div>
              )}

              {stage === "uploading" || stage === "completing" ? (
                <div
                  className="progress"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                >
                  <div className="progress__bar" style={{ width: `${progress}%` }} />
                  <span className="progress__label">
                    {stage === "completing"
                      ? t("upload.completing")
                      : `${t("upload.uploading")} ${progress}%`}
                  </span>
                </div>
              ) : null}

              <button className="btn btn--primary" type="submit" disabled={busy || reading}>
                {submitLabel}
              </button>
            </>
          ) : null}
        </form>
      )}
    </main>
  );
}

function safeEstimate(
  info: PublicQrInfoResponse,
  pageCount: number,
  options: OptionsState,
  copies: number
) {
  if (pageCount < 1 || !Number.isInteger(copies) || copies < 1) {
    return null;
  }
  try {
    return estimatePrice({
      pageCount,
      copies,
      color: options.color,
      duplex: options.duplex,
      pageRange: options.pageRange,
      pricePerPageBwMinor: info.pricePerPageBwMinor,
      pricePerPageColorMinor: info.pricePerPageColorMinor,
      duplexDiscountPercent: 0
    });
  } catch {
    return null;
  }
}

function scheduleToIso(value: string): string | undefined | null {
  if (!value) {
    return undefined;
  }
  const when = new Date(value);
  if (Number.isNaN(when.getTime()) || when.getTime() <= Date.now()) {
    return null;
  }
  return when.toISOString();
}

function separateTotal(
  info: PublicQrInfoResponse,
  items: readonly PreparedUpload[],
  options: OptionsState,
  copies: number
): number | null {
  let total = 0;
  let known = 0;
  for (const item of items) {
    if (item.pageCount === null) {
      continue;
    }
    const estimate = safeEstimate(info, item.pageCount, options, copies);
    if (!estimate) {
      return null;
    }
    total += estimate.amountMinor;
    known += 1;
  }
  return known === 0 ? null : total;
}

function mergedFilename(items: readonly PreparedUpload[]): string {
  if (items.length === 1 && items[0]?.kind === "pdf") {
    return items[0].name;
  }
  return "tap2print-combined.pdf";
}
