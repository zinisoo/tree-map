-- tree_spots: 상세 카드용 선택 필드 추가 (모두 NULL 허용).
-- 값이 없는 스팟은 UI에서 해당 정보를 숨긴다. 기존 행은 건드리지 않는다.

alter table public.tree_spots
  add column if not exists exhibit_start date,     -- 트리 전시 시작일
  add column if not exists exhibit_end date,       -- 트리 전시 종료일
  add column if not exists category text,          -- 'cafe' | 'restaurant'
  add column if not exists opening_hours text,     -- 예: '매일 10:00–22:00'
  add column if not exists image_urls text[];      -- 추가 사진 URL (image_url 다음 순서)

alter table public.tree_spots
  drop constraint if exists tree_spots_category_check;
alter table public.tree_spots
  add constraint tree_spots_category_check
  check (category is null or category in ('cafe', 'restaurant'));

alter table public.tree_spots
  drop constraint if exists tree_spots_exhibit_range_check;
alter table public.tree_spots
  add constraint tree_spots_exhibit_range_check
  check (exhibit_start is null or exhibit_end is null or exhibit_start <= exhibit_end);
