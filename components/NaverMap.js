'use client';

import Script from 'next/script';
import { useCallback, useEffect, useRef } from 'react';
import { createInfoWindowContent } from '../lib/infoWindow';
import { clusterPoints } from '../lib/mapGeometry';

const DEFAULT_CENTER = { lat: 37.5519, lng: 126.9918 };
const DEFAULT_ZOOM = 12;
const SINGLE_SPOT_ZOOM = 15;
/** 이 줌 이하에서는 가까운 마커를 클러스터로 묶는다 */
const CLUSTER_MAX_ZOOM = 12;
/** 클러스터 격자 한 칸 크기(px) */
const CLUSTER_CELL_PX = 80;

/**
 * 네이버 지도 SDK를 불러온다. status: 'loading' | 'ready' | 'error'
 * clientId가 없으면 아무것도 렌더하지 않는다(호출 측에서 오류 배너 처리).
 */
export function NaverMapsScript({ clientId, onStatusChange }) {
  if (!clientId) return null;
  return (
    <Script
      id="naver-maps-sdk"
      src={`https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(clientId)}&submodules=gl,geocoder`}
      strategy="afterInteractive"
      onReady={() => onStatusChange(window.naver?.maps?.Map ? 'ready' : 'error')}
      onError={() => onStatusChange('error')}
    />
  );
}

/** 주소 → LatLng (실패하면 null). 같은 주소는 한 번만 요청한다. */
function geocode(maps, cache, address) {
  if (!cache.has(address)) {
    const request = new Promise((resolve) => {
      maps.Service.geocode({ query: address }, (status, result) => {
        const match = result?.v2?.addresses?.[0];
        const lat = Number(match?.y);
        const lng = Number(match?.x);
        resolve(status === maps.Service.Status.OK && Number.isFinite(lat) && Number.isFinite(lng)
          ? new maps.LatLng(lat, lng)
          : null);
      });
    });
    cache.set(address, request);
    request.then((position) => { if (!position) cache.delete(address); });
  }
  return cache.get(address);
}

/** globals.css 토큰(px 값)을 숫자로 읽는다 */
function readPx(element, name) {
  const value = parseFloat(getComputedStyle(element).getPropertyValue(name));
  return Number.isFinite(value) ? value : 0;
}

function createPinElement(title) {
  const el = document.createElement('div');
  el.className = 'map-pin';
  el.title = title ?? '';
  const img = document.createElement('img');
  img.src = '/tree-pin.png';
  img.alt = '';
  el.append(img);
  return el;
}

/** 선택 강조 클래스를 다시 붙여 튀는 애니메이션을 처음부터 재생한다 */
function setPinActive(el, active) {
  el.classList.remove('is-active');
  if (active) {
    void el.offsetWidth; // reflow로 애니메이션 재시작
    el.classList.add('is-active');
  }
}

/**
 * 스팟 마커를 그리는 네이버 지도.
 * - spots: 지도에 표시할 스팟(필터 적용 후)
 * - activeSpot: 선택된 스팟. 해당 마커를 강조하고 클러스터에서 빼서 항상 보이게 한다.
 * - focusRequest: 바뀔 때마다 activeSpot을 지도 정중앙으로 옮기고 정보창을 연다.
 * - onSelectSpot(spot): 마커 클릭 시 호출
 * - onPositionsChange({ [spotId]: {lat, lng} }): 주소를 좌표로 바꾼 결과 (길찾기 링크용)
 */
