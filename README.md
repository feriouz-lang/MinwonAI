# 민원ON

**인터넷은 OFF, 민원서비스는 UP!**

근거 기반 로컬 AI 민원 답변 초안 작성기 · 2026 바이브 코딩 페스타 출품작

## 1. 작품 소개

외부 AI API 없이 일반 사무용 PC에서 민원 쟁점별 근거를 검색하고 답변 초안을 작성하는 행정업무 지원 도구입니다. 법령·업무지침·과거답변사례·업무자료를 등록하여 활용하며, 담당자가 근거를 선택하고 생성 답변을 검토·수정합니다. 최종 판단과 발송은 담당자가 수행합니다.

## 2. 주요 기능

- PDF 및 구조화 JSON 참고자료 등록, 의미 색인 생성 및 DB 저장·불러오기
- multilingual-e5-large 의미 검색 및 BM25 키워드 검색
- 쟁점별 근거 원문·페이지 확인, 발췌문 선택 및 수정
- Qwen3 8B Q4_K_M 기반 CPU 로컬 답변 생성
- 자동 검증 경고, 국민신문고 답변 양식 편집, TXT 저장

## 3. 실행 환경

- Windows, 최신 Microsoft Edge 또는 Chrome
- RAM 8GB 환경에서 개발 중 구동 사례 확인(16GB 이상 권장)
- CPU 3스레드, 전용 GPU 불필요
- 모델 및 라이브러리 사전 준비 필요. 준비 후 외부 API 없이 실행하도록 설계
- 8GB 환경에서는 다른 프로그램을 종료하고 민원ON 탭을 하나만 사용 권장

## 4. 설치 및 준비

GitHub에서 Code → Download ZIP으로 소스를 내려받고 압축을 풉니다. 실제 업무 DB와 대용량 모델은 공개 저장소에 포함하지 않습니다.

### 생성 모델

[Qwen3-8B-GGUF](https://huggingface.co/Qwen/Qwen3-8B-GGUF)에서 Q4_K_M GGUF 파일을 내려받아 `Qwen3-8B-Q4_K_M.gguf`라는 이름으로 저장소 최상위에 배치합니다. 다운로드 파일의 모델 카드와 라이선스를 확인하세요.

### 검색 모델

[Xenova/multilingual-e5-large](https://huggingface.co/Xenova/multilingual-e5-large/tree/main)에서 config.json, tokenizer.json, tokenizer_config.json 및 onnx/model_quantized.onnx를 내려받아 다음 구조로 배치합니다.

```text
민원ON/
├─ minwon_launcher.py
├─ Qwen3-8B-Q4_K_M.gguf
├─ 06_임베딩모델/
│  └─ multilingual-e5-large/
│     ├─ config.json
│     ├─ tokenizer.json
│     ├─ tokenizer_config.json
│     └─ onnx/model_quantized.onnx
└─ local_ai_v4.12/
   ├─ local_ai_test_cpu_v3_48.html
   ├─ officer_app.mjs
   └─ vendor/
```

## 5. 실행 방법

### 실행 파일 이용(별도 제공된 경우)

`민원ON.exe`를 위 최상위 폴더에 배치하고 실행합니다. 브라우저가 열리면 콘솔 창을 유지합니다. 실행 파일을 이용하는 경우 Python 및 VS Code 설치는 필요하지 않습니다.

### 공개 소스 이용

Python 3.10 이상이 설치된 Windows에서 저장소 최상위 폴더를 PowerShell로 열고 실행합니다.

```powershell
python minwon_launcher.py
```

브라우저가 자동으로 열리지 않으면 다음 주소를 입력합니다.

http://127.0.0.1:5501/local_ai_v4.12/local_ai_test_cpu_v3_48.html

서버는 로컬 루프백 주소에만 바인딩합니다. 포트 5501을 사용하는 다른 서버가 있으면 종료합니다. 종료 시 콘솔에서 Ctrl+C를 누릅니다.

대체 실행 방법: VS Code에서 Live Server를 설치하고 저장소 최상위 폴더를 열어 HTML을 Open with Live Server로 실행합니다. 포트 5501 및 COOP/COEP 헤더 설정은 `.vscode/settings.json`을 참고합니다. HTML 파일을 직접 더블클릭하는 방식은 권장하지 않습니다.

## 6. 시연 방법

1. 참고자료 등록에서 공개 가능한 법령·업무지침 PDF를 등록하고 의미 색인을 생성합니다. 승인된 기존 색인 DB가 있다면 DB 불러오기를 이용합니다.
2. 민원 요지를 쟁점별로 한 줄씩 입력합니다. 예: `2년제 대학원 석사과정 재학생의 민방위대 편성 제외 대상 해당 여부`
3. 관련 근거 검색을 실행합니다.
4. 근거 원문과 페이지를 확인하고 필요한 발췌문만 선택합니다.
5. 선택한 근거를 확정하고 답변 초안 작성하기를 누릅니다.
6. 생성 답변과 검증 경고를 확인하고 담당자 수정용 최종 초안을 편집합니다.
7. 민원번호 및 담당자 정보를 수정하고 TXT 저장을 실행합니다.

최초 색인 및 모델 로딩·생성 시간은 PC 사양과 입력량에 따라 달라집니다.

## 7. 보안 및 검증 범위

실제 업무 DB, 개인정보, 비공개 업무자료는 공개 저장소에 포함하지 않습니다. 자료 반출입 및 내부망 사용은 소속 기관의 보안 절차와 승인을 따릅니다. 일반 사무용 외부망 PC에서 개발 중 구동 사례를 확인했으나 내부망 운영 승인, 장시간 안정성 및 모든 답변의 정확성을 보장하지 않습니다. 자동 검증은 담당자 검토를 대체하지 않습니다.

## 8. 라이선스

제3자 라이브러리의 라이선스, 저작권 고지 및 ThirdPartyNotices는 vendor 및 model-licenses 폴더를 참고하세요. 별도 다운로드 모델은 해당 배포처의 라이선스 조건을 따릅니다. 자체 개발 소스의 공개는 별도의 재사용 라이선스 부여를 의미하지 않습니다.
