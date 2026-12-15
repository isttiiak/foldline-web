import {
  PHOTOCARD_PALETTES,
  type PhotocardPalette,
  type PhotocardStyleId,
  wrapLines,
} from "./styles";

export const PHOTOCARD_WIDTH = 1080;
export const PHOTOCARD_HEIGHT = 1350;

export type BookCardData = {
  title: string;
  titleRomanized?: string | null;
  authors: string[];
  coverUrl?: string | null;
  rating?: number | null;
  finishedLabel?: string | null;
  showRating?: boolean;
  showFinishDate?: boolean;
  ratingText?: string | null;
};

export type QuoteCardData = {
  quote: string;
  bookTitle: string;
  authors: string[];
  location?: string | null;
};

type FontStack = {
  heading: string;
  sans: string;
};

async function resolveFonts(): Promise<FontStack> {
  if (typeof document !== "undefined" && "fonts" in document) {
    await document.fonts.ready.catch(() => {});
    const computed = getComputedStyle(document.documentElement);
    const bodyFont = getComputedStyle(document.body).fontFamily;
    const headingFont = computed.getPropertyValue("--font-heading").trim();
    const sansFont = computed.getPropertyValue("--font-sans").trim();
    return {
      heading:
        headingFont || `${bodyFont}, "Noto Sans Bengali", Georgia, serif`,
      sans:
        sansFont || `${bodyFont}, "Noto Sans Bengali", system-ui, sans-serif`,
    };
  }
  return {
    heading: '"Fraunces", "Noto Sans Bengali", Georgia, serif',
    sans: '"Figtree", "Noto Sans Bengali", system-ui, sans-serif',
  };
}

function loadCoverImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function drawBackdrop(
  ctx: CanvasRenderingContext2D,
  palette: PhotocardPalette,
) {
  const bg = ctx.createLinearGradient(0, 0, PHOTOCARD_WIDTH, PHOTOCARD_HEIGHT);
  bg.addColorStop(0, palette.bgTop);
  bg.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, PHOTOCARD_WIDTH, PHOTOCARD_HEIGHT);

  const glow1 = ctx.createRadialGradient(180, 200, 20, 180, 200, 560);
  glow1.addColorStop(0, palette.glowA);
  glow1.addColorStop(1, "transparent");
  ctx.fillStyle = glow1;
  ctx.fillRect(0, 0, PHOTOCARD_WIDTH, PHOTOCARD_HEIGHT);

  const glow2 = ctx.createRadialGradient(
    PHOTOCARD_WIDTH - 140,
    PHOTOCARD_HEIGHT - 180,
    20,
    PHOTOCARD_WIDTH - 140,
    PHOTOCARD_HEIGHT - 180,
    560,
  );
  glow2.addColorStop(0, palette.glowB);
  glow2.addColorStop(1, "transparent");
  ctx.fillStyle = glow2;
  ctx.fillRect(0, 0, PHOTOCARD_WIDTH, PHOTOCARD_HEIGHT);

  drawRoundedRect(
    ctx,
    56,
    56,
    PHOTOCARD_WIDTH - 112,
    PHOTOCARD_HEIGHT - 112,
    44,
  );
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = palette.border;
  ctx.stroke();
}

function drawBrandFooter(
  ctx: CanvasRenderingContext2D,
  palette: PhotocardPalette,
  fonts: FontStack,
) {
  const y = PHOTOCARD_HEIGHT - 120;
  // Folded page corner mark.
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(116, y - 22);
  ctx.lineTo(148, y - 22);
  ctx.lineTo(156, y - 14);
  ctx.lineTo(156, y + 18);
  ctx.lineTo(116, y + 18);
  ctx.closePath();
  ctx.fillStyle = palette.accent;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(148, y - 22);
  ctx.lineTo(156, y - 14);
  ctx.lineTo(148, y - 14);
  ctx.closePath();
  ctx.fillStyle = palette.bgTop;
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = palette.muted;
  ctx.font = `600 28px ${fonts.sans}`;
  ctx.textBaseline = "middle";
  ctx.fillText("Foldline", 174, y);
}

function drawFallbackCover(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  palette: PhotocardPalette,
  fonts: FontStack,
) {
  drawRoundedRect(ctx, x, y, w, h, 24);
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, palette.accent);
  grad.addColorStop(1, palette.accentSecondary);
  ctx.fillStyle = grad;
  ctx.fill();

  // Inner book crease line.
  ctx.fillStyle = "rgba(29, 26, 22, 0.2)";
  ctx.fillRect(x + 26, y + 24, 6, h - 48);

  const lines = wrapLines(
    title,
    (s) => {
      ctx.font = `700 32px ${fonts.heading}`;
      return ctx.measureText(s).width;
    },
    w - 72,
    4,
  );
  ctx.fillStyle = "#1d1a16";
  ctx.font = `700 32px ${fonts.heading}`;
  ctx.textBaseline = "top";
  let lineY = y + h / 2 - (lines.length * 42) / 2;
  for (const line of lines) {
    ctx.fillText(line, x + 46, lineY);
    lineY += 42;
  }
}

