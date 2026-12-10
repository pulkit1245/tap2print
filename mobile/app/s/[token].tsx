import {
  MAX_BATCH_FILES,
  estimatePrice,
  isApiError,
  isServerConvertedKind,
  resolveUploadContentType,
  uploadKind,
  type ColorMode,
  type PriceEstimate,
  type PublicQrInfoResponse,
  type UploadKind
} from "@tap2print/shared";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { useQuery } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { Image, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { api } from "@/api/client";
import { PriceSummary } from "@/components/PriceSummary";
import {
  Button,
  Card,
  LabeledInput,
  Loading,
  ModalSheet,
  Muted,
  Notice,
  Row,
  Screen,
  Subtitle,
  Title
} from "@/components/ui";
import { formatBytes, formatDateTime, formatInrMinor } from "@/lib/format";
import { cropImage, normalizeImage } from "@/lib/images";
import { newIdempotencyKey } from "@/lib/idempotency";
import { readPdfPageCount } from "@/lib/pdfBuilder";
import { savePickupCode } from "@/lib/pickup";
import { readUriBytes } from "@/lib/readBytes";
import { putToPresignedUrl } from "@/lib/upload";
import {
  buildCreateUploadBody,
  knownPageTotals,
  partFileMeta
} from "@/lib/uploadRequest";
import { radius, spacing, type } from "@/theme";
import { useTheme } from "@/themeContext";

type Stage = "idle" | "building" | "creating" | "uploading" | "completing";

type ItemStatus = "ready" | "uploading" | "done" | "failed";

interface UploadItem {
  id: string;
  kind: UploadKind;
  label: string;
  uri: string;
  contentType: string;
  pageCount: number | null;
  pageCountEstimated: boolean;
  status: ItemStatus;
  // Image-only metadata used for cropping.
  sourceUri?: string;
  sourceWidth?: number;
  sourceHeight?: number;
  width?: number;
  height?: number;
  cropInset?: number;
}

interface OptionsState {
  copies: string;
  color: ColorMode;
  paperSize: string;
  duplex: boolean;
  pageRange: string;
  scheduledFor: Date | null;
  label: string;
}

const DOCUMENT_PICKER_TYPES = [
  "application/pdf",
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.oasis.opendocument.text",
  "application/rtf",
  "text/rtf",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
];

const KIND_LABELS: Record<UploadKind, string> = {
  pdf: "PDF",
  image: "Photo",
  text: "Text",
  docx: "DOCX",
  "legacy-doc": "DOC",
  odt: "ODT",
  rtf: "RTF",
  pptx: "PPTX",
  xlsx: "XLSX"
};

export default function ShopUploadScreen() {
  const { token = "" } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const info = useQuery({
    queryKey: ["public-qr", token],
    queryFn: () => api.publicApi.qrInfo(token),
    enabled: token.length > 0,
    retry: false
  });

  if (info.isPending) {
    return (
      <Screen>
        <Loading label="Checking the shop…" />
      </Screen>
    );
  }
  if (info.isError || !info.data) {
    const gone =
      isApiError(info.error) && (info.error.status === 404 || info.error.status === 410);
    return (
      <Screen>
        <Title>{gone ? "This QR code has expired" : "Shop not found"}</Title>
        <Subtitle>
          {gone
            ? "Ask the shop to show a fresh QR code."
            : "Check the link and try again."}
        </Subtitle>
        <Button title="Back" variant="secondary" onPress={() => router.back()} />
      </Screen>
    );
  }

  return <UploadView info={info.data} token={token} />;
}

function UploadView({ info, token }: { info: PublicQrInfoResponse; token: string }) {
  const router = useRouter();
  const { colors } = useTheme();
  const [items, setItems] = useState<UploadItem[]>([]);
  const [stage, setStage] = useState<Stage>("idle");
  const [error, setError] = useState<string | null>(null);
  const [cropItem, setCropItem] = useState<UploadItem | null>(null);
  const [cropInset, setCropInset] = useState(0);
  const [showPicker, setShowPicker] = useState(false);
  const [options, setOptions] = useState<OptionsState>({
    copies: "1",
    color: "BW",
    paperSize: info.paperSizes[0] ?? "A4",
    duplex: false,
    pageRange: "",
    scheduledFor: null,
    label: ""
  });
  const busy = stage !== "idle";
  const idempotency = useRef<string | null>(null);

  const { totalPages, unknownPages } = useMemo(
    () => knownPageTotals(items),
    [items]
  );
  const copies = Number(options.copies);
  const estimate = unknownPages ? null : safeEstimate(info, totalPages, options, copies);
  const maxBytes = info.maxFileSizeMb * 1024 * 1024;

  function resetKey() {
    idempotency.current = null;
  }

  function setOption<K extends keyof OptionsState>(key: K, value: OptionsState[K]) {
    resetKey();
    setOptions((current) => ({ ...current, [key]: value }));
  }

  function addItems(next: UploadItem[]) {
    if (next.length === 0) return;
    resetKey();
    setError(null);
    setItems((current) => [...current, ...next]);
  }

  function nextId(prefix: string) {
    return `${Date.now()}-${prefix}-${Math.random().toString(36).slice(2, 8)}`;
  }

  async function addImages() {
    setError(null);
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      quality: 1
    });
    if (result.canceled) return;
    try {
      const next: UploadItem[] = [];
      for (const asset of result.assets) {
        const normalized = await normalizeImage(asset.uri);
        const label = asset.fileName ?? `Photo ${items.length + next.length + 1}`;
        next.push({
          id: nextId("photo"),
          kind: "image",
          label,
          uri: normalized.uri,
          contentType: "image/jpeg",
          pageCount: 1,
          pageCountEstimated: false,
          status: "ready",
          sourceUri: normalized.uri,
          sourceWidth: normalized.width,
          sourceHeight: normalized.height,
          width: normalized.width,
          height: normalized.height,
          cropInset: 0
        });
      }
      if (items.length + next.length > MAX_BATCH_FILES) {
        setError(`You can add up to ${MAX_BATCH_FILES} files at a time.`);
        return;
      }
      addItems(next);
    } catch {
      setError("Could not read one of the photos.");
    }
  }

  async function takePhoto() {
    setError(null);
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError("Camera permission is required to take a photo.");
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 1
    });
    if (result.canceled) return;
    try {
      const asset = result.assets[0];
      if (!asset) return;
      const normalized = await normalizeImage(asset.uri);
      addItems([
        {
          id: nextId("camera"),
          kind: "image",
          label: "Camera photo",
          uri: normalized.uri,
          contentType: "image/jpeg",
          pageCount: 1,
          pageCountEstimated: false,
          status: "ready",
          sourceUri: normalized.uri,
          sourceWidth: normalized.width,
          sourceHeight: normalized.height,
          width: normalized.width,
          height: normalized.height,
          cropInset: 0
        }
      ]);
    } catch {
      setError("Could not read the photo.");
    }
  }

  async function addDocuments() {
    setError(null);
    const result = await DocumentPicker.getDocumentAsync({
      type: DOCUMENT_PICKER_TYPES,
      multiple: true,
      copyToCacheDirectory: true
    });
    if (result.canceled) return;
    const next: UploadItem[] = [];
    let skipped = 0;
    let readFailed = 0;
    let tooLarge = 0;
    try {
      for (const asset of result.assets) {
        const label = asset.name || `Document ${items.length + next.length + 1}`;
        const contentType = resolveUploadContentType(label, asset.mimeType);
        const kind = contentType ? uploadKind(contentType) : null;
        if (!contentType || !kind) {
          skipped += 1;
          continue;
        }
        if ((asset.size ?? 0) > maxBytes) {
          tooLarge += 1;
          continue;
        }
        try {
          if (kind === "image") {
            const normalized = await normalizeImage(asset.uri);
            next.push({
              id: nextId("image"),
              kind: "image",
              label,
              uri: normalized.uri,
              contentType: "image/jpeg",
              pageCount: 1,
              pageCountEstimated: false,
              status: "ready",
              sourceUri: normalized.uri,
              sourceWidth: normalized.width,
              sourceHeight: normalized.height,
              width: normalized.width,
              height: normalized.height,
              cropInset: 0
            });
          } else if (kind === "pdf") {
            const pageCount = await readPdfPageCount(asset.uri);
            next.push({
              id: nextId("pdf"),
              kind: "pdf",
              label,
              uri: asset.uri,
              contentType: "application/pdf",
              pageCount,
              pageCountEstimated: false,
              status: "ready"
            });
          } else if (isServerConvertedKind(kind)) {
            next.push({
              id: nextId(kind),
              kind,
              label,
              uri: asset.uri,
              contentType,
              pageCount: null,
              pageCountEstimated: true,
              status: "ready"
            });
          } else {
            skipped += 1;
          }
        } catch {
          readFailed += 1;
        }
      }
      if (items.length + next.length > MAX_BATCH_FILES) {
        setError(`You can add up to ${MAX_BATCH_FILES} files at a time.`);
        return;
      }
      const messages: string[] = [];
      if (skipped > 0) {
        messages.push("Some unsupported files were skipped.");
      }
      if (tooLarge > 0) {
        messages.push(`Some files are larger than the shop limit (${info.maxFileSizeMb} MB).`);
      }
      if (readFailed > 0) {
        messages.push("Could not read one of the documents. Password-protected or corrupt files are not supported.");
      }
      if (messages.length > 0) {
        setError(messages.join(" "));
      }
      addItems(next);
      if (messages.length > 0) {
        // addItems clears the error; keep the user-facing notice.
        setError(messages.join(" "));
      }
    } catch {
      setError("Could not read those documents.");
    }
  }

  function move(index: number, direction: -1 | 1) {
    resetKey();
    setItems((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      const item = next[index];
      const other = next[target];
      if (!item || !other) return current;
      next[index] = other;
      next[target] = item;
      return next;
    });
  }

  function remove(index: number) {
    resetKey();
    setItems((current) => current.filter((_, i) => i !== index));
  }

  async function applyCrop() {
    if (!cropItem) return;
    const sourceUri = cropItem.sourceUri ?? cropItem.uri;
    const sourceWidth = cropItem.sourceWidth ?? cropItem.width ?? 1;
    const sourceHeight = cropItem.sourceHeight ?? cropItem.height ?? 1;
    try {
      const cropped = await cropImage(sourceUri, sourceWidth, sourceHeight, cropInset);
      const updated: UploadItem = {
        ...cropItem,
        uri: cropped.uri,
        width: cropped.width,
        height: cropped.height,
        cropInset
      };
      resetKey();
      setItems((current) =>
        current.map((item) => (item.id === cropItem.id ? updated : item))
      );
      setCropItem(null);
    } catch {
      setError("Could not crop that page.");
    }
  }

  function openCrop(item: UploadItem) {
    setCropInset(item.cropInset ?? 0);
    setCropItem(item);
  }

  function onScheduleChange(event: DateTimePickerEvent, date?: Date) {
    setShowPicker(false);
    if (event.type === "set" && date) {
      setOption("scheduledFor", date);
    }
  }

  function patchItem(id: string, patch: Partial<UploadItem>) {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  }

  async function submit() {
    setError(null);
    if (items.length === 0) {
      setError("Add at least one photo or document.");
      return;
    }
    if (!Number.isInteger(copies) || copies < 1 || copies > 100) {
      setError("Copies must be between 1 and 100.");
      return;
    }
    if (!unknownPages && !estimate) {
      setError("Check the page range.");
      return;
    }
    if (!unknownPages && estimate && totalPages > info.maxPagesPerJob) {
      setError(
        `This job has ${totalPages} pages; the shop allows ${info.maxPagesPerJob}.`
      );
      return;
    }
    if (options.scheduledFor && options.scheduledFor.getTime() <= Date.now()) {
      setError("Pick a time in the future.");
      return;
    }

    const snapshot = items;
    try {
      setStage("building");
      setItems((current) =>
        current.map((item) => ({ ...item, status: "ready" as ItemStatus }))
      );
      const prepared: Array<{
        kind: UploadKind;
        filename: string;
        contentType: string;
        bytes: Uint8Array;
      }> = [];
      let totalBytes = 0;
      for (const item of snapshot) {
        const meta = partFileMeta(item);
        const bytes = await readUriBytes(item.uri);
        if (bytes.length > maxBytes) {
          const message = `${item.label} is ${formatBytes(bytes.length)}; the limit is ${info.maxFileSizeMb} MB.`;
          setError(message);
          setStage("idle");
          return;
        }
        totalBytes += bytes.length;
        prepared.push({
          ...meta,
          kind: item.kind,
          bytes
        });
      }
      if (totalBytes > maxBytes) {
        setError(
          `The files total ${formatBytes(totalBytes)}; the limit is ${info.maxFileSizeMb} MB. Try fewer files.`
        );
        setStage("idle");
        return;
      }

      idempotency.current ??= newIdempotencyKey();
      const key = idempotency.current;
      setStage("creating");
      const body = buildCreateUploadBody({
        parts: prepared.map((part) => ({
          filename: part.filename,
          contentType: part.contentType,
          sizeBytes: part.bytes.length
        })),
        options: {
          copies,
          color: options.color,
          paperSize: options.paperSize,
          duplex: options.duplex,
          ...(options.pageRange.trim() ? { pageRange: options.pageRange.trim() } : {})
        },
        scheduledFor: options.scheduledFor
          ? options.scheduledFor.toISOString()
          : undefined,
        customerLabel: options.label.trim() || undefined,
        timestamp: Date.now()
      });
      const created = await api.publicApi.createUpload(token, body, key);

      setStage("uploading");
      if (prepared.length === 1) {
        const part = prepared[0] as (typeof prepared)[number];
        const item = snapshot[0] as UploadItem;
        patchItem(item.id, { status: "uploading" });
        try {
          await putToPresignedUrl(created.uploadUrl, part.bytes, part.contentType);
          patchItem(item.id, { status: "done" });
        } catch (caught) {
          patchItem(item.id, { status: "failed" });
          throw caught;
        }
      } else {
        const uploads = created.uploads ?? [];
        if (uploads.length !== prepared.length) {
          throw new Error("Upload URLs were not returned");
        }
        for (let index = 0; index < prepared.length; index += 1) {
          const part = prepared[index] as (typeof prepared)[number];
          const item = snapshot[index] as UploadItem;
          const upload = uploads.find((entry) => entry.index === index) ?? uploads[index];
          if (!upload) {
            throw new Error("Upload URL missing");
          }
          patchItem(item.id, { status: "uploading" });
          try {
            await putToPresignedUrl(upload.uploadUrl, part.bytes, part.contentType);
            patchItem(item.id, { status: "done" });
          } catch (caught) {
            patchItem(item.id, { status: "failed" });
            throw caught;
          }
        }
      }

      setStage("completing");
      const completed = await api.publicApi.completeUpload(
        created.jobId,
        created.uploadToken
      );
      await savePickupCode(completed.trackingToken, completed.pickupCode);
      router.replace({
        pathname: "/track/[trackingToken]",
        params: { trackingToken: completed.trackingToken }
      });
    } catch (caught) {
      setStage("idle");
      setItems((current) =>
        current.map((item) =>
          item.status === "uploading"
            ? { ...item, status: "failed" as ItemStatus }
            : item
        )
      );
      if (isApiError(caught) && (caught.status === 404 || caught.status === 410)) {
        setError("This QR code expired. Ask the shop for a new one.");
      } else if (isApiError(caught) && (caught.status === 400 || caught.status === 409)) {
        setError(caught.message);
      } else if (caught instanceof Error && caught.message.startsWith("Upload failed")) {
        setError("A file upload failed. Check your connection and retry.");
      } else {
        setError("Could not submit the job. Try again.");
      }
    }
  }

  function itemStatusLabel(item: UploadItem): string | null {
    switch (item.status) {
      case "uploading":
        return "Uploading…";
      case "done":
        return "Uploaded";
      case "failed":
        return "Upload failed";
      default:
        return null;
    }
  }

  function itemMetaLabel(item: UploadItem): string {
    if (item.kind === "image") {
      return `Photo${(item.cropInset ?? 0) > 0 ? ` · cropped ${item.cropInset}%` : ""} · 1 page`;
    }
    if (item.kind === "pdf") {
      return `${item.pageCount ?? 0} page${item.pageCount === 1 ? "" : "s"}`;
    }
    if (item.pageCount === null) {
      return `${KIND_LABELS[item.kind]} · converted to PDF after upload`;
    }
    return `${KIND_LABELS[item.kind]} · ${item.pageCount} page${item.pageCount === 1 ? "" : "s"}`;
  }

  return (
    <Screen>
      <View style={styles.heading}>
        <Text style={[styles.eyebrow, { color: colors.primary }]}>{info.shopName}</Text>
        <Title>Send a document to print</Title>
        <Subtitle>
          Add photos, PDFs, Word, text, or other documents in any order. The
          server converts and merges them into one PDF. Documents are encrypted
          on shop devices and auto-deleted after 24 hours.
        </Subtitle>
      </View>

      <Card soft>
        <Row>
          <Muted>B&W</Muted>
          <Text style={[styles.rate, { color: colors.text }]}>{formatInrMinor(info.pricePerPageBwMinor)}/page</Text>
        </Row>
        <Row>
          <Muted>Colour</Muted>
          <Text style={[styles.rate, { color: colors.text }]}>{formatInrMinor(info.pricePerPageColorMinor)}/page</Text>
        </Row>
        <Row>
          <Muted>Limits</Muted>
          <Text style={[styles.rate, { color: colors.text }]}>
            {info.maxFileSizeMb} MB · {info.maxPagesPerJob} pages
          </Text>
        </Row>
      </Card>

      {error ? <Notice tone="error">{error}</Notice> : null}

      <Card>
        <Text style={[styles.section, { color: colors.text }]}>1. Add pages</Text>
        <Row style={styles.wrap}>
          <Button title="Photos" variant="secondary" small onPress={() => void addImages()} disabled={busy} />
          <Button title="Camera" variant="secondary" small onPress={() => void takePhoto()} disabled={busy} />
          <Button title="Documents" variant="secondary" small onPress={() => void addDocuments()} disabled={busy} />
        </Row>
        <Muted>
          {items.length === 0
            ? "No pages yet. Add photos, PDFs, Word, text, ODT, RTF, PPTX or XLSX files."
            : `${totalPages}${unknownPages ? "+" : ""} page${totalPages === 1 && !unknownPages ? "" : "s"} in ${items.length} item${items.length === 1 ? "" : "s"}.`}
        </Muted>
        {unknownPages ? (
          <Muted>
            Page counts for office and text documents are confirmed after the
            server converts them to PDF.
          </Muted>
        ) : null}

        {items.map((item, index) => (
          <View key={item.id} style={[styles.pageRow, { borderTopColor: colors.border }]}>
            {item.kind === "image" ? (
              <Image source={{ uri: item.uri }} style={[styles.thumb, { backgroundColor: colors.surfaceAlt }]} />
            ) : (
              <View style={[styles.thumb, styles.pdfThumb, { backgroundColor: colors.surfaceAlt }]}>
                <Text style={[styles.pdfThumbText, { color: colors.primary }]}>
                  {KIND_LABELS[item.kind]}
                </Text>
              </View>
            )}
            <View style={styles.pageInfo}>
              <Text style={[styles.pageTitle, { color: colors.text }]} numberOfLines={1}>
                {item.label}
              </Text>
              <Muted>{itemMetaLabel(item)}</Muted>
              {itemStatusLabel(item) ? (
                <Text
                  style={[
                    styles.itemStatus,
                    {
                      color:
                        item.status === "failed"
                          ? colors.danger
                          : item.status === "done"
                            ? colors.success
                            : colors.primary
                    }
                  ]}
                >
                  {itemStatusLabel(item)}
                </Text>
              ) : null}
              <Row style={styles.pageActions}>
                <Pressable onPress={() => move(index, -1)} disabled={index === 0 || busy} hitSlop={8}>
                  <Text style={[styles.action, { color: index === 0 ? colors.border : colors.primary }]}>Up</Text>
                </Pressable>
                <Pressable
                  onPress={() => move(index, 1)}
                  disabled={index === items.length - 1 || busy}
                  hitSlop={8}
                >
                  <Text
                    style={[
                      styles.action,
                      { color: index === items.length - 1 ? colors.border : colors.primary }
                    ]}
                  >
                    Down
                  </Text>
                </Pressable>
                {item.kind === "image" ? (
                  <Pressable onPress={() => openCrop(item)} disabled={busy} hitSlop={8}>
                    <Text style={[styles.action, { color: colors.primary }]}>Crop</Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => remove(index)} disabled={busy} hitSlop={8}>
                  <Text style={[styles.action, { color: colors.danger }]}>Remove</Text>
                </Pressable>
              </Row>
            </View>
          </View>
        ))}
      </Card>

      <Card>
        <Text style={[styles.section, { color: colors.text }]}>2. Print options</Text>
        <Row style={styles.wrap}>
          {(["BW", "COLOR"] as const).map((color) => (
            <Pressable
              key={color}
              onPress={() => setOption("color", color)}
              style={[
                styles.chip,
                { backgroundColor: colors.surface, borderColor: colors.border },
                options.color === color && {
                  backgroundColor: colors.primary,
                  borderColor: colors.primary
                }
              ]}
              disabled={busy}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: colors.text },
                  options.color === color && { color: colors.primaryContrast }
                ]}
              >
                {color === "BW" ? "B&W" : "Colour"}
              </Text>
            </Pressable>
          ))}
        </Row>
        <LabeledInput
          label="Copies"
          value={options.copies}
          onChangeText={(value) => setOption("copies", value.replace(/[^0-9]/g, ""))}
          keyboardType="number-pad"
          editable={!busy}
        />
        <View style={{ gap: spacing.xs }}>
          <Text style={[styles.label, { color: colors.text }]}>Paper size</Text>
          <Row style={styles.wrap}>
            {(info.paperSizes.length > 0 ? info.paperSizes : ["A4"]).map((size) => (
              <Pressable
                key={size}
                onPress={() => setOption("paperSize", size)}
                style={[
                  styles.chip,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                  options.paperSize === size && {
                    backgroundColor: colors.primary,
                    borderColor: colors.primary
                  }
                ]}
                disabled={busy}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: colors.text },
                    options.paperSize === size && { color: colors.primaryContrast }
                  ]}
                >
                  {size}
                </Text>
              </Pressable>
            ))}
          </Row>
        </View>
        <LabeledInput
          label="Page range (optional)"
          value={options.pageRange}
          onChangeText={(value) => setOption("pageRange", value)}
          placeholder="1-3,5"
          hint="1-based; commas and inclusive ranges."
          editable={!busy}
        />
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, { color: colors.text }]}>Duplex</Text>
            <Muted>Print both sides when the shop supports it.</Muted>
          </View>
          <Switch
            value={options.duplex}
            onValueChange={(value) => setOption("duplex", value)}
            disabled={busy}
          />
        </Row>
        <LabeledInput
          label="Name for the shop (optional)"
          value={options.label}
          onChangeText={(value) => setOption("label", value)}
          maxLength={60}
          editable={!busy}
        />
      </Card>

      <Card>
        <Text style={[styles.section, { color: colors.text }]}>3. Schedule (optional)</Text>
        <Row>
          <View style={{ flex: 1 }}>
            <Text style={[styles.label, { color: colors.text }]}>
              {options.scheduledFor
                ? formatDateTime(options.scheduledFor.toISOString())
                : "Print as soon as possible"}
            </Text>
            <Muted>Leave off to join the queue immediately.</Muted>
          </View>
          <Button
            title={options.scheduledFor ? "Change" : "Choose"}
            variant="secondary"
            small
            onPress={() => setShowPicker(true)}
            disabled={busy}
          />
        </Row>
        {options.scheduledFor ? (
          <Button
            title="Clear schedule"
            variant="ghost"
            small
            onPress={() => setOption("scheduledFor", null)}
            disabled={busy}
          />
        ) : null}
        {showPicker ? (
          <DateTimePicker
            value={options.scheduledFor ?? new Date(Date.now() + 60 * 60 * 1000)}
            mode="datetime"
            minimumDate={new Date()}
            onChange={onScheduleChange}
          />
        ) : null}
      </Card>

      {unknownPages ? (
        <Notice tone="info">
          Page count and price are confirmed after the server converts these files.
        </Notice>
      ) : estimate ? (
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
      ) : (
        <Notice tone="warning">Enter a valid page range to see the estimate.</Notice>
      )}

      {stage !== "idle" ? (
        <Notice tone="info">
          {stage === "building"
            ? "Preparing files for conversion…"
            : stage === "creating"
              ? "Reserving the job…"
              : stage === "uploading"
                ? "Uploading files…"
                : "Converting and merging on the server…"}
        </Notice>
      ) : null}

      <Button
        title="Upload and get pickup code"
        onPress={() => void submit()}
        loading={busy}
        disabled={items.length === 0}
      />
      <Button title="Back" variant="ghost" onPress={() => router.back()} />

      <ModalSheet
        visible={cropItem !== null}
        title="Crop page"
        onClose={() => setCropItem(null)}
        footer={
          <Row>
            <Button
              title="Cancel"
              variant="secondary"
              onPress={() => setCropItem(null)}
              style={{ flex: 1 }}
            />
            <Button title="Apply crop" onPress={() => void applyCrop()} style={{ flex: 1 }} />
          </Row>
        }
      >
        {cropItem ? (
          <Image
            source={{ uri: cropItem.uri }}
            style={[styles.cropPreview, { backgroundColor: colors.surfaceAlt }]}
            resizeMode="contain"
          />
        ) : null}
        <Muted>
          Trim an equal margin from each side. This is applied to the original
          photo, so you can change the amount without losing quality.
        </Muted>
        <Row style={styles.wrap}>
          {[0, 5, 10, 15, 20].map((value) => (
            <Pressable
              key={value}
              onPress={() => setCropInset(value)}
              style={[
                styles.chip,
                { backgroundColor: colors.surface, borderColor: colors.border },
                cropInset === value && {
                  backgroundColor: colors.primary,
                  borderColor: colors.primary
                }
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: colors.text },
                  cropInset === value && { color: colors.primaryContrast }
                ]}
              >
                {value === 0 ? "None" : `${value}%`}
              </Text>
            </Pressable>
          ))}
        </Row>
      </ModalSheet>
    </Screen>
  );
}

