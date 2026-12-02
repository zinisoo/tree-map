// k-skill 잇플 스킬(bccard-eatpl-search) 호출 → 매장 상세 URL(merUrl) 반환
const PROXY = 'https://k-skill-proxy.nomadamas.org/v1/bccard-eatpl/search';

async function search(params) {
  try {
    const res = await fetch(`${PROXY}?${new URLSearchParams(params)}`, { next: { revalidate: 86400 } });
    if (!res.ok) return [];
    return (await res.json()).items ?? [];
  } catch {
    return [];
  }
}

// "서울 용산구 한강대로52길 25-14 1층" → "한강대로52길 25-14" (시·도/구 표기 차이를 피함)
const road = (address = '') => address.match(/(\S+(?:로|길))\s+(\d+(?:-\d+)?)/)?.slice(1).join(' ');
const norm = (s = '') => s.replace(/[\s()·]/g, '').toLowerCase();
// 등록 상호가 표시 이름과 달라서(스웨이 커피 스테이션 ↔ 스웨이) 연속 2글자가 겹치면 같은 매장으로 봄
const similar = (a, b) => {
  const x = norm(a);
  const y = norm(b);
  for (let i = 0; i < x.length - 1; i++) if (y.includes(x.slice(i, i + 2))) return true;
  return false;
};
const pick = (items, name) => items.find((i) => similar(name, i.merNm)) ?? (items.length === 1 ? items[0] : null);

export async function GET(request) {
  const p = new URL(request.url).searchParams;
  const name = p.get('name')?.trim();
  const address = p.get('address')?.trim();
  const city = p.get('city')?.trim();
  const district = p.get('district')?.trim();
  if (!name) return Response.json({ merUrl: null }, { status: 400 });

  // 1) 도로명주소로 검색 → 같은 구 → 이름 비슷한 매장
  const key = road(address);
  let items = key ? await search({ location: key }) : [];
  const sameDistrict = district ? items.filter((i) => i.merAddr?.includes(district)) : [];
  if (sameDistrict.length) items = sameDistrict;
  let match = pick(items, name);

  // 2) 없으면 이름 + 지역으로 검색
  if (!match) match = pick(await search({ merNm: name, location: [city, district].filter(Boolean).join(' ') }), name);

  const merUrl = match?.merUrl?.startsWith('https://web.paybooc.ai/') ? match.merUrl : null;
  return Response.json({ merUrl });
}
