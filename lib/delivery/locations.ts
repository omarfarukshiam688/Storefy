export type District = {
  key: string;
  label: string;
  aliases: string[];
};

export const DISTRICTS: District[] = [
  // Dhaka Division
  { key: 'dhaka', label: 'Dhaka', aliases: ['dacca', 'dhaka city', 'ঢাকা'] },
  { key: 'faridpur', label: 'Faridpur', aliases: ['ফরিদপুর'] },
  { key: 'gazipur', label: 'Gazipur', aliases: ['গাজীপুর'] },
  { key: 'gopalganj', label: 'Gopalganj', aliases: ['গোপালগঞ্জ'] },
  { key: 'kishoreganj', label: 'Kishoreganj', aliases: ['কিশোরগঞ্জ'] },
  { key: 'madaripur', label: 'Madaripur', aliases: ['মাদারীপুর'] },
  { key: 'manikganj', label: 'Manikganj', aliases: ['মানিকগঞ্জ'] },
  { key: 'munshiganj', label: 'Munshiganj', aliases: ['মুন্সীগঞ্জ'] },
  { key: 'narayanganj', label: 'Narayanganj', aliases: ['নারায়ণগঞ্জ'] },
  { key: 'narsingdi', label: 'Narsingdi', aliases: ['নরসিংদী'] },
  { key: 'rajbari', label: 'Rajbari', aliases: ['রাজবাড়ী'] },
  { key: 'shariatpur', label: 'Shariatpur', aliases: ['শরীয়তপুর'] },
  { key: 'tangail', label: 'Tangail', aliases: ['টাঙ্গাইল'] },
  // Chittagong Division
  { key: 'chittagong', label: 'Chittagong', aliases: ['chattogram', 'chittagong district', 'চট্টগ্রাম'] },
  { key: 'bandarban', label: 'Bandarban', aliases: ['বান্দরবান'] },
  { key: 'brahmanbaria', label: 'Brahmanbaria', aliases: ['ব্রাহ্মণবাড়িয়া'] },
  { key: 'chandpur', label: 'Chandpur', aliases: ['চাঁদপুর'] },
  { key: 'comilla', label: 'Comilla', aliases: ['cumilla', 'কুমিল্লা'] },
  { key: 'coxs_bazar', label: "Cox's Bazar", aliases: ['coxsbazar', 'cox bazar', 'কক্সবাজার'] },
  { key: 'feni', label: 'Feni', aliases: ['ফেনী'] },
  { key: 'khagrachari', label: 'Khagrachari', aliases: ['khagrachhori', 'খাগড়াছড়ি'] },
  { key: 'lakshmipur', label: 'Lakshmipur', aliases: ['লক্ষ্মীপুর'] },
  { key: 'noakhali', label: 'Noakhali', aliases: ['নোয়াখালী'] },
  { key: 'rangamati', label: 'Rangamati', aliases: ['রাঙ্গামাটি'] },
  // Rajshahi Division
  { key: 'rajshahi', label: 'Rajshahi', aliases: ['রাজশাহী'] },
  { key: 'bogura', label: 'Bogura', aliases: ['bogra', 'বগুড়া'] },
  { key: 'joypurhat', label: 'Joypurhat', aliases: ['জয়পুরহাট'] },
  { key: 'naogaon', label: 'Naogaon', aliases: ['নওগাঁ'] },
  { key: 'nawabganj', label: 'Nawabganj', aliases: ['chapainawabganj', 'নবাবগঞ্জ'] },
  { key: 'natore', label: 'Natore', aliases: ['নাটোর'] },
  { key: 'pabna', label: 'Pabna', aliases: ['পাবনা'] },
  { key: 'sirajganj', label: 'Sirajganj', aliases: ['সিরাজগঞ্জ'] },
  // Khulna Division
  { key: 'khulna', label: 'Khulna', aliases: ['খুলনা'] },
  { key: 'bagerhat', label: 'Bagerhat', aliases: ['বাগেরহাট'] },
  { key: 'chuadanga', label: 'Chuadanga', aliases: ['চুয়াডাঙ্গা'] },
  { key: 'jessore', label: 'Jessore', aliases: ['jashore', 'যেশোর'] },
  { key: 'jhenaidah', label: 'Jhenaidah', aliases: ['ঝিনাইদহ'] },
  { key: 'kushtia', label: 'Kushtia', aliases: ['কুষ্টিয়া'] },
  { key: 'magura', label: 'Magura', aliases: ['মাগুরা'] },
  { key: 'meherpur', label: 'Meherpur', aliases: ['মেহেরপুর'] },
  { key: 'narail', label: 'Narail', aliases: ['নড়াইল'] },
  { key: 'satkhira', label: 'Satkhira', aliases: ['সাতক্ষীরা'] },
  // Barishal Division
  { key: 'barishal', label: 'Barishal', aliases: ['barisal', 'বরিশাল'] },
  { key: 'barguna', label: 'Barguna', aliases: ['borguna', 'বরগুনা'] },
  { key: 'bhola', label: 'Bhola', aliases: ['ভোলা'] },
  { key: 'jhalokati', label: 'Jhalokati', aliases: ['jhalokathi', 'ঝালকাঠি'] },
  { key: 'patuakhali', label: 'Patuakhali', aliases: ['পটুয়াখালী'] },
  { key: 'pirojpur', label: 'Pirojpur', aliases: ['পিরোজপুর'] },
  // Sylhet Division
  { key: 'sylhet', label: 'Sylhet', aliases: ['সিলেট'] },
  { key: 'hobiganj', label: 'Hobiganj', aliases: ['habiganj', 'হবিগঞ্জ'] },
  { key: 'moulvibazar', label: 'Moulvibazar', aliases: ['maulvibazar', 'মৌলভীবাজার'] },
  { key: 'sunamganj', label: 'Sunamganj', aliases: ['সুনামগঞ্জ'] },
  // Rangpur Division
  { key: 'rangpur', label: 'Rangpur', aliases: ['রংপুর'] },
  { key: 'dinajpur', label: 'Dinajpur', aliases: ['দিনাজপুর'] },
  { key: 'gaibandha', label: 'Gaibandha', aliases: ['গাইবান্ধা'] },
  { key: 'kurigram', label: 'Kurigram', aliases: ['কুড়িগ্রাম'] },
  { key: 'lalmonirhat', label: 'Lalmonirhat', aliases: ['লালমনিরহাট'] },
  { key: 'nilphamari', label: 'Nilphamari', aliases: ['নীলফামারী'] },
  { key: 'panchagarh', label: 'Panchagarh', aliases: ['পঞ্চগড়'] },
  { key: 'thakurgaon', label: 'Thakurgaon', aliases: ['ঠাকুরগাঁও'] },
  // Mymensingh Division
  { key: 'mymensingh', label: 'Mymensingh', aliases: ['ময়মনসিংহ'] },
  { key: 'jamalpur', label: 'Jamalpur', aliases: ['জামালপুর'] },
  { key: 'netrokona', label: 'Netrokona', aliases: ['netrakona', 'নেত্রকোণা'] },
  { key: 'sherpur', label: 'Sherpur', aliases: ['শেরপুর'] },
];

const KEY_SET = new Set(DISTRICTS.map((d) => d.key));
const ALIAS_MAP = new Map<string, string>();
for (const district of DISTRICTS) {
  for (const alias of district.aliases) {
    ALIAS_MAP.set(normalizeRaw(alias), district.key);
  }
}

/**
 * Normalize a free-form district string for matching.
 * Preserves Unicode letters (English and Bengali) and digits so that
 * Bengali names and spelling variations resolve consistently.
 */
function normalizeRaw(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/**
 * Resolve a free-form district string to its canonical key.
 * Returns null when the input cannot be matched to a known district.
 */
export function getDistrictKey(input: string): string | null {
  const normalized = normalizeRaw(input);
  if (!normalized) return null;
  if (KEY_SET.has(normalized)) return normalized;
  return ALIAS_MAP.get(normalized) ?? null;
}

export function isValidDistrictKey(key: string): boolean {
  return KEY_SET.has(key);
}

export function getDistrictLabel(key: string): string {
  const district = DISTRICTS.find((d) => d.key === key);
  return district ? district.label : key;
}

export const DISTRICT_KEYS = DISTRICTS.map((d) => d.key);

export const DISTRICT_COUNT = DISTRICTS.length;
