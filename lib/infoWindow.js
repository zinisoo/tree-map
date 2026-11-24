/**
 * 네이버 지도 InfoWindow에 넣을 말풍선 DOM을 만든다 (산타 모자 장식 포함).
 * 스타일은 app/globals.css 의 .info-window* 클래스에 있다.
 */
export function createInfoWindowContent(spot) {
  const content = document.createElement('div');
  content.className = 'info-window';

  const name = document.createElement('div');
  name.className = 'info-window__name';
  name.textContent = spot.name ?? '';

  const address = document.createElement('div');
  address.className = 'info-window__address';
  address.textContent = spot.address ?? '';

  const arrow = document.createElement('div');
  arrow.className = 'info-window__arrow';

  const hat = document.createElement('img');
  hat.src = '/santa-hat.png';
  hat.alt = '';
  hat.className = 'info-window__hat';

  content.append(name, address, arrow, hat);
  return content;
}
