import type { IslandName } from "./board";

export interface LandmarkVectorAsset {
  id: string;
  viewBox: string;
  innerSvg: string;
}

function loadLandmarkRawModules(): Record<string, string> {
  try {
    // @ts-expect-error import.meta.glob disediakan oleh bundler Vite; fallback ke {} di Node.js murni
    return import.meta.glob<string>("../assets/landmark/*/*.svg", {
      eager: true,
      query: "?raw",
      import: "default",
    });
  } catch {
    return {};
  }
}

const landmarkRawModules = loadLandmarkRawModules();

const landmarkVectorByIslandAndCity = new Map<string, LandmarkVectorAsset>();

function parseSvgAsset(key: string, rawSvg: string): LandmarkVectorAsset {
  const viewBoxMatch = rawSvg.match(/viewBox="([^"]+)"/i);
  const viewBox = viewBoxMatch?.[1] ?? "0 0 400 600";

  const innerMatch = rawSvg.match(/<svg[^>]*>([\s\S]*?)<\/svg>/i);
  const safePrefix = `lm-${key.replace(/[^a-z0-9]/gi, "-")}`;

  const innerSvg = (innerMatch?.[1] ?? "")
    .replace(/\bid="([^"]+)"/g, (_, id) => `id="${safePrefix}-${id}"`)
    .replace(/url\(#([^)]+)\)/g, (_, id) => `url(#${safePrefix}-${id})`);

  return {
    id: safePrefix,
    viewBox,
    innerSvg,
  };
}

for (const [path, rawSvg] of Object.entries(landmarkRawModules)) {
  const match = path.match(/\/landmark\/([^/]+)\/([^/]+)\.svg$/);
  if (match) {
    const [, island, city] = match;
    const key = `${island.toLowerCase()}/${city.toLowerCase()}`;
    landmarkVectorByIslandAndCity.set(key, parseSvgAsset(key, rawSvg));
  }
}

export function getLandmarkVector(
  island: IslandName | string | undefined,
  cityName: string,
): LandmarkVectorAsset | undefined {
  if (!island) return undefined;
  return landmarkVectorByIslandAndCity.get(
    `${island.toLowerCase()}/${cityName.toLowerCase()}`,
  );
}
