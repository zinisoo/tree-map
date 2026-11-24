import './globals.css';

export const metadata = {
  title: '트리지도 | 전국 크리스마스 트리 스팟 & 주변 맛집 지도',
  description: '올겨울 꼭 가봐야 할 전국 대형 트리·카페 트리 포토존과 BC카드 잇플 실시간 인기 맛집을 한눈에 확인하세요!',
  openGraph: {
    title: '트리지도 | 전국 크리스마스 트리 스팟 지도',
    description: '트리가 예쁜 스팟부터 주변 맛집 실시간 인기 순위까지 한 번에!',
    type: 'website',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body className="bg-[#f8f6f0] text-stone-900 antialiased">
        {children}
      </body>
    </html>
  );
}