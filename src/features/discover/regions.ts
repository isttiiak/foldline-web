type RegionInfo = {
  /** Where its books are published, as catalogues write the places. */
  places: readonly string[];
  /** The time zones that suggest it. */
  zones: readonly string[];
  /** Show books in this language, where the catalogue would mostly show translations out of it. */
  language?: string;
  /** Published so much that the catalogue gives up (after 10 s) on more than recent fiction. */
  recent?: true;
};

/** "IN-WB" is West Bengal, for readers of Bengali in India. */
const REGIONS = {
  BD: {
    places: ["dhaka", "dacca", "chittagong", "sylhet"],
    zones: ["Asia/Dhaka"],
  },
  "IN-WB": { places: ["kolkata", "calcutta", "santiniketan"], zones: [] },
  IN: {
    places: [
      "new delhi",
      "delhi",
      "mumbai",
      "bombay",
      "chennai",
      "madras",
      "bangalore",
      "kolkata",
      "calcutta",
    ],
    zones: ["Asia/Kolkata", "Asia/Calcutta"],
  },
  PK: { places: ["karachi", "lahore", "islamabad"], zones: ["Asia/Karachi"] },
  NP: {
    places: ["kathmandu", "lalitpur"],
    zones: ["Asia/Kathmandu", "Asia/Katmandu"],
  },
  LK: { places: ["colombo", "kandy"], zones: ["Asia/Colombo"] },
  GB: {
    recent: true,
    places: ["london", "edinburgh", "glasgow", "cardiff", "oxford"],
    zones: ["Europe/London"],
  },
  IE: { places: ["dublin", "cork", "galway"], zones: ["Europe/Dublin"] },
  US: {
    recent: true,
    places: ["new york"],
    zones: [
      "America/New_York",
      "America/Chicago",
      "America/Denver",
      "America/Phoenix",
      "America/Los_Angeles",
      "America/Anchorage",
      "America/Detroit",
      "Pacific/Honolulu",
    ],
  },
  CA: {
    recent: true,
    places: ["toronto", "vancouver", "montreal"],
    zones: [
      "America/Toronto",
      "America/Vancouver",
      "America/Edmonton",
      "America/Winnipeg",
      "America/Halifax",
      "America/Regina",
      "America/St_Johns",
    ],
  },
  AU: {
    places: ["sydney", "melbourne", "brisbane"],
    zones: [
      "Australia/Sydney",
      "Australia/Melbourne",
      "Australia/Brisbane",
      "Australia/Perth",
      "Australia/Adelaide",
      "Australia/Hobart",
      "Australia/Darwin",
    ],
  },
  NZ: {
    places: ["auckland", "wellington", "christchurch"],
    zones: ["Pacific/Auckland"],
  },
  DE: {
    recent: true,
    language: "de",
    places: ["berlin", "munchen", "hamburg", "frankfurt am main"],
    zones: ["Europe/Berlin"],
  },
  AT: {
    language: "de",
    places: ["wien", "salzburg", "graz"],
    zones: ["Europe/Vienna"],
  },
  CH: { places: ["zurich", "geneve", "basel"], zones: ["Europe/Zurich"] },
  FR: {
    recent: true,
    language: "fr",
    places: ["paris"],
    zones: ["Europe/Paris"],
  },
  BE: {
    places: ["bruxelles", "brussels", "antwerpen"],
    zones: ["Europe/Brussels"],
  },
  NL: {
    language: "nl",
    places: ["amsterdam", "rotterdam", "utrecht"],
    zones: ["Europe/Amsterdam"],
  },
  ES: {
    recent: true,
    language: "es",
    places: ["madrid", "barcelona", "sevilla"],
    zones: ["Europe/Madrid", "Atlantic/Canary"],
  },
  PT: {
    language: "pt",
    places: ["lisboa", "porto", "coimbra"],
    zones: ["Europe/Lisbon"],
  },
  IT: {
    language: "it",
    places: ["milano", "roma", "torino"],
    zones: ["Europe/Rome"],
  },
  GR: {
    places: ["athena", "athens", "thessaloniki"],
    zones: ["Europe/Athens"],
  },
  PL: {
    language: "pl",
    places: ["warszawa", "krakow", "poznan"],
    zones: ["Europe/Warsaw"],
  },
  SE: {
    language: "sv",
    places: ["stockholm", "goteborg"],
    zones: ["Europe/Stockholm"],
  },
  NO: { places: ["oslo", "bergen"], zones: ["Europe/Oslo"] },
  DK: {
    places: ["kobenhavn", "copenhagen", "aarhus"],
    zones: ["Europe/Copenhagen"],
  },
  FI: { places: ["helsinki", "tampere"], zones: ["Europe/Helsinki"] },
  TR: {
    language: "tr",
    places: ["istanbul", "ankara"],
    zones: ["Europe/Istanbul"],
  },
  RU: {
    language: "ru",
    places: ["moskva", "moscow", "sankt-peterburg"],
    zones: ["Europe/Moscow"],
  },
  IR: { language: "fa", places: ["tehran", "tihran"], zones: ["Asia/Tehran"] },
  EG: {
    language: "ar",
    places: ["cairo", "al-qahirah"],
    zones: ["Africa/Cairo"],
  },
  NG: { places: ["lagos", "ibadan", "abuja"], zones: ["Africa/Lagos"] },
  GH: { places: ["accra", "kumasi"], zones: ["Africa/Accra"] },
  KE: { places: ["nairobi", "mombasa"], zones: ["Africa/Nairobi"] },
  ZA: {
    places: ["johannesburg", "cape town", "pretoria"],
    zones: ["Africa/Johannesburg"],
  },
  ID: { places: ["jakarta", "yogyakarta", "bandung"], zones: ["Asia/Jakarta"] },
  MY: {
    places: ["kuala lumpur", "petaling jaya"],
    zones: ["Asia/Kuala_Lumpur"],
  },
  SG: { places: ["singapore"], zones: ["Asia/Singapore"] },
  PH: { places: ["manila", "quezon city"], zones: ["Asia/Manila"] },
  TH: { places: ["bangkok", "krung thep"], zones: ["Asia/Bangkok"] },
  VN: {
    places: ["hanoi", "ha noi"],
    zones: ["Asia/Ho_Chi_Minh", "Asia/Saigon"],
  },
  CN: {
    language: "zh",
    places: ["beijing", "shanghai", "peking"],
    zones: ["Asia/Shanghai"],
  },
  JP: {
    language: "ja",
    places: ["tokyo", "kyoto", "osaka"],
    zones: ["Asia/Tokyo"],
  },
  KR: { language: "ko", places: ["seoul", "paju"], zones: ["Asia/Seoul"] },
  BR: {
    language: "pt",
    places: ["sao paulo", "rio de janeiro"],
    zones: ["America/Sao_Paulo"],
  },
  AR: {
    language: "es",
    places: ["buenos aires"],
    zones: ["America/Argentina/Buenos_Aires", "America/Buenos_Aires"],
  },
  MX: {
    language: "es",
    places: ["mexico", "ciudad de mexico"],
    zones: ["America/Mexico_City"],
  },
} as const satisfies Record<string, RegionInfo>;

export type Region = keyof typeof REGIONS;

export const REGION_CODES = Object.keys(REGIONS) as [Region, ...Region[]];

export function isRegion(value: unknown): value is Region {
  return typeof value === "string" && Object.hasOwn(REGIONS, value);
}

/** The region a time zone suggests, or null: a guess the reader can change. */
export function regionForZone(zone: string | null | undefined): Region | null {
  if (!zone) return null;
  return (
    REGION_CODES.find((code) =>
      (REGIONS[code].zones as readonly string[]).includes(zone),
    ) ?? null
  );
}

export function regionInfo(region: Region): RegionInfo {
  return REGIONS[region];
}
