import {
  manipulateAsync,
  SaveFormat,
  type ImageResult
} from "expo-image-manipulator";

export interface NormalizedImage {
  readonly uri: string;
  readonly width: number;
  readonly height: number;
  readonly mimeType: "image/jpeg";
}

function normalized(result: ImageResult): NormalizedImage {
  return {
    uri: result.uri,
    width: result.width,
    height: result.height,
    mimeType: "image/jpeg"
  };
}

/** Re-encodes any picker image (including HEIC) as a JPEG the PDF library can embed. */
export async function normalizeImage(uri: string): Promise<NormalizedImage> {
  const result = await manipulateAsync(uri, [], {
    compress: 0.9,
    format: SaveFormat.JPEG
  });
  return normalized(result);
}

/**
 * Applies a symmetric inset crop from the original image. Percent is clamped
 * to 0..40 so the crop can never become empty.
 */
export async function cropImage(
  sourceUri: string,
  width: number,
  height: number,
  insetPercent: number
): Promise<NormalizedImage> {
  const inset = Math.max(0, Math.min(40, Math.round(insetPercent)));
  if (inset === 0) {
    return normalizeImage(sourceUri);
  }
  const insetX = Math.round((width * inset) / 100);
  const insetY = Math.round((height * inset) / 100);
  const cropWidth = Math.max(1, width - insetX * 2);
  const cropHeight = Math.max(1, height - insetY * 2);
  const result = await manipulateAsync(
    sourceUri,
    [{ crop: { originX: insetX, originY: insetY, width: cropWidth, height: cropHeight } }],
    { compress: 0.9, format: SaveFormat.JPEG }
  );
  return normalized(result);
}
