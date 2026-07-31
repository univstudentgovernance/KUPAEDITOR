KUPAEDITOR · GitHub Pages 정적 배포판

배포 주소
https://univstudentgovernance.github.io/KUPAEDITOR/

주의
- 저장소 이름이 KUPAEDITOR(대문자)이므로 주소 경로도 반드시 /KUPAEDITOR/로 입력합니다.
- 이 배포판은 Python, Node.js, 별도 API 서버가 필요 없습니다.
- GitHub Pages에서는 RUN.bat이나 serve.py를 올리거나 실행하지 않습니다.

GitHub에 올리는 방법
1. 이 ZIP의 압축을 풉니다.
2. KUPAEDITOR 저장소의 기존 파일을 이 폴더의 내용으로 교체합니다.
3. index.html이 하위 폴더가 아니라 저장소 최상단에 있어야 합니다.
4. Settings → Pages → Build and deployment에서
   Source: Deploy from a branch
   Branch: main
   Folder: /(root)
   를 선택하고 Save를 누릅니다.
5. Actions 탭의 pages build and deployment가 초록색으로 끝난 뒤 위 주소를 엽니다.

주요 기능
- 자치법제센터(KUPA GitHub)의 최신 현행 규정 직접 조회
- HWPㆍHWPXㆍTXT 현행 규정 및 개정안 불러오기
- 본칙과 각 부칙을 서로 다른 조문 범위로 구분
- 브라우저 내부 개정 비교ㆍ일부개정/전부개정 판정ㆍ개정문 생성
- 조문번호ㆍ띄어쓰기ㆍ인용조문ㆍ체계순서ㆍ단축용어 검사
- KUPA 유사 조문 기반 회색 추천 및 Tab 반영
- 브라우저 localStorage 기반 최신 개정안 자동 저장ㆍ복원
- 첨부된 별지 원본을 이용한 HWP 문서 저장
- KUPA `제개정정보.개정연혁`을 개정 반영 HWP 상단 연혁 표에 자동 반영
- 연혁의 마지막 항목에 발의연월일과 일부개정/전부개정 구분 추가
- 목차의 편ㆍ장ㆍ절ㆍ관별 조문 범위를 점선 뒤 오른쪽에 표시
- 목차 아래에 중복되는 규정명은 삽입하지 않음

데이터 연결
- 현행 규정: https://github.com/univstudentgovernance/KUPA
- 목록: KUPA 저장소 main 브랜치의 data/catalog.json
- 규정: catalog.json에 기재된 data/documents/*.json

브라우저 저장 주의
- 자동 저장본은 현재 브라우저의 localStorage에만 저장됩니다.
- 다른 기기ㆍ브라우저ㆍ시크릿 모드에서는 공유되지 않습니다.
- 브라우저 사이트 데이터를 지우면 자동 저장본도 삭제됩니다.
