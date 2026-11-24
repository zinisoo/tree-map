import { ALL } from '../lib/spots';

function RegionSelect({ label, allLabel, value, options, onChange }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      aria-label={label}
      className="px-3.5 py-2 rounded-full bg-pine-raised text-cream border border-gold/40 text-xs sm:text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-gold cursor-pointer"
    >
      {options.map((option) => (
        <option key={option} value={option} className="bg-pine text-cream">
          {option === ALL ? allLabel : option}
        </option>
      ))}
    </select>
  );
}

/** 상단 헤더: 로고, 시/도·구/군 선택, 산타 썰매 장식 */
export default function Header({
  cityOptions,
  districtOptions,
  selectedCity,
  selectedDistrict,
  onCityChange,
  onDistrictChange,
}) {
  return (
    <header className="relative overflow-hidden bg-pine text-cream px-4 py-3 shadow-md z-20 shrink-0">
      <div aria-hidden="true" className="absolute inset-0 z-0 overflow-hidden pointer-events-none">
        <span className="tree-map-sleigh">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/santa-sleigh.png" alt="" className="sleigh-frame-one" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/santa-sleigh-2.png" alt="" className="sleigh-frame-two" />
        </span>
      </div>
      <div className="relative z-10 max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-3">
        <h1 className="shrink-0 font-display text-2xl font-normal text-parchment">TREE MAP</h1>
        <div className="ml-auto flex flex-wrap sm:flex-nowrap items-center justify-end gap-2">
          <RegionSelect
            label="시/도 선택"
            allLabel="전체 시/도"
            value={selectedCity}
            options={cityOptions}
            onChange={onCityChange}
          />
          <RegionSelect
            label="구/군 선택"
            allLabel="전체 구/군"
            value={selectedDistrict}
            options={districtOptions}
            onChange={onDistrictChange}
          />
        </div>
      </div>
    </header>
  );
}
