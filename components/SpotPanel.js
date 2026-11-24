import SpotCard from './SpotCard';

/** 왼쪽(PC) / 하단(모바일) 사진첩 패널: 검색창, 개수, 카드 그리드 */
export default function SpotPanel({
  spots,
  loading,
  searchQuery,
  onSearchChange,
  activeSpotId,
  onSelectSpot,
  onEatpl,
}) {
  return (
    <section
      className="tree-scroll flex-1 h-[58vh] md:h-full md:min-w-0 overflow-y-auto p-4 md:p-5 bg-cover bg-center shadow-list-top md:shadow-list-side"
      style={{ backgroundImage: "url('/red_bg.png')" }}
    >
      <input
        type="search"
        value={searchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder="트리 스팟 이름이나 주소를 검색해보세요!"
        aria-label="트리 스팟 검색"
        className="w-full mb-3 px-4 py-2.5 rounded-full bg-page/95 text-stone-900 placeholder-stone-500 text-sm border border-stone-300 shadow-sm focus:outline-none focus:ring-2 focus:ring-gold"
      />

      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-semibold text-cream">
          엄선된 크리스마스 트리 스팟 <span className="text-parchment font-bold">{spots.length}곳</span>
          <span className="hidden sm:inline text-cream/70 ml-2">· 사진을 누르면 지도에 표시됩니다</span>
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-2 gap-3.5">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="aspect-[3/4] rounded-2xl bg-stone-200 animate-pulse" />
          ))}
        </div>
      ) : spots.length === 0 ? (
        <div className="h-60 flex flex-col items-center justify-center text-cream/80 text-sm">
          조건에 맞는 트리 스팟이 없습니다.
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3.5 pb-8 2xl:grid-cols-3">
          {spots.map((spot) => (
            <SpotCard
              key={spot.id}
              spot={spot}
              active={activeSpotId === spot.id}
              onSelect={onSelectSpot}
              onEatpl={onEatpl}
            />
          ))}
        </div>
      )}
    </section>
  );
}
