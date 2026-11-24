'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Header from '../components/Header';
import NaverMap, { NaverMapsScript } from '../components/NaverMap';
import SpotDetailCard from '../components/SpotDetailCard';
import SpotPanel from '../components/SpotPanel';
import {
  ALL,
  fetchApprovedSpots,
  filterSpots,
  getCityOptions,
  getDistrictOptions,
  openEatpl,
} from '../lib/spots';

const naverClientId = process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID;

export default function TreeMapPage() {
  const [spots, setSpots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCity, setSelectedCity] = useState(ALL);
  const [selectedDistrict, setSelectedDistrict] = useState(ALL);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSpot, setActiveSpot] = useState(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const [sdkStatus, setSdkStatus] = useState('loading');
  const [spotPositions, setSpotPositions] = useState({});

  // Supabase에서 승인된 트리 스팟 불러오기
  useEffect(() => {
    let active = true;
    fetchApprovedSpots().then((data) => {
      if (!active) return;
      setSpots(data);
      setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const cityOptions = useMemo(() => getCityOptions(spots), [spots]);
  const districtOptions = useMemo(() => getDistrictOptions(spots, selectedCity), [spots, selectedCity]);
  const filteredSpots = useMemo(
    () => filterSpots(spots, { city: selectedCity, district: selectedDistrict, query: searchQuery }),
    [spots, selectedCity, selectedDistrict, searchQuery]
  );

  function handleCityChange(city) {
    setSelectedCity(city);
    setSelectedDistrict(ALL);
  }

  // 카드 클릭 / 마커 클릭 → 선택 + 지도 이동
  const selectSpot = useCallback((spot) => {
    setActiveSpot(spot);
    setFocusRequest((n) => n + 1);
  }, []);

  // 지도가 좌표로 바꾼 결과를 모아 둔다(필터로 숨겨진 스팟도 길찾기에 쓸 수 있게 누적)
  const handlePositionsChange = useCallback((positions) => {
    setSpotPositions((current) => ({ ...current, ...positions }));
  }, []);

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      <NaverMapsScript clientId={naverClientId} onStatusChange={setSdkStatus} />
      {(!naverClientId || sdkStatus === 'error') && (
        <p role="status" className="bg-amber-100 px-4 py-2 text-sm text-stone-900">
          네이버 지도를 불러오지 못했어요. Client ID와 등록된 웹 주소를 확인해 주세요.
        </p>
      )}

      <Header
        cityOptions={cityOptions}
        districtOptions={districtOptions}
        selectedCity={selectedCity}
        selectedDistrict={selectedDistrict}
        onCityChange={handleCityChange}
        onDistrictChange={setSelectedDistrict}
      />

      <main className="flex-1 flex flex-col md:flex-row-reverse overflow-hidden">
        {/* 오른쪽(PC) / 상단(모바일): 네이버 지도 */}
        <section className="relative w-full h-[42vh] md:h-full md:w-3/5 border-b md:border-b-0 md:border-r border-stone-300 shrink-0">
          <NaverMap
            sdkStatus={sdkStatus}
            spots={filteredSpots}
            activeSpot={activeSpot}
            focusRequest={focusRequest}
            onSelectSpot={selectSpot}
            onPositionsChange={handlePositionsChange}
          />
          {activeSpot && (
            <SpotDetailCard
              key={activeSpot.id}
              spot={activeSpot}
              position={spotPositions[activeSpot.id]}
              onOpenStore={openEatpl}
            />
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-4 bg-gradient-to-t from-black/25 to-transparent md:inset-y-0 md:left-auto md:right-0 md:h-auto md:w-4 md:bg-gradient-to-l"
          />
        </section>

        {/* 왼쪽(PC) / 하단(모바일): 트리 사진첩 */}
        <SpotPanel
          spots={filteredSpots}
          loading={loading}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          activeSpotId={activeSpot?.id}
          onSelectSpot={selectSpot}
          onEatpl={openEatpl}
        />
      </main>
    </div>
  );
}
