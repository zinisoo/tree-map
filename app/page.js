'use client';

import Script from 'next/script';
import { createPortal } from 'react-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';

// 인앱 웹뷰는 새 창을 열 때 유입 경로(Referer)를 잃기 쉬움
// 알려진 앱 + 안드로이드 웹뷰(; wv)) + Safari 표기가 없는 iOS 웹뷰(에브리타임·스레드 등)
const IN_APP_UA = /KAKAOTALK|Instagram|FBAN|FBAV|NAVER\(inapp|Line\/|; wv\)/i;
const IOS_WEBVIEW_UA = /(iPhone|iPad).*AppleWebKit(?!.*Safari)/i;
const isInApp = () =>
  typeof navigator !== 'undefined' &&
  (IN_APP_UA.test(navigator.userAgent) || IOS_WEBVIEW_UA.test(navigator.userAgent));

export default function TreeMapPage() {
  const [spots, setSpots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedCity, setSelectedCity] = useState('전체');
  const [selectedDistrict, setSelectedDistrict] = useState('전체');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeSpot, setActiveSpot] = useState(null);
  const [eatplUrl, setEatplUrl] = useState(null);
  // 인앱이면 매장정보를 같은 창으로 열어 Referer 유지 (서버 렌더와 어긋나지 않게 마운트 후 판별)
  const [inApp, setInApp] = useState(false);
  useEffect(() => setInApp(isInApp()), []);
  const [mobilePopup, setMobilePopup] = useState(null);
  // 모바일 사진 목록 패널 높이 단계: 0 = 접힘(핸들만), 1 = 기본, 2 = 펼침
  const [panelLevel, setPanelLevel] = useState(1);
  const photosExpanded = panelLevel === 2;
  
  const naverClientId = process.env.NEXT_PUBLIC_NAVER_MAP_CLIENT_ID;
  const [sdkStatus, setSdkStatus] = useState('loading');
  const geocodeCacheRef = useRef(new Map());
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersRef = useRef([]);
  const infoWindowRef = useRef(null);
  const infoResizeObserverRef = useRef(null);
  const handleStartY = useRef(null);
  const dragStartHeightRef = useRef(0);
  const photoPanelRef = useRef(null);
  const [dragHeight, setDragHeight] = useState(null);
  const hasLoadedMarkersRef = useRef(false);

  // 시(city)와 구(district)를 합쳐서 지역 라벨로 반환
  function formatRegion(spot) {
    return [spot.city, spot.district].filter(Boolean).join(' ');
  }

  // 인앱 브라우저로 들어오면 외부 브라우저로 다시 열기 (카톡: 전 기기, 그 외: 안드로이드만 가능)
  useEffect(() => {
    if (!isInApp() || sessionStorage.getItem('escapedInApp')) return;
    sessionStorage.setItem('escapedInApp', '1');
    const ua = navigator.userAgent;
    const url = location.href;
    if (/KAKAOTALK/i.test(ua)) {
      location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(url);
    } else if (/Android/i.test(ua)) {
      location.href = `intent://${url.replace(/^https?:\/\//, '')}#Intent;scheme=https;package=com.android.chrome;end`;
    }
  }, []);

  // 스팟을 고르면 잇플 스킬로 매장 상세 URL 조회 (클릭 전에 받아둬야 팝업 차단 안 됨)
  useEffect(() => {
    setEatplUrl(null);
    if (!activeSpot?.name) return;
    let active = true;
    const params = new URLSearchParams({
      name: activeSpot.name,
      address: activeSpot.address ?? '',
      city: activeSpot.city ?? '',
      district: activeSpot.district ?? '',
    });
    fetch(`/api/eatpl?${params}`)
      .then((res) => res.json())
      .then((data) => { if (active) setEatplUrl(data.merUrl); })
      .catch(() => {});
    return () => { active = false; };
  }, [activeSpot]);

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
  const filteredSpots = useMemo(() => spots.filter((spot) => {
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
  }), [spots, selectedCity, selectedDistrict, searchQuery]);

  function focusSpotOnMap(spot, customPos, customMarker) {
    const map = mapInstanceRef.current;
    if (!map) return;

    const found = markersRef.current.find((m) => m.spotId === spot.id);
    const pos = customPos || found?.position;
    const marker = customMarker || found?.marker;

    if (!pos) return;

    setActiveSpot(spot);
    if (window.innerWidth < 768) {
      const projection = map.getProjection();
      const pin = projection.fromCoordToOffset(pos);
      const center = projection.fromOffsetToCoord(
        new window.naver.maps.Point(pin.x, pin.y - 50)
      );

      map.setCenter(center);
    } else {
      map.panTo(pos);
    }
    if (marker && infoWindowRef.current) {
      const content = document.createElement('div');
      content.style.cssText = 'position:relative;padding:10px 14px;min-width:190px;font-family:sans-serif;background:#fff;border:1px solid #d6d3d1;border-radius:6px;box-shadow:0 2px 8px rgba(0,0,0,0.18);margin-bottom:10px ';
      if (window.innerWidth < 768) {
        content.style.marginBottom = '10px';
      }
      const hat = document.createElement('img');
      hat.src = '/santa-hat.png';
      hat.alt = '';
      hat.style.cssText = 'position:absolute;right:-15px;top:-20px;width:40px;transform:rotate(-10deg);pointer-events:none;user-select:none';
      const arrow = document.createElement('div');
      arrow.style.cssText = 'position:absolute;left:50%;bottom:-7px;width:12px;height:12px;background:#fff;border-right:1px solid #d6d3d1;border-bottom:1px solid #d6d3d1;transform:translateX(-50%) rotate(45deg)';
      const name = document.createElement('div');
      name.style.cssText = 'font-weight:700;font-size:14px;color:#1b3b2b';
      name.textContent = spot.name ?? '';
      const address = document.createElement('div');
      address.style.cssText = 'font-size:11px;color:#57534e;margin-top:3px';
      address.textContent = spot.address ?? '';
      name.className = 'hidden md:block';
      address.className = 'hidden md:block';
      const mobileContent = document.createElement('div');
      mobileContent.className = 'md:hidden w-[min(240px,68vw)]';
      content.append(name, address, mobileContent, arrow, hat);
      setMobilePopup(mobileContent);
      infoWindowRef.current.setContent(content);

      infoWindowRef.current.open(map, marker);

      // 모바일 내용은 React 포털로 나중에 채워져서 박스가 아래로 늘어나며 핀을 가림.
      // 크기가 바뀌면 다시 열어 핀 위에 위치를 다시 계산하게 함
      infoResizeObserverRef.current?.disconnect();
      const infoWindow = infoWindowRef.current;
      let lastHeight = content.offsetHeight;
      const observer = new ResizeObserver(() => {
        const height = content.offsetHeight;
        if (height === lastHeight || !content.isConnected) return;
        lastHeight = height;
        infoWindow.open(map, marker);
      });
      observer.observe(content);
      infoResizeObserverRef.current = observer;
    } else {
      setMobilePopup(null);
    }
  }

  useEffect(() => {
    if (sdkStatus !== 'ready' || !mapContainerRef.current) return;
    const maps = window.naver?.maps;
    if (!maps?.Map) return;

    if (!mapInstanceRef.current) {
      const styleId = process.env.NEXT_PUBLIC_NAVER_MAP_STYLE_ID;
      mapInstanceRef.current = new maps.Map(mapContainerRef.current, {
        center: new maps.LatLng(37.5512, 126.9883),
        zoom: 11,
        ...(styleId ? { gl: true, customStyleId: styleId } : {}),
      });
      infoWindowRef.current = new maps.InfoWindow({
        zIndex: 10,
        borderWidth: 0,
        backgroundColor: 'transparent',
        disableAnchor: true,
      });
    }

    const map = mapInstanceRef.current;
    let cancelled = false;
    const markers = [];
    const bounds = new maps.LatLngBounds();
    const icon = {
      url: '/tree-pin.png',
      size: new maps.Size(100, 100),
      scaledSize: new maps.Size(36, 50),
      anchor: new maps.Point(18 , 50),
    };

    async function showSpots() {
      const results = await Promise.all(filteredSpots.map(async (spot) => {
        const address = spot.address?.trim();
        if (!address || !maps.Service) return null;
        const cache = geocodeCacheRef.current;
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
        const position = await cache.get(address);
        return position ? { spot, position } : null;
      }));

      if (cancelled) return;
      for (const result of results) {
        if (!result) continue;
        const { spot, position } = result;
        const marker = new maps.Marker({ map, position, icon, title: spot.name });
        const listener = maps.Event.addListener(marker, 'click', () => {
          focusSpotOnMap(spot, position, marker);
        });
        bounds.extend(position);
        markers.push({ spotId: spot.id, marker, position, listener });
      }
      markersRef.current = markers;

      if (markers.length === 0) return;

      if (!hasLoadedMarkersRef.current) {
        hasLoadedMarkersRef.current = true;
        return;
      }

      if (markers.length > 1) {
        map.fitBounds(bounds);
      } else {
        map.setCenter(markers[0].position);
        map.setZoom(15);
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
  }, [sdkStatus, filteredSpots]);

  function handleCardClick(spot) {
    if (!photosExpanded) {
      focusSpotOnMap(spot);
      return;
    }

    // 모바일에서 목록을 펼친 상태면 접어서 지도가 잘 보이게 하고,
    // 지도 영역 크기가 바뀐 뒤에 트리 위치로 이동
    // (패널이 접히는 애니메이션이 끝난 뒤 이동)
    setPanelLevel(1);
    setTimeout(() => focusSpotOnMap(spot), 360);
  }

  // 클릭 기록만 남기고 이동은 <a> 링크가 처리 (로컬 테스트는 기록 안 함)
  function logEatplClick(spot) {
    if (location.hostname === 'localhost') return;
    const isMobile = window.innerWidth < 768;
    supabase
      .from('eatpl_clicks')
      .insert([{ spot_id: spot.id, device_type: isMobile ? 'mobile' : 'pc' }])
      .then(() => {});
  }

  return (
    <div className="flex flex-col h-screen overflow-hidden">
      {naverClientId && (
        <Script
          id="naver-maps-sdk"
          src={`https://oapi.map.naver.com/openapi/v3/maps.js?ncpKeyId=${encodeURIComponent(naverClientId)}&submodules=gl,geocoder`}
          strategy="afterInteractive"
          onReady={() => setSdkStatus(window.naver?.maps?.Map ? 'ready' : 'error')}
          onError={() => setSdkStatus('error')}
        />
      )}
      {(!naverClientId || sdkStatus === 'error') && (
        <p role="status" className="bg-amber-100 px-4 py-2 text-sm text-stone-900">
          네이버 지도를 불러오지 못했어요. Client ID와 등록된 웹 주소를 확인해 주세요.
        </p>
      )}

      {/* 상단 다크 그린 헤더 */}
      <header className="tree-map-header relative overflow-hidden bg-[#1b3b2b] text-[#f4efe6] px-4 py-1.5 md:py-3 shadow-md z-20 shrink-0">
        <div
          aria-hidden="true"
          style={{ position: 'absolute', inset: 0, zIndex: 0, overflow: 'hidden', pointerEvents: 'none' }}
        >
          <span
            className="tree-map-sleigh"
            style={{ position: 'absolute', top: '50%', width: 96 }}
          >
            <img src="/santa-sleigh.png" alt="" className="sleigh-frame-one" />
            <img src="/santa-sleigh-2.png" alt="" className="sleigh-frame-two" />
          </span>

          <style>{`
            .tree-map-sleigh {
              left: 100%;
              animation: tree-map-fly 40s linear infinite;
            }

            @keyframes tree-map-fly {
              0% { left: 100%; transform: translateY(-50%); }
              22.5% { left: 50%; transform: translateY(calc(-50% - 3px)); }
              45%, 100% { left: -96px; transform: translateY(-50%); }
            }

            @media (prefers-reduced-motion: reduce) {
              .tree-map-sleigh {
                animation: none;
                left: auto;
                right: 8px;
                transform: translateY(-50%);
              }
            }
            .sleigh-frame-one,
            .sleigh-frame-two {
              display: block;
              width: 100%;
            }

            .sleigh-frame-two {
              position: absolute;
              inset: 0;
              opacity: 0;
            }

            @media (prefers-reduced-motion: no-preference) {
              .sleigh-frame-one {
                animation: sleigh-step 0.36s step-end infinite;
              }

              .sleigh-frame-two {
                animation: sleigh-step 0.36s step-end infinite reverse;
              }
            }

            @keyframes sleigh-step {
              0% { opacity: 1; }
              50%, 100% { opacity: 0; }
            }
          `}</style>
        </div>
        <div className="relative z-10 max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* 로고 */}
          <h1
            className="flex shrink-0 items-center gap-1.5 text-xl md:gap-2 md:text-2xl font-normal text-[#e6d5b8]"
            style={{ fontFamily: '"Cloud Sofa", sans-serif' }}
          >
            TREE MAP
            <img
              src="/title_icon.png"
              alt=""
              aria-hidden="true"
              className="h-8 w-8 md:h-10 md:w-10 object-contain -translate-x-2"
            />
          </h1>
        </div>
      </header>

      {/* 메인 반응형 컨텐츠 영역 */}
      <main className="flex-1 flex flex-col md:flex-row-reverse overflow-hidden">
        {/* 왼쪽(PC) / 상단(모바일): 카카오 지도 영역 */}
        <section className="relative w-full min-h-0 flex-1 md:flex-none md:h-full md:w-3/5 border-b md:border-b-0 md:border-r border-stone-300 shrink-0">
          <div ref={mapContainerRef} className="w-full h-full" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 z-5 hidden w-3 md:block"
            style={{
              background: 'linear-gradient(to right, rgba(0, 0, 0, 0.25), transparent)',
            }}
          />
          {activeSpot && (() => {
            const city = activeSpot.city?.trim().replace(/특별자치시$|특별시$|광역시$/, '');
            const district = activeSpot.district?.trim();
            const location = [city, district].filter(Boolean).join(' ');
            const params = new URLSearchParams({ location, keyword: '동네' });
            const nearbyUrl = `https://web.paybooc.ai/place/eatpl-home/search?${params}`;
            const category = String(activeSpot.category ?? '').trim();
            const categoryIcon = /카페|cafe/i.test(category) ? 'cafe' : /식당|음식점|restaurant/i.test(category) ? 'restaurant' : null;

            const details = (
              <>
              <h2 className="flex items-center gap-1.5 text-sm font-bold sm:text-base">
                <span className="min-w-0 break-words">{activeSpot.name}</span>
                {categoryIcon && (
                  <span role="img" aria-label={categoryIcon === 'cafe' ? '카페' : '식당'} className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-[#1b3b2b] text-white">
                    <svg aria-hidden="true" viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      {categoryIcon === 'cafe' ? (
                        <path d="M5 5h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V5Zm12 1h2a2 2 0 0 1 0 4h-2M3 18h18" />
                      ) : (
                        <path d="M4 4v6a3 3 0 0 0 6 0V4M7 4v16m10 0v-7m0 0c-2 0-3-2-3-4s1-5 3-5 3 3 3 5-1 4-3 4Z" />
                      )}
                    </svg>
                  </span>
                )}
              </h2>
              <p className="mt-0.5 break-words text-xs text-stone-600">
                {activeSpot.address || formatRegion(activeSpot)}
              </p>

              <div className="mt-2 flex flex-wrap items-center gap-2">
              {(eatplUrl || activeSpot.eatpl_url?.trim()) && (
                <a
                  href={eatplUrl || activeSpot.eatpl_url}
                  target={inApp ? '_self' : '_blank'}
                  rel="noopener"
                  referrerPolicy="strict-origin-when-cross-origin"
                  onClick={() => logEatplClick(activeSpot)}
                  className="rounded-full bg-[#1b3b2b] whitespace-nowrap px-2 md:px-3 py-1.5 text-xs font-semibold text-white"
                >
                  매장정보
                </a>
              )}

                {location && (
                  <a
                    href={nearbyUrl}
                    target="_blank"
                    rel="noopener"
                    referrerPolicy="strict-origin-when-cross-origin" 
                    className="rounded-full border border-[#1b3b2b]/30 whitespace-nowrap px-2 md:px-3 py-1.5 text-xs font-semibold text-[#1b3b2b]"
                  >
                    이 트리 주변 맛집 찾기 ↗
                  </a>
                )}
                <span className="basis-full text-[10px] text-stone-400 md:basis-auto md:ml-auto">eat.pl 잇플 · BC카드 결제 데이터 기반</span>
              </div>
              </>
            );

            return (
              <>
                {mobilePopup && createPortal(
                  <div className="relative text-stone-900">
                    <button
                      type="button"
                      aria-label="닫기"
                      className="absolute -right-1 -top-1 size-6 rounded-full text-stone-500"
                      onClick={() => {
                        setActiveSpot(null);
                        setMobilePopup(null);
                        infoWindowRef.current?.close();
                      }}
                    >
                      ×
                    </button>
                    <div className="pr-5">{details}</div>
                  </div>,
                  mobilePopup
                )}
                <aside className={`absolute inset-x-3 bottom-8 z-20 mx-auto ${mobilePopup ? 'hidden md:flex' : 'flex'} max-w-xl gap-3 rounded-2xl border border-stone-200 bg-white p-3 text-stone-900 shadow-lg sm:p-4`}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveSpot(null);
                      infoWindowRef.current?.close();
                    }}
                    aria-label="닫기"
                    className="absolute right-2 top-2 flex size-7 items-center justify-center rounded-full text-lg leading-none text-stone-500 hover:bg-stone-100 hover:text-stone-900 focus-visible:outline-2 focus-visible:outline-[#1b3b2b]"
                  >
                    ×
                  </button>
  
                  {activeSpot.image_url && (
                    <img
                      src={activeSpot.image_url}
                      alt={`${activeSpot.name} 트리 사진`}
                      className="size-[3.6rem] shrink-0 rounded-xl object-cover sm:size-[4.5rem]"
                    />
                  )}
  
                  <div className="min-w-0 flex-1 pr-6">
                    {details}
                  </div>
                </aside>
              </>
            );
          })()}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-4 bg-gradient-to-t from-black/25 to-transparent md:inset-y-0 md:left-auto md:right-0 md:h-auto md:w-4 md:bg-gradient-to-l"
          />
        </section>

        {/* 오른쪽(PC) / 하단(모바일): 트리 사진 큐레이션 그리드 */}
        <section
          ref={photoPanelRef}
          className={`relative z-30 -mt-4 flex min-h-0 shrink-0 flex-col overflow-hidden rounded-t-2xl bg-cover bg-center md:mt-0 md:h-full md:min-w-0 md:flex-1 md:rounded-none md:transition-none ${
            ['h-50', 'h-[58%]', 'h-[82%]'][panelLevel]
          } ${dragHeight === null ? 'transition-[height] duration-[350ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none' : ''}`}
          style={{
            backgroundImage: "url('/red_bg.png')",
            ...(dragHeight !== null ? { height: `${dragHeight}px` } : {}),
          }}
        >
      <button
        type="button"
        aria-label={panelLevel === 1 ? '트리 사진 목록 펼치기' : panelLevel === 2 ? '트리 사진 목록 줄이기' : '트리 사진 목록 열기'}
        aria-expanded={panelLevel > 0}
        onPointerDown={(event) => {
          if (!event.isPrimary || event.button !== 0) return;
          handleStartY.current = event.clientY;
          dragStartHeightRef.current = photoPanelRef.current?.offsetHeight ?? 0;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!event.isPrimary || handleStartY.current === null) return;
          const distance = event.clientY - handleStartY.current;
          if (dragHeight === null && Math.abs(distance) < 4) return;

          // 드래그하는 동안 손가락을 따라 패널 높이가 바뀜
          const parentHeight = photoPanelRef.current?.parentElement?.offsetHeight ?? 0;
          const next = dragStartHeightRef.current - distance;
          setDragHeight(Math.min(parentHeight * 0.9, Math.max(64, next)));
        }}
        onPointerUp={(event) => {
          if (!event.isPrimary || handleStartY.current === null) return;

          const distance = event.clientY - handleStartY.current;
          handleStartY.current = null;
          setDragHeight(null);

          // 위로 끌면 한 단계 위로, 아래로 끌면 한 단계 아래로
          if (distance < -24) setPanelLevel((level) => Math.min(2, level + 1));
          else if (distance > 24) setPanelLevel((level) => Math.max(0, level - 1));
          else setPanelLevel((level) => (level === 1 ? 2 : 1));
        }}
        onPointerCancel={() => {
          handleStartY.current = null;
          setDragHeight(null);
        }}
        onClick={(event) => {
          if (event.detail === 0) setPanelLevel((level) => (level === 1 ? 2 : 1));
        }}
        className="flex h-8 w-full shrink-0 touch-none items-center justify-center md:hidden"      >
        <span aria-hidden="true" className="h-1 w-10 rounded-full bg-white/70" />
      </button>
        
        <div className="tree-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 md:p-5 xl:p-6">
          <div className="relative mb-3">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="트리 스팟 이름이나 주소를 검색해보세요!"
              aria-label="트리 스팟 검색"
              className="w-full px-4 py-2.5 pr-11 rounded-full bg-[#f8f6f0]/95 text-stone-900 placeholder-stone-500 text-sm border border-stone-300 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#c8a96e]"
            />
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="pointer-events-none absolute right-4 top-1/2 h-5 w-5 -translate-y-1/2 text-stone-500">
              <circle cx="10.8" cy="10.8" r="6.3" stroke="currentColor" strokeWidth="1.8" />
              <path d="m15.5 15.5 4.2 4.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-2">
            <select
              value={selectedCity}
              onChange={(e) => handleCityChange(e.target.value)}
              aria-label="시/도 선택"
              className="px-3.5 py-2 rounded-full bg-[#fffbe8]/20 text-[#f4efe6] border border-[#c8a96e]/40 text-xs sm:text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c8a96e] cursor-pointer"
            >
              {cityOptions.map((city) => (
                <option key={city} value={city} className="bg-[#fffbe8] text-stone-900">
                  {city === '전체' ? '전체 시/도' : city}
                </option>
              ))}
            </select>

            <select
              value={selectedDistrict}
              onChange={(e) => setSelectedDistrict(e.target.value)}
              aria-label="구/군 선택"
              className="px-3.5 py-2 rounded-full bg-[#fffbe8]/20 text-[#f4efe6] border border-[#c8a96e]/40 text-xs sm:text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#c8a96e] cursor-pointer"
            >
              {districtOptions.map((district) => (
                <option key={district} value={district} className="bg-[#fffbe8] text-stone-900">
                  {district === '전체' ? '전체 시/구/군' : district}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between mb-3">
            <p className="text-xs font-semibold text-[#f4efe6]">
              크리스마스 트리 스팟 <span className="text-[#e6d5b8] font-bold">{filteredSpots.length}곳</span>
              <span className="hidden sm:inline text-[#f4efe6]/70 ml-2">· 사진을 누르면 지도에 표시됩니다</span>
            </p>
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-3.5 xl:grid-cols-3 xl:gap-[18px]">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="aspect-[4/5] rounded-2xl bg-stone-200 animate-pulse" />
              ))}
            </div>
          ) : filteredSpots.length === 0 ? (
            <div className="h-60 flex flex-col items-center justify-center text-[#f4efe6]/80 text-sm">
              조건에 맞는 트리 스팟이 없습니다.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3.5 pb-8 xl:grid-cols-3 xl:gap-[18px]">
              {filteredSpots.map((spot) => (
                <article
                  key={spot.id}
                  onClick={() => handleCardClick(spot)}
                  className={`relative aspect-[4/5] min-w-0 overflow-hidden rounded-2xl bg-stone-800 shadow-[0_3px_10px_rgba(43,33,21,0.24)] transition-shadow ${
                    activeSpot?.id === spot.id
                      ? 'ring-2 ring-[#b28c4e]'
                      : 'hover:shadow-lg'
                  }`}
                >
                  {spot.image_url && (
                    <img
                      src={spot.image_url}
                      alt={spot.name}
                      loading="lazy"
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  )}

                  <button
                    type="button"
                    aria-label={`${spot.name} 지도에서 보기`}
                    className="absolute inset-0 z-10 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"
                  />

                  <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/65 to-transparent px-3 pb-3 pt-10 text-white">
                    <h2 className="truncate text-sm font-bold sm:text-base">
                      {spot.name}
                    </h2>
                    <p className="mt-1 truncate text-[11px] text-white/85">
                      {spot.address || formatRegion(spot)}
                    </p>

                  </div>
                </article>
              ))}
            </div>
          )}
          </div>
        </section>
      </main>
    </div>
  );
}