export async function renderBookCard(
  canvas: HTMLCanvasElement,
  data: BookCardData,
  styleId: PhotocardStyleId,
): Promise<void> {
  canvas.width = PHOTOCARD_WIDTH;
  canvas.height = PHOTOCARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const palette = PHOTOCARD_PALETTES[styleId];
  const fonts = await resolveFonts();
  const coverImage = data.coverUrl ? await loadCoverImage(data.coverUrl) : null;

  drawBackdrop(ctx, palette);

  const coverW = 360;
  const coverH = 540;
  const coverX = (PHOTOCARD_WIDTH - coverW) / 2;
  const coverY = 140;

  ctx.save();
  ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 20;
  drawRoundedRect(ctx, coverX, coverY, coverW, coverH, 24);
  ctx.fillStyle = palette.bgBottom;
  ctx.fill();
  ctx.restore();

  if (coverImage) {
    ctx.save();
    drawRoundedRect(ctx, coverX, coverY, coverW, coverH, 24);
    ctx.clip();
    const scale = Math.max(
      coverW / coverImage.width,
      coverH / coverImage.height,
    );
    const drawW = coverImage.width * scale;
    const drawH = coverImage.height * scale;
    ctx.drawImage(
      coverImage,
      coverX + (coverW - drawW) / 2,
      coverY + (coverH - drawH) / 2,
      drawW,
      drawH,
    );
    ctx.restore();
  } else {
    drawFallbackCover(
      ctx,
      coverX,
      coverY,
      coverW,
      coverH,
      data.title,
      palette,
      fonts,
    );
  }

  let cursorY = coverY + coverH + 64;
  const contentWidth = PHOTOCARD_WIDTH - 220;

  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.font = `700 56px ${fonts.heading}`;
  ctx.fillStyle = palette.ink;
  const titleLines = wrapLines(
    data.title,
    (s) => ctx.measureText(s).width,
    contentWidth,
    3,
  );
  for (const line of titleLines) {
    ctx.fillText(line, PHOTOCARD_WIDTH / 2, cursorY);
    cursorY += 70;
  }

  if (data.authors.length > 0) {
    cursorY += 8;
    ctx.font = `500 32px ${fonts.sans}`;
    ctx.fillStyle = palette.muted;
    const authorLine = wrapLines(
      data.authors.join(", "),
      (s) => ctx.measureText(s).width,
      contentWidth,
      2,
    );
    for (const line of authorLine) {
      ctx.fillText(line, PHOTOCARD_WIDTH / 2, cursorY);
      cursorY += 42;
    }
  }

  const pills: string[] = [];
  if (data.showRating && data.ratingText) pills.push(data.ratingText);
  if (data.showFinishDate && data.finishedLabel) pills.push(data.finishedLabel);

  if (pills.length > 0) {
    cursorY += 28;
    ctx.font = `600 28px ${fonts.sans}`;
    ctx.fillStyle = palette.accent;
    ctx.fillText(pills.join("  ·  "), PHOTOCARD_WIDTH / 2, cursorY);
  }

  ctx.textAlign = "left";
  drawBrandFooter(ctx, palette, fonts);
}

export async function renderQuoteCard(
  canvas: HTMLCanvasElement,
  data: QuoteCardData,
  styleId: PhotocardStyleId,
): Promise<void> {
  canvas.width = PHOTOCARD_WIDTH;
  canvas.height = PHOTOCARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const palette = PHOTOCARD_PALETTES[styleId];
  const fonts = await resolveFonts();

  drawBackdrop(ctx, palette);

  const left = 120;
  const contentWidth = PHOTOCARD_WIDTH - 240;

  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = `700 120px ${fonts.heading}`;
  ctx.fillStyle = palette.accent;
  ctx.fillText("“", left, 130);

  const quoteLen = data.quote.trim().length;
  const fontSize = quoteLen > 280 ? 38 : quoteLen > 140 ? 46 : 54;
  const lineHeight = Math.round(fontSize * 1.42);
  const maxLines = quoteLen > 280 ? 12 : 9;

  ctx.font = `500 ${fontSize}px ${fonts.heading}`;
  ctx.fillStyle = palette.ink;
  const lines = wrapLines(
    data.quote,
    (s) => ctx.measureText(s).width,
    contentWidth,
    maxLines,
  );

  let y = 265;
  for (const line of lines) {
    ctx.fillText(line, left, y);
    y += lineHeight;
  }

  const attrY = Math.max(y + 44, PHOTOCARD_HEIGHT - 300);
  ctx.fillStyle = palette.accentSecondary;
  ctx.fillRect(left, attrY, 72, 4);

  ctx.font = `700 32px ${fonts.heading}`;
  ctx.fillStyle = palette.ink;
  const bookLines = wrapLines(
    data.bookTitle,
    (s) => ctx.measureText(s).width,
    contentWidth,
    2,
  );
  let metaY = attrY + 24;
  for (const line of bookLines) {
    ctx.fillText(line, left, metaY);
    metaY += 42;
  }

  const subParts = [
    data.authors.length ? data.authors.join(", ") : null,
    data.location ?? null,
  ].filter(Boolean);
  if (subParts.length > 0) {
    ctx.font = `500 26px ${fonts.sans}`;
    ctx.fillStyle = palette.muted;
    ctx.fillText(subParts.join(" · "), left, metaY + 4, contentWidth);
  }

  drawBrandFooter(ctx, palette, fonts);
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Could not encode PNG"));
    }, "image/png");
  });
}
