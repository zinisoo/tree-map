'use client';

import Script from 'next/script';
import { useEffect, useRef } from 'react';
import { createInfoWindowContent } from '../lib/infoWindow';

const DEFAULT_CENTER = { lat: 37.5519, lng: 126.9918 };
const DEFAULT_ZOOM = 12;
const SINGLE_SPOT_ZOOM = 15;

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

/**
 * 스팟 마커를 그리는 네이버 지도.
 * - spots: 지도에 표시할 스팟(필터 적용 후)
 * - activeSpot / focusRequest: 선택된 스팟. focusRequest가 바뀔 때마다 그 스팟으로 이동하고 정보창을 연다.
 * - onSelectSpot(spot): 마커 클릭 시 호출
 */
export default function NaverMap({ sdkStatus, spots, activeSpot, focusRequest, onSelectSpot }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const infoWindowRef = useRef(null);
  const markersRef = useRef([]);
  const geocodeCacheRef = useRef(new Map());
  const onSelectRef = useRef(onSelectSpot);

  useEffect(() => {
    onSelectRef.current = onSelectSpot;
  }, [onSelectSpot]);

  // 지도 + 정보창 생성 (한 번)
  useEffect(() => {
    if (sdkStatus !== 'ready' || !containerRef.current || mapRef.current) return;
    const maps = window.naver?.maps;
    if (!maps?.Map) return;

    const styleId = process.env.NEXT_PUBLIC_NAVER_MAP_STYLE_ID;
    mapRef.current = new maps.Map(containerRef.current, {
      center: new maps.LatLng(DEFAULT_CENTER.lat, DEFAULT_CENTER.lng),
      zoom: DEFAULT_ZOOM,
      ...(styleId ? { gl: true, customStyleId: styleId } : {}),
    });
    infoWindowRef.current = new maps.InfoWindow({
      zIndex: 10,
      borderWidth: 0,
      backgroundColor: 'transparent',
      disableAnchor: true,
    });
  }, [sdkStatus]);

  // 스팟 마커 (spots가 바뀔 때마다 다시 그림)
  useEffect(() => {
    const map = mapRef.current;
    const maps = window.naver?.maps;
    if (sdkStatus !== 'ready' || !map || !maps) return;

    let cancelled = false;
    const markers = [];
    const icon = {
      url: '/tree-pin.png',
      size: new maps.Size(42, 42),
      scaledSize: new maps.Size(42, 42),
      anchor: new maps.Point(21, 42),
    };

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
        const marker = new maps.Marker({ map, position, icon, title: spot.name });
        const listener = maps.Event.addListener(marker, 'click', () => onSelectRef.current(spot));
        bounds.extend(position);
        markers.push({ spotId: spot.id, marker, position, listener });
      }
      markersRef.current = markers;

      if (markers.length > 1) map.fitBounds(bounds);
      else if (markers.length === 1) {
        map.setCenter(markers[0].position);
        map.setZoom(SINGLE_SPOT_ZOOM);
      }
    }

    showSpots();
    return () => {
      cancelled = true;
      for (const { marker, listener } of markers) {
        maps.Event.removeListener(listener);
        marker.setMap(null);
      }
      markersRef.current = [];
      infoWindowRef.current?.close();
    };
  }, [sdkStatus, spots]);

  // 선택된 스팟으로 이동 + 정보창
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activeSpot || !focusRequest) return;
    const found = markersRef.current.find((m) => m.spotId === activeSpot.id);
    if (!found) return;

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
