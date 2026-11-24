import { supabase } from './supabase';

/**
 * Supabase `tree_spots` 행.
 * 아래 optional 필드는 supabase/migrations/20261124000000_tree_spots_optional_fields.sql 로 추가된다.
 * 값이 없으면 UI에서 숨긴다(임의 값 금지).
 *
 * @typedef {Object} TreeSpot
 * @property {number} id
 * @property {string} name
 * @property {string | null} city
 * @property {string | null} district
 * @property {string | null} address
 * @property {string | null} image_url
 * @property {string | null} eatpl_url
 * @property {boolean} is_approved
 * @property {string | null} [exhibit_start]  전시 시작일 (YYYY-MM-DD)
 * @property {string | null} [exhibit_end]    전시 종료일 (YYYY-MM-DD)
 * @property {'cafe' | 'restaurant' | null} [category]
 * @property {string | null} [opening_hours]  예: "매일 10:00–22:00"
 * @property {string[] | null} [image_urls]   추가 사진 (image_url 다음 순서)
 */

export const ALL = '전체';
export const EATPL_HOME_URL = 'https://web.paybooc.ai';

/** 시(city)와 구(district)를 합친 지역 라벨 */
export function formatRegion(spot) {
  return [spot.city, spot.district].filter(Boolean).join(' ');
}

/** 데이터에 실제로 있는 시/도 목록 (맨 앞은 '전체') */
export function getCityOptions(spots) {
  return [ALL, ...new Set(spots.map((s) => s.city).filter(Boolean))];
}

/** 선택된 시/도에 속하는 구/군 목록 (맨 앞은 '전체') */
export function getDistrictOptions(spots, selectedCity) {
  return [
    ALL,
    ...new Set(
      spots
        .filter((s) => selectedCity === ALL || s.city === selectedCity)
        .map((s) => s.district)
        .filter(Boolean)
    ),
  ];
}

/** 지역(시/구) + 검색어 필터 */
export function filterSpots(spots, { city, district, query }) {
  const q = query.trim().toLowerCase();
  return spots.filter((spot) => {
    const matchesCity = city === ALL || spot.city === city;
    const matchesDistrict = district === ALL || spot.district === district;
    const matchesQuery =
      !q ||
      spot.name?.toLowerCase().includes(q) ||
      spot.address?.toLowerCase().includes(q) ||
      spot.city?.toLowerCase().includes(q) ||
      spot.district?.toLowerCase().includes(q);
    return matchesCity && matchesDistrict && matchesQuery;
  });
}

/** 잇플 '동네' 검색 URL (스팟 주변 맛집). 지역 정보가 없으면 null */
export function getNearbyUrl(spot) {
  const city = spot.city?.trim().replace(/특별자치시$|특별시$|광역시$/, '');
  const district = spot.district?.trim();
  const location = [city, district].filter(Boolean).join(' ');
  if (!location) return null;
  const params = new URLSearchParams({ location, keyword: '동네' });
  return `${EATPL_HOME_URL}/place/eatpl-home/search?${params}`;
}

/** 잇플 클릭 로그를 남기고 가게 링크를 새 탭으로 연다 */
export function openEatpl(spot) {
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  supabase
    .from('eatpl_clicks')
    .insert([{ spot_id: spot.id, device_type: isMobile ? 'mobile' : 'pc' }])
    .then(() => {});

  window.open(spot.eatpl_url || EATPL_HOME_URL, '_blank', 'noopener,noreferrer');
}

/** 승인된 스팟 목록 (최신순) */
export async function fetchApprovedSpots() {
  const { data, error } = await supabase
    .from('tree_spots')
    .select('*')
    .eq('is_approved', true)
    .order('id', { ascending: false });
  return error ? [] : data ?? [];
}
