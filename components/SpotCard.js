import { formatRegion } from '../lib/spots';

/** 사진첩의 트리 스팟 카드 (3:4 사진 + 이름/주소 + 잇플 버튼) */
export default function SpotCard({ spot, active, onSelect, onEatpl }) {
  return (
    <article
      onClick={() => onSelect(spot)}
      className={`relative aspect-[3/4] min-w-0 overflow-hidden rounded-2xl border-2 border-white bg-stone-800 shadow-spot-card transition-shadow ${
        active ? 'ring-2 ring-gold-deep' : 'hover:shadow-lg'
      }`}
    >
      {spot.image_url && (
        // eslint-disable-next-line @next/next/no-img-element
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
        <h2 className="truncate text-sm font-bold sm:text-base">{spot.name}</h2>
        <p className="mt-1 truncate text-[11px] text-white/85">{spot.address || formatRegion(spot)}</p>

        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onEatpl(spot);
          }}
          className="pointer-events-auto mt-2 rounded-full border border-white/50 bg-black/25 px-2.5 py-1 text-[11px] hover:bg-white/20"
        >
          잇플 보기 ↗
        </button>
      </div>
    </article>
  );
}
