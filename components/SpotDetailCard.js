'use client';

import { useState } from 'react';
import {
  CATEGORY_LABELS,
  formatExhibitPeriod,
  formatRegion,
  getDirectionsUrl,
  getNearbyUrl,
  getSpotPhotos,
} from '../lib/spots';

const focusRing = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const primaryButton = `inline-flex h-9 items-center rounded-full bg-primary px-4 text-[13px] font-semibold text-text-on-dark transition hover:brightness-110 ${focusRing}`;
const secondaryButton = `inline-flex h-9 items-center rounded-full border border-primary/35 px-4 text-[13px] font-semibold text-primary transition hover:bg-primary/5 ${focusRing}`;

/** 사진 여러 장 넘겨보기 (한 장이면 버튼 없이 사진만) */
function PhotoViewer({ photos, name }) {
  const [index, setIndex] = useState(0);
  const many = photos.length > 1;
  const go = (step) => setIndex((i) => (i + step + photos.length) % photos.length);

  return (
    <div className="relative size-20 shrink-0 overflow-hidden rounded-card bg-stone-800 sm:size-28">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photos[index]}
        alt={many ? `${name} 트리 사진 ${index + 1}/${photos.length}` : `${name} 트리 사진`}
        className="h-full w-full object-cover"
      />
      {many && (
        <>
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label="이전 사진"
            className="absolute left-1 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-sm leading-none text-white hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-white"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            aria-label="다음 사진"
            className="absolute right-1 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-sm leading-none text-white hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-white"
          >
            ›
          </button>
          <span className="absolute bottom-1 right-1 rounded-full bg-black/55 px-1.5 text-[10px] font-semibold leading-4 text-white">
            {index + 1}/{photos.length}
          </span>
        </>
      )}
    </div>
  );
}

/**
 * 지도 위에 떠 있는 선택된 스팟의 상세 카드.
 * 전시 기간·카테고리·영업시간·추가 사진은 데이터가 있을 때만 보인다.
 */
export default function SpotDetailCard({ spot, position, onOpenStore }) {
  const photos = getSpotPhotos(spot);
  const period = formatExhibitPeriod(spot);
  const meta = [CATEGORY_LABELS[spot.category], spot.opening_hours?.trim()].filter(Boolean).join(' · ');
  const directionsUrl = getDirectionsUrl(spot, position);
  const nearbyUrl = getNearbyUrl(spot);
  const hasStore = Boolean(spot.eatpl_url);

  return (
    <aside
      aria-label="선택한 트리 스팟"
      className="absolute inset-x-3 bottom-8 z-20 mx-auto flex max-w-(--size-sheet-max) gap-4 rounded-sheet bg-surface p-4 text-ink shadow-sheet"
    >
      {photos.length > 0 && <PhotoViewer photos={photos} name={spot.name} />}

      <div className="min-w-0 flex-1">
        {period && (
          <span className="mb-1.5 inline-block rounded-full bg-badge px-2.5 py-0.5 text-xs font-bold text-badge-text">
            🎄 {period}
          </span>
        )}
        <h2 className="text-base font-bold leading-6">{spot.name}</h2>
        <p className="mt-0.5 break-words text-[13px] text-ink-muted">{spot.address || formatRegion(spot)}</p>
        {meta && <p className="mt-0.5 text-xs text-ink-muted">{meta}</p>}

        <div className="mt-3 flex flex-wrap gap-2">
          {directionsUrl && (
            <a href={directionsUrl} target="_blank" rel="noopener noreferrer" className={primaryButton}>
              길찾기
            </a>
          )}
          {hasStore && (
            <button type="button" onClick={() => onOpenStore(spot)} className={secondaryButton}>
              매장 정보
            </button>
          )}
          {nearbyUrl && (
            <a href={nearbyUrl} target="_blank" rel="noopener noreferrer" className={secondaryButton}>
              주변 맛집
            </a>
          )}
        </div>

        {(hasStore || nearbyUrl) && (
          <p className="mt-2 text-[11px] text-ink-muted">매장 정보·주변 맛집 제공: 잇플</p>
        )}
      </div>
    </aside>
  );
}
