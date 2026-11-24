import { formatRegion, getNearbyUrl } from '../lib/spots';

/** 지도 위에 떠 있는 선택된 스팟의 상세 카드 */
export default function SpotDetailCard({ spot, onEatpl }) {
  const nearbyUrl = getNearbyUrl(spot);

  return (
    <aside className="absolute inset-x-3 bottom-8 z-20 mx-auto flex max-w-xl gap-3 rounded-2xl border border-stone-200 bg-white p-3 text-stone-900 shadow-lg sm:p-4">
      {spot.image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={spot.image_url}
          alt={`${spot.name} 트리 사진`}
          className="size-16 shrink-0 rounded-xl object-cover sm:size-20"
        />
      )}

      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-bold sm:text-base">{spot.name}</h2>
        <p className="mt-0.5 break-words text-xs text-stone-600">{spot.address || formatRegion(spot)}</p>

        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onEatpl(spot)}
            className="rounded-full bg-pine px-3 py-1.5 text-xs font-semibold text-white"
          >
            잇플 가게 링크 ↗
          </button>

          {nearbyUrl && (
            <a
              href={nearbyUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border border-pine/30 px-3 py-1.5 text-xs font-semibold text-pine"
            >
              이 트리 주변 맛집 찾기 ↗
            </a>
          )}
        </div>
      </div>
    </aside>
  );
}
