# B2 게임 클라우드 등록

기존 Read Only 키와 HUB_SECRET은 변경하지 않습니다. B2 Application Keys에서 같은 private 버킷에만 제한된 업로드 전용 키를 생성합니다. File name prefix는 비워 두고, Write Only를 선택합니다. 필수 권한은 writeFiles입니다. 웹 콘솔의 Write Only 키에 기본 포함된 deleteFiles 및 지정된 버킷 메타데이터 쓰기 권한은 단일 버킷 범위를 확인한 경우에만 수용합니다. EMU HUB는 해당 추가 권한을 사용하지 않으며 계정/버킷 관리, 파일 삭제 또는 보존 정책 우회 API를 제공하지 않습니다. 최소 권한이 필요한 경우 B2 CLI/API로 writeFiles만 가진 버킷 전용 키를 생성하는 것을 권장합니다.

Cloudflare Pages 프로젝트의 Production Variables and Secrets에 아래 두 값을 Secret으로 추가하고 다시 배포합니다.

- B2_UPLOAD_KEY_ID: 새 keyID
- B2_UPLOAD_APPLICATION_KEY: 새 applicationKey

/api/status의 uploadConfigured와 diagnostics.revision(b2-multipart-upload-v3)을 확인합니다. uploadConfigured는 환경 변수가 존재한다는 뜻이며 실제 B2 인증은 업로드 시작에서 검증됩니다.

EMU HUB에 로그인하고 PSP 또는 NDS에서 게임 등록 → B2 클라우드에 업로드를 선택합니다. 기존 로컬 게임은 게임 정보 패널의 클라우드 복사 버튼을 사용합니다. 원본 로컬 파일은 유지합니다. 별도의 표지나 세이브 데이터는 클라우드에 업로드하지 않습니다. 게임 파일 이름은 보존되며, B2 객체의 제목 메타데이터와 자동 생성 UUID 폴더로 중복 이름을 구분합니다.

최대 8GiB, 10MiB 단위로 순차 전송합니다. 브라우저에서 각 조각의 SHA-1을 계산하고 B2가 실제 데이터 무결성을 확인합니다. Workers에서는 FixedLengthStream으로 전체 조각을 버퍼링하지 않고 전송합니다. 네트워크 오류 및 일시적인 HTTP 503 등을 최대 다섯 번 재시도하고, 실패가 지속되면 같은 페이지에서 이어서 업로드할 수 있습니다. 브라우저를 닫거나 인증이 만료되면 이어서 올릴 수 없고 미완료 업로드가 남을 수 있습니다. B2 콘솔에서 미완료 대용량 업로드를 확인하거나 별도 lifecycle rule로 정리할 수 있습니다. 실제 저장, 다운로드 및 API 사용량은 B2 및 Cloudflare 요금/한도에 따릅니다.

테스트: Node 22 이상 환경에서 `node tests/b2-upload.test.mjs` 및 `node tests/b2-upload-client.test.mjs`. B2 모의 응답을 사용하며 실제 B2 계정이나 Cloudflare 배포를 검증하지 않습니다.