export default function NaverMap({ sdkStatus, spots, activeSpot, focusRequest, onSelectSpot, onPositionsChange }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const infoWindowRef = useRef(null);
  /** spotId → { spot, marker, el, position, listener } */
  const entriesRef = useRef(new Map());
  const clusterMarkersRef = useRef([]);
  const activeIdRef = useRef(null);
  const geocodeCacheRef = useRef(new Map());
  const onSelectRef = useRef(onSelectSpot);
  const onPositionsRef = useRef(onPositionsChange);

  useEffect(() => {
    onSelectRef.current = onSelectSpot;
    onPositionsRef.current = onPositionsChange;
  }, [onSelectSpot, onPositionsChange]);

  /** 하단 카드에 가리지 않도록 쓰는 지도 여백 */
  const getPadding = useCallback(() => {
    const el = containerRef.current;
    const edge = readPx(el, '--map-inset-edge');
    return { top: edge, right: edge, bottom: readPx(el, '--map-inset-bottom'), left: edge };
  }, []);

  /** 현재 줌에 맞게 마커/클러스터 표시를 다시 계산한다 */
  const updateClusters = useCallback(() => {
    const map = mapRef.current;
    const maps = window.naver?.maps;
    if (!map || !maps) return;

    for (const cluster of clusterMarkersRef.current) {
      maps.Event.removeListener(cluster.listener);
      cluster.marker.setMap(null);
    }
    clusterMarkersRef.current = [];

    const entries = entriesRef.current;
    const show = (entry, visible) => {
      const target = visible ? map : null;
      if (entry.marker.getMap() !== target) entry.marker.setMap(target);
    };

    if (map.getZoom() > CLUSTER_MAX_ZOOM) {
      for (const entry of entries.values()) show(entry, true);
      return;
    }

    const clusterable = [];
    for (const entry of entries.values()) {
      if (entry.spot.id === activeIdRef.current) show(entry, true);
      else clusterable.push({ id: entry.spot.id, lat: entry.position.lat(), lng: entry.position.lng() });
    }

    const size = readPx(containerRef.current, '--size-cluster');
    for (const group of clusterPoints(clusterable, map.getZoom(), CLUSTER_CELL_PX)) {
      if (group.ids.length === 1) {
        show(entries.get(group.ids[0]), true);
        continue;
      }
      const members = group.ids.map((id) => entries.get(id));
      members.forEach((entry) => show(entry, false));

      const el = document.createElement('div');
      el.className = 'map-cluster';
      el.textContent = String(members.length);
      el.title = `트리 스팟 ${members.length}곳`;
      const marker = new maps.Marker({
        map,
        position: new maps.LatLng(group.lat, group.lng),
        icon: { content: el, size: new maps.Size(size, size), anchor: new maps.Point(size / 2, size / 2) },
        zIndex: 50,
      });
      const listener = maps.Event.addListener(marker, 'click', () => {
        const bounds = new maps.LatLngBounds();
        members.forEach((entry) => bounds.extend(entry.position));
        const samePlace = members.every((entry) => entry.position.equals(members[0].position));
        if (samePlace) {
          map.setCenter(members[0].position);
          map.setZoom(CLUSTER_MAX_ZOOM + 1);
        } else {
          map.fitBounds(bounds, getPadding());
        }
      });
      clusterMarkersRef.current.push({ marker, listener });
    }
  }, [getPadding]);

  // 지도 + 정보창 생성 (한 번)
  useEffect(() => {
    if (sdkStatus !== 'ready' || !containerRef.current || mapRef.current) return;
    const maps = window.naver?.maps;
    if (!maps?.Map) return;

    const styleId = process.env.NEXT_PUBLIC_NAVER_MAP_STYLE_ID;
    const map = new maps.Map(containerRef.current, {
      center: new maps.LatLng(DEFAULT_CENTER.lat, DEFAULT_CENTER.lng),
      zoom: DEFAULT_ZOOM,
      ...(styleId ? { gl: true, customStyleId: styleId } : {}),
    });
    mapRef.current = map;
    infoWindowRef.current = new maps.InfoWindow({
      zIndex: 10,
      borderWidth: 0,
      backgroundColor: 'transparent',
      disableAnchor: true,
      // 선택 마커가 1.35배로 커지므로 그만큼 말풍선을 위로 띄운다
      pixelOffset: new maps.Point(0, -Math.round(readPx(containerRef.current, '--size-map-pin') * 0.35)),
    });
    maps.Event.addListener(map, 'zoom_changed', updateClusters);
  }, [sdkStatus, updateClusters]);

  // 스팟 마커 (spots가 바뀔 때마다 다시 그림)
  useEffect(() => {
    const map = mapRef.current;
    const maps = window.naver?.maps;
    if (sdkStatus !== 'ready' || !map || !maps) return;

    let cancelled = false;
    const entries = new Map();
    const pinSize = readPx(containerRef.current, '--size-map-pin');

    async function showSpots() {
      const results = await Promise.all(spots.map(async (spot) => {
        const address = spot.address?.trim();
        if (!address || !maps.Service) return null;
        const position = await geocode(maps, geocodeCacheRef.current, address);
        return position ? { spot, position } : null;
      }));
      if (cancelled) return;

      const bounds = new maps.LatLngBounds();
      for (const result of results) {
        if (!result) continue;
        const { spot, position } = result;
        const el = createPinElement(spot.name);
        const marker = new maps.Marker({
          map: null, // 표시 여부는 updateClusters가 정한다
          position,
          title: spot.name,
          icon: { content: el, size: new maps.Size(pinSize, pinSize), anchor: new maps.Point(pinSize / 2, pinSize) },
        });
        const listener = maps.Event.addListener(marker, 'click', () => onSelectRef.current(spot));
        bounds.extend(position);
        entries.set(spot.id, { spot, marker, el, position, listener });

        if (spot.id === activeIdRef.current) {
          el.classList.add('is-active');
          marker.setZIndex(100);
        }
      }
      entriesRef.current = entries;
      onPositionsRef.current?.(Object.fromEntries(
        [...entries.values()].map(({ spot, position }) => [spot.id, { lat: position.lat(), lng: position.lng() }])
      ));

      if (entries.size > 1) {
        map.fitBounds(bounds, getPadding());
      } else if (entries.size === 1) {
        const [only] = entries.values();
        map.setZoom(SINGLE_SPOT_ZOOM);
        map.setCenter(only.position);
      }
      updateClusters();
    }

    showSpots();
    return () => {
      cancelled = true;
      for (const { marker, listener } of entries.values()) {
        maps.Event.removeListener(listener);
        marker.setMap(null);
      }
      entriesRef.current = new Map();
      for (const cluster of clusterMarkersRef.current) {
        maps.Event.removeListener(cluster.listener);
        cluster.marker.setMap(null);
      }
      clusterMarkersRef.current = [];
      infoWindowRef.current?.close();
    };
  }, [sdkStatus, spots, getPadding, updateClusters]);

  // 선택 마커 강조 (클러스터에서 빼고 맨 앞으로)
  const activeId = activeSpot?.id ?? null;
  useEffect(() => {
    const previousId = activeIdRef.current;
    activeIdRef.current = activeId;
    const entries = entriesRef.current;

    const previous = entries.get(previousId);
    if (previous && previousId !== activeId) {
      setPinActive(previous.el, false);
      previous.marker.setZIndex(0);
    }
    const current = entries.get(activeId);
    if (current) {
      setPinActive(current.el, true);
      current.marker.setZIndex(100);
    }
    updateClusters();
  }, [activeId, focusRequest, updateClusters]);

  // 선택된 스팟으로 이동(하단 카드 오프셋) + 정보창
  useEffect(() => {
    const map = mapRef.current;
    const maps = window.naver?.maps;
    if (!map || !maps || !activeSpot || !focusRequest) return;
    const found = entriesRef.current.get(activeSpot.id);
    if (!found) return;

    // 선택한 마커는 지도 정중앙에 둔다 (하단 카드는 지도 아래쪽에 있어 가리지 않는다)
    map.panTo(found.position);
    if (infoWindowRef.current) {
      infoWindowRef.current.setContent(createInfoWindowContent(activeSpot));
      infoWindowRef.current.open(map, found.marker);
    }
    // focusRequest가 바뀔 때(카드/마커 클릭)만 이동한다. 필터 변경으로 마커를 다시 그려도 정보창을 다시 열지 않는다(기존 동작).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);

  return <div ref={containerRef} className="w-full h-full" />;
}
