import sharp from 'sharp';

const SAMPLE_SIZE = 80;   // bilden skalas ner till 80×80 = 6400 pixlar
const COLOR_COUNT = 5;
const ITERATIONS = 12;
const FAMILY_MIN_SHARE = 0.12; // färger under 12 % räknas inte som familj

/* ---------- Färghjälpare ---------- */

const luminance = ([r, g, b]) => 0.299 * r + 0.587 * g + 0.114 * b;

const distance = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

const toHex = ([r, g, b]) =>
  '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase();

function toHsl([r, g, b]) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;

  if (max === min) return { h: 0, s: 0, l };

  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;

  return { h, s, l };
}

/**
 * Översätter en färg till en svensk färgfamilj.
 */
export function colorFamily(rgb) {
  const { h, s, l } = toHsl(rgb);

  if (l < 0.15) return 'svart';
  if (l > 0.9 && s < 0.3) return 'vit';
  if (s < 0.15) return 'grå';
  if (h >= 15 && h < 45 && l < 0.45) return 'brun';
  if (h >= 25 && h < 55 && s < 0.5 && l > 0.7) return 'beige';
  if (h < 15 || h >= 345) return 'röd';
  if (h < 40) return 'orange';
  if (h < 65) return 'gul';
  if (h < 165) return 'grön';
  if (h < 200) return 'turkos';
  if (h < 255) return 'blå';
  if (h < 290) return 'lila';
  return 'rosa';
}

/* ---------- K-means ---------- */

function kmeans(pixels, k) {
  // Deterministisk start: sortera efter ljushet och välj jämnt fördelade pixlar.
  // Samma bild ger alltid samma palett.
  const sorted = [...pixels].sort((a, b) => luminance(a) - luminance(b));
  let centers = Array.from({ length: k }, (_, i) => [
    ...sorted[Math.floor(((i + 0.5) * sorted.length) / k)],
  ]);

  let counts = new Array(k).fill(0);

  for (let iteration = 0; iteration < ITERATIONS; iteration++) {
    const sums = centers.map(() => [0, 0, 0]);
    counts = new Array(k).fill(0);

    for (const pixel of pixels) {
      let best = 0;
      let bestDistance = Infinity;

      for (let c = 0; c < k; c++) {
        const d = distance(pixel, centers[c]);
        if (d < bestDistance) {
          bestDistance = d;
          best = c;
        }
      }

      sums[best][0] += pixel[0];
      sums[best][1] += pixel[1];
      sums[best][2] += pixel[2];
      counts[best]++;
    }

    centers = centers.map((center, c) =>
      counts[c] ? sums[c].map((sum) => sum / counts[c]) : center
    );
  }

  return centers
    .map((rgb, c) => ({ rgb, share: counts[c] / pixels.length }))
    .filter((color) => color.share > 0)
    .sort((a, b) => b.share - a.share);
}

/* ---------- Publik funktion ---------- */

/**
 * Hämtar en bild och räknar ut dess dominanta färger.
 *
 * @returns {{
 *   colors: { hex: string, share: number, family: string }[],
 *   dominant: string,
 *   families: string[]
 * }}
 */
export async function extractPalette(imageUrl) {
  const response = await fetch(imageUrl);
  if (!response.ok) throw new Error(`Kunde inte hämta bilden (${response.status})`);

  const buffer = Buffer.from(await response.arrayBuffer());

  const { data, info } = await sharp(buffer)
    .resize(SAMPLE_SIZE, SAMPLE_SIZE, { fit: 'cover' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const pixels = [];
  for (let i = 0; i < data.length; i += info.channels) {
    pixels.push([data[i], data[i + 1], data[i + 2]]);
  }

  const clusters = kmeans(pixels, COLOR_COUNT);

  const colors = clusters.map(({ rgb, share }) => ({
    hex: toHex(rgb),
    share: Math.round(share * 100) / 100,
    family: colorFamily(rgb),
  }));

  const families = [
    ...new Set(colors.filter((c) => c.share >= FAMILY_MIN_SHARE).map((c) => c.family)),
  ];

  return {
    colors,
    dominant: colors[0].hex,
    families,
  };
}