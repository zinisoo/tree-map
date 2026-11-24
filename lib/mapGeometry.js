/**
 * 지도 계산 유틸 (네이버 SDK 없이 동작하는 순수 함수).
 * 네이버 지도 v3 기본 투영(Web Mercator, 256px 타일)과 같은 좌표계를 쓴다.
 */

const TILE_SIZE = 256;

/** 위경도 → 해당 줌에서의 월드 픽셀 좌표 */
export function latLngToWorld(lat, lng, zoom) {
  const scale = TILE_SIZE * 2 ** zoom;
  const sin = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return {
    x: ((lng + 180) / 360) * scale,
    y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * scale,
  };
}

/** 월드 픽셀 좌표 → 위경도 */
export function worldToLatLng(x, y, zoom) {
  const scale = TILE_SIZE * 2 ** zoom;
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(Math.sinh(n));
  return { lat, lng };
}

/**
 * 화면 아래쪽 inset(px)만큼 가려질 때, 점이 "보이는 영역의 중앙"에 오도록 하는 지도 중심.
 * 보이는 영역의 중앙은 실제 중앙보다 inset/2 위에 있으므로 중심을 inset/2 아래로 내린다.
 */
export function centerWithBottomInset(lat, lng, zoom, insetPx) {
  const p = latLngToWorld(lat, lng, zoom);
  return worldToLatLng(p.x, p.y + insetPx / 2, zoom);
}

/**
 * 격자 기반 클러스터링. 같은 격자 칸(cellSize px)에 들어간 점끼리 묶는다.
 * 격자를 월드 좌표에 고정하므로 지도를 옮겨도 결과가 같고, 줌이 바뀔 때만 다시 계산하면 된다.
 *
 * @param {{id: any, lat: number, lng: number}[]} points
 * @returns {{ids: any[], lat: number, lng: number}[]} 2개 이상 묶인 클러스터와 1개짜리 단독 점
 */
export function clusterPoints(points, zoom, cellSize) {
  const cells = new Map();
  for (const point of points) {
    const { x, y } = latLngToWorld(point.lat, point.lng, zoom);
    const key = `${Math.floor(x / cellSize)}:${Math.floor(y / cellSize)}`;
    const cell = cells.get(key);
    if (cell) cell.push(point);
    else cells.set(key, [point]);
  }
  return [...cells.values()].map((members) => ({
    ids: members.map((m) => m.id),
    lat: members.reduce((sum, m) => sum + m.lat, 0) / members.length,
    lng: members.reduce((sum, m) => sum + m.lng, 0) / members.length,
  }));
}