function safeEstimate(
  info: PublicQrInfoResponse,
  pageCount: number,
  options: OptionsState,
  copies: number
): PriceEstimate | null {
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

const styles = StyleSheet.create({
  heading: { gap: spacing.sm, paddingTop: spacing.md },
  eyebrow: {
    fontSize: type.tiny,
    fontWeight: "700",
    letterSpacing: 0.8,
    textTransform: "uppercase"
  },
  section: { fontSize: type.h3, fontWeight: "700" },
  rate: { fontWeight: "700", fontSize: type.small },
  wrap: { flexWrap: "wrap", justifyContent: "flex-start" },
  label: { fontSize: type.small, fontWeight: "600" },
  pageRow: {
    flexDirection: "row",
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth
  },
  thumb: { width: 54, height: 68, borderRadius: radius.sm },
  cropPreview: {
    width: "100%",
    height: 260,
    borderRadius: radius.md
  },
  pdfThumb: { alignItems: "center", justifyContent: "center" },
  pdfThumbText: { fontWeight: "800", fontSize: type.small },
  pageInfo: { flex: 1, gap: 2 },
  pageTitle: { fontWeight: "700", fontSize: type.small },
  itemStatus: { fontWeight: "700", fontSize: type.tiny },
  pageActions: { justifyContent: "flex-start", gap: spacing.md, marginTop: 4 },
  action: { fontWeight: "700", fontSize: type.small },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1
  },
  chipText: { fontWeight: "600", fontSize: type.small }
});
