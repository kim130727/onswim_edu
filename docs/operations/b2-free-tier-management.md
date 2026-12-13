# 무료 범위와 알림

[Backblaze 가격표](https://www.backblaze.com/cloud-storage/pricing) 기준 첫 10GB는 계정 합계다. 평균 월 저장량 3배까지 무료 반출이고 일반 경로의 초과 반출은 GB당 USD 0.01이다. 무료 범위 안의 월 저장료 예상은 USD 0이다. 파일럿 저장량은 약 0.0171GB(0.1714%)다. 같은 평균으로 2만 개 아카이브는 약 3.43GB다. 별도 이미지와 리비전 수가 늘면 선형 추정이 맞지 않는다. Django를 거친 전송은 Cloudflare 파트너 무료 전송으로 계산하지 않는다. 첫 달 평균 저장량은 업로드 직후 용량보다 낮을 수 있다.

두 버킷의 [S3 객체 버전 목록](https://www.backblaze.com/apidocs/s3-list-object-versions)을 최대 5분 간격으로 집계한다. 동일 B2_STATE_DIR의 SQLite 잠금으로 쓰기를 직렬화하고 확인한 증가량을 추가한다. 8GB부터 경고하며 9GB를 넘길 요청을 거절한다. 다른 계정 내 버킷, 동시 외부 업로드, 집계 지연, 미완성 멀티파트, 여러 서버의 독립 원장은 반영되지 않을 수 있다. 한 서버에서만 기록하고 다중 서버 전환 전 공용 예약 원장이 필요하다. 업로드 직후 읽기 검증도 반출에 포함해 예산을 잡는다.

[Caps & Alerts](https://help.backblaze.com/hc/en-us/articles/217931138-How-to-use-B2-data-caps-alerts)에서 저장량과 일일 다운로드 등 계정의 가용 상한·알림을 확인한다. 콘솔 과금 상태와 카드 필요 여부는 확인하지 않았다. 결제 설정과 유료 기능을 변경하지 않았다.

[Cloudflare Pages 무료 제한](https://developers.cloudflare.com/pages/platform/limits/)은 사이트당 20,000파일이다. 현재 저장소의 워크플로는 Workers 경로도 사용한다. [Private B2와 Cloudflare Workers 연동](https://help.backblaze.com/hc/en-us/articles/360010017893-Delivering-Private-Backblaze-B2-Content-Through-Cloudflare-CDN)은 별도 대안이다. [Workers 요청 한도](https://developers.cloudflare.com/workers/platform/limits/)와 인증·캐싱 정책을 확인한 후 검토한다. 이 작업에서 Worker를 배포하지 않았다.
