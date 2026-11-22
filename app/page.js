'use client';

import { useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

export default function TreeMapPage() {
  const [spots, setSpots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCity, setSelectedCity] = useState('전체');
  const [selectedDistrict, setSelectedDistrict] = useState('전체');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSpot, setActiveSpot] = useState(null);
  const [modalSpot, setModalSpot] = useState(null);

  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersRef = useRef([]);
  const infoWindowRef = useRef(null);

  // 시(city)와 구(district)를 합쳐서 지역 라벨로 반환
  function formatRegion(spot) {
    return [spot.city, spot.district].filter(Boolean).join(' ');
  }

  // 1. Supabase에서 승인된 트리 스팟 불러오기
  useEffect(() => {
    async function fetchSpots() {
      setLoading(true);
      const { data, error } = await supabase
        .from('tree_spots')
        .select('*')
        .eq('is_approved', true)
        .order('id', { ascending: false });

      if (!error && data) {
        setSpots(data);
      }
      setLoading(false);
    }
    fetchSpots();
  }, []);

  // DB 데이터에서 중복 없는 시(city) 목록 추출
  const cityOptions = ['전체', ...Array.from(new Set(spots.map((s) => s.city).filter(Boolean)))];

  // 선택된 시(selectedCity)에 속하는 중복 없는 구(district) 목록 추출
  const districtOptions = [
    '전체',
    ...Array.from(
      new Set(
        spots
          .filter((s) => selectedCity === '전체' || s.city === selectedCity)
          .map((s) => s.district)
          .filter(Boolean)
      )
    ),
  ];

  function handleCityChange(newCity) {
    setSelectedCity(newCity);
    setSelectedDistrict('전체');
  }

  // 2. 지역(시/구) + 검색어 필터 적용
  const filteredSpots = spots.filter((spot) => {
    const matchesCity = selectedCity === '전체' || spot.city === selectedCity;
    const matchesDistrict = selectedDistrict === '전체' || spot.district === selectedDistrict;

    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      spot.name?.toLowerCase().includes(q) ||
      spot.address?.toLowerCase().includes(q) ||
      spot.city?.toLowerCase().includes(q) ||
      spot.district?.toLowerCase().includes(q);

    return matchesCity && matchesDistrict && matchesQuery;
  });

  // 3. 카카오맵 초기화 및 주소 기반 자동 마커 렌더링
  useEffect(() => {
    if (typeof window === 'undefined' || !window.kakao || !mapContainerRef.current) return;

    window.kakao.maps.load(async () => {
      if (!mapInstanceRef.current) {
        mapInstanceRef.current = new window.kakao.maps.Map(mapContainerRef.current, {
          center: new window.kakao.maps.LatLng(37.5519, 126.9918),
          level: 7,
        });
        infoWindowRef.current = new window.kakao.maps.InfoWindow({ zIndex: 10 });
      }

      const map = mapInstanceRef.current;

      // 기존 마커 제거
      markersRef.current.forEach((m) => m.marker.setMap(null));
      markersRef.current = [];
      infoWindowRef.current?.close();

      const treePin = new window.kakao.maps.MarkerImage(
        '/tree-pin.png',
        new window.kakao.maps.Size(42, 42),
        { offset: new window.kakao.maps.Point(21, 42) }
      );

      const geocoder = window.kakao.maps.services
        ? new window.kakao.maps.services.Geocoder()
        : null;

      // address를 위도/경도로 변환
      const resolveCoords = (spot) =>
        new Promise((resolve) => {
          if (!geocoder || !spot.address) {
            resolve(null);
            return;
          }
          geocoder.addressSearch(spot.address, (result, status) => {
            if (status === window.kakao.maps.services.Status.OK && result[0]) {
              resolve({ lat: Number(result[0].y), lng: Number(result[0].x) });
            } else {
              resolve(null);
            }
          });
        });

      const resolvedList = await Promise.all(
        filteredSpots.map(async (spot) => {
          const coords = await resolveCoords(spot);
          return { spot, coords };
        })
      );

      const bounds = new window.kakao.maps.LatLngBounds();
      let validCount = 0;

      resolvedList.forEach(({ spot, coords }) => {
        if (!coords) return;

        const position = new window.kakao.maps.LatLng(coords.lat, coords.lng);
        const marker = new window.kakao.maps.Marker({
          map,
          position,
          image: treePin,
          clickable: true,
        });

        bounds.extend(position);
        validCount++;

        window.kakao.maps.event.addListener(marker, 'click', () => {
          focusSpotOnMap(spot, position, marker);
          setModalSpot(spot);
        });

        markersRef.current.push({ spotId: spot.id, marker, position });
      });

      if (validCount > 1) {
        map.setBounds(bounds);
      } else if (validCount === 1) {
        map.setCenter(bounds.getSouthWest());
        map.setLevel(4);
      }
    });
  }, [filteredSpots.length, selectedCity, selectedDistrict, searchQuery, loading]);

  // 지도에서 특정 스팟 위치로 이동 + 말풍선 강조
  function focusSpotOnMap(spot, customPos, customMarker) {
    const map = mapInstanceRef.current;
    if (!map) return;

    const found = markersRef.current.find((m) => m.spotId === spot.id);
    const pos = customPos || found?.position;
    const marker = customMarker || found?.marker;

    if (!pos) return;

    setActiveSpot(spot);
    map.panTo(pos);

    if (marker && infoWindowRef.current) {
      infoWindowRef.current.setContent(`
        <div style="padding:10px 14px; min-width:190px; font-family:sans-serif; border-radius:8px;">
          <div style="font-weight:700; font-size:14px; color:#1b3b2b;">🎄 ${spot.name}</div>
          <div style="font-size:11px; color:#57534e; margin-top:3px;">${spot.address}</div>
        </div>
      `);
      infoWindowRef.current.open(map, marker);
    }
  }

  function handleCardClick(spot) {
    focusSpotOnMap(spot);
    if (activeSpot?.id === spot.id) {
      setModalSpot(spot);
    }
  }

  async function handleEatplClick(spot) {
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    supabase
      .from('eatpl_clicks')
      .insert([{ spot_id: spot.id, device_type: isMobile ? 'mobile' : 'pc' }])
      .then(() => {});

    window.open(spot.eatpl_url || 'https://web.paybooc.ai', '_blank', 'noopener,noreferrer');
  }

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      {/* 상단 다크 그린 헤더 */}
      <header className="bg-[#1b3b2b] text-[#f4efe6] px-4 py-3 shadow-md z-20 shrink-0">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* 로고 */}
          <div className="flex items-center gap-2">
            <span className="text-2xl">🎄</span>
            <h1 className="text-xl font-extrabold tracking-tight text-[#e6d5b8]">트리지도</h1>
          </div>

          {/* 시 / 구 드롭다운 + 검색창 영역 */}
          <div className="flex-1 flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-[240px] max-w-2xl">
            <select
              value={selectedCity}
              onChange={(e) => handleCityChange(e.target.value)}
              aria-label="시/도 선택"
              className="px-3.5 py-2 rounded-full bg-[#264e3a] text-[#f4efe6] border border-[#c8a96e]/40 text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#c8a96e] cursor-pointer"
            >
              {cityOptions.map((city) => (
                <option key={city} value={city} className="bg-[#1b3b2b] text-[#f4efe6]">
                  {city === '전체' ? '전체 시/도' : city}
                </option>
              ))}
            </select>

            <select
              value={selectedDistrict}
              onChange={(e) => setSelectedDistrict(e.target.value)}
              aria-label="구/군 선택"
              className="px-3.5 py-2 rounded-full bg-[#264e3a] text-[#f4efe6] border border-[#c8a96e]/40 text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[#c8a96e] cursor-pointer"
            >
              {districtOptions.map((district) => (
                <option key={district} value={district} className="bg-[#1b3b2b] text-[#f4efe6]">
                  {district === '전체' ? '전체 구/군' : district}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="트리 스팟 이름이나 주소를 검색해보세요!"
              className="flex-1 min-w-[160px] px-4 py-2 rounded-full bg-[#e9e3d5] text-stone-900 placeholder-stone-500 text-sm focus:outline-none focus:ring-2 focus:ring-[#c8a96e]"
            />
          </div>
        </div>
      </header>

      {/* 메인 반응형 컨텐츠 영역 */}
      <main className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* 왼쪽(PC) / 상단(모바일): 카카오 지도 영역 */}
        <section className="relative w-full h-[42vh] md:h-full md:w-1/2 border-b md:border-b-0 md:border-r border-stone-300 shrink-0">
          <div ref={mapContainerRef} className="w-full h-full" />

          {activeSpot && (
            <div className="md:hidden absolute bottom-3 left-3 right-3 bg-[#f8f6f0]/95 backdrop-blur border border-stone-300 rounded-xl p-3 shadow-lg flex items-center justify-between gap-3 z-10">
              <div className="min-w-0">
                <p className="text-xs text-[#2d5a42] font-semibold">{formatRegion(activeSpot)}</p>
                <p className="font-bold text-sm truncate">{activeSpot.name}</p>
              </div>
              <button
                onClick={() => setModalSpot(activeSpot)}
                className="px-3.5 py-2 rounded-lg bg-[#1b3b2b] text-[#f4efe6] text-xs font-bold shrink-0"
              >
                자세히 보기
              </button>
            </div>
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-4 bg-gradient-to-t from-black/25 to-transparent md:inset-y-0 md:left-auto md:right-0 md:h-auto md:w-4 md:bg-gradient-to-l"
          />
        </section>

        {/* 오른쪽(PC) / 하단(모바일): 트리 사진 큐레이션 그리드 */}
        <section
          className="flex-1 h-[58vh] md:h-full md:w-1/2 overflow-y-auto p-4 md:p-5 bg-[#f4efe6] bg-cover bg-center bg-no-repeat shadow-[inset_0_8px_12px_-9px_rgba(0,0,0,0.45)] md:shadow-[inset_10px_0_14px_-10px_rgba(0,0,0,0.45)]"
          style={{ backgroundImage: 'url("/red_bg.png")' }}
        >
          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-stone-600">
              엄선된 크리스마스 트리 스팟 <span className="text-[#1b3b2b] font-bold">{filteredSpots.length}곳</span>
              <span className="hidden sm:inline text-stone-400 ml-2">· 사진을 누르면 지도에 표시됩니다</span>
            </p>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3.5">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="aspect-[3/4] rounded-2xl bg-stone-200 animate-pulse" />
              ))}
            </div>
          ) : filteredSpots.length === 0 ? (
            <div className="h-60 flex flex-col items-center justify-center text-stone-500 text-sm">
              조건에 맞는 트리 스팟이 없습니다.
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-6 px-2 pt-3 pb-10">
              {filteredSpots.map((spot, index) => {
                const isSelected = activeSpot?.id === spot.id;
                const angle = [-4, 3, -2, 4, -3, 2][index % 6];
                const offset = [0, 5, 2, 4, 0, 3][index % 6];

                return (
                  <article
                    key={spot.id}
                    onClick={() => handleCardClick(spot)}
                    style={{ rotate: `${angle}deg`, marginTop: `${offset}px` }}
                    className={`group relative aspect-[3/4] self-start overflow-hidden border-4 border-white md:border-[5px] cursor-pointer shadow-[0_4px_10px_rgba(0,0,0,0.28)] transition-all ${
                      isSelected
                        ? 'z-10 ring-2 ring-[#c8a96e]'
                        : 'hover:z-10 hover:-translate-y-0.5 hover:shadow-lg'
                    }`}
                  >
                    <img
                      src={spot.image_url}
                      alt={spot.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />

                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-3.5 pt-12 text-white">
                      <h2 className="font-bold text-sm sm:text-base leading-snug truncate">
                        {spot.name}
                      </h2>

                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {spot.city && (
                          <span className="px-2 py-0.5 rounded-full bg-[#3a2e22]/85 text-[#e6d5b8] text-[10px] font-medium">
                            {spot.city}
                          </span>
                        )}
                        {spot.district && (
                          <span className="px-2 py-0.5 rounded-full bg-[#3a2e22]/85 text-[#e6d5b8] text-[10px] font-medium">
                            {spot.district}
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          focusSpotOnMap(spot);
                          setModalSpot(spot);
                        }}
                        className="mt-2.5 w-full py-1.5 rounded-lg bg-[#1b3b2b]/90 hover:bg-[#264e3a] border border-[#c8a96e]/40 text-[#f4efe6] text-xs font-semibold transition"
                      >
                        트리 상세 & 잇플 보기 →
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* 상세 정보 & 잇플(eat.pl) 전환 모달 */}
      {modalSpot && (
        <div
          onClick={() => setModalSpot(null)}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#f8f6f0] w-full max-w-3xl rounded-3xl overflow-hidden shadow-2xl grid grid-cols-1 md:grid-cols-2 max-h-[90vh] overflow-y-auto"
          >
            <div className="relative h-64 md:h-full min-h-[300px] bg-stone-200">
              <img
                src={modalSpot.image_url}
                alt={modalSpot.name}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="p-6 md:p-7 flex flex-col justify-between relative">
              <button
                onClick={() => setModalSpot(null)}
                aria-label="닫기"
                className="absolute top-4 right-4 w-8 h-8 rounded-full border border-stone-300 flex items-center justify-center text-stone-600 hover:bg-stone-200"
              >
                ✕
              </button>

              <div>
                <p className="text-xs font-semibold text-stone-500">{formatRegion(modalSpot)}</p>
                <h2 className="text-2xl font-extrabold text-stone-900 mt-1">{modalSpot.name}</h2>

                <dl className="mt-6 divide-y divide-stone-200 text-sm">
                  <div className="py-3 grid grid-cols-3 gap-2">
                    <dt className="text-stone-500 font-medium">주소</dt>
                    <dd className="col-span-2 text-stone-800 font-medium">{modalSpot.address}</dd>
                  </div>
                </dl>
              </div>

              <div className="mt-6 pt-2">
                <button
                  type="button"
                  onClick={() => handleEatplClick(modalSpot)}
                  className="w-full py-3.5 px-5 rounded-full bg-[#1b3b2b] hover:bg-[#264e3a] text-[#f4efe6] font-bold text-sm shadow-lg transition flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>실시간 결제 순위 · 웨이팅 피크타임 보기 (eat.pl)</span>
                  <span>↗</span>
                </button>
                <p className="text-[11px] text-center text-stone-400 mt-2">
                  BC카드 데이터 기반 잇플(eat.pl) 상세 페이지로 이동합니다
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}