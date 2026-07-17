// ReIndex의 기본 분류 체계입니다. A/B가 화면에서 만든 공동 규칙이 이 값보다 우선합니다.
export const DEFAULT_DOMAIN_CATEGORIES: Record<string, string> = {
  'github.com': '개발',
  'stackoverflow.com': '개발',
  'youtube.com': '영상',
  'youtu.be': '영상',
  'vimeo.com': '영상',
  'notion.so': '문서',
  'docs.google.com': '문서',
  'drive.google.com': '문서',
  'instagram.com': '소셜',
  'x.com': '소셜',
  'twitter.com': '소셜',
};

export const DEFAULT_MIME_CATEGORIES: Array<[string, string]> = [
  ['image/', '이미지'],
  ['video/', '미디어'],
  ['audio/', '미디어'],
  ['text/csv', '스프레드시트'],
  ['application/vnd.ms-excel', '스프레드시트'],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml', '스프레드시트'],
  ['application/pdf', '문서'],
  ['application/msword', '문서'],
  ['application/vnd.openxmlformats-officedocument.wordprocessingml', '문서'],
  ['text/', '문서'],
  ['application/zip', '압축파일'],
  ['application/x-7z-compressed', '압축파일'],
  ['application/x-rar-compressed', '압축파일'],
];

export const DEFAULT_DOCUMENT_SUBCATEGORIES: Array<[string, string[]]> = [
  ['계약서', ['계약', '약정', '동의서', 'agreement', 'contract']],
  ['영수증·청구', ['영수증', '청구서', '인보이스', '세금계산서', 'receipt', 'invoice']],
  ['보고서', ['보고서', '리포트', '회의록', 'report', 'minutes']],
  ['매뉴얼', ['설명서', '매뉴얼', '가이드', 'manual', 'guide']],
];

export const DEFAULT_SPREADSHEET_SUBCATEGORIES: Array<[string, string[]]> = [
  ['예산', ['예산', 'budget']],
  ['정산', ['정산', '결산', '지출', 'expense', 'settlement']],
  ['명단', ['명단', '목록', '회원', '고객', 'roster', 'list']],
  ['실적', ['매출', '실적', '성과', 'sales', 'performance']],
  ['데이터', ['원본', '데이터', 'dataset', 'raw data']],
];

export const DEFAULT_CATEGORIES = ['문서', '스프레드시트', '이미지', '미디어', '압축파일', '개발', '영상', '소셜', '기타'];

export const DEFAULT_SUBCATEGORIES: Record<string, string[]> = {
  문서: [...DEFAULT_DOCUMENT_SUBCATEGORIES.map(([name]) => name), '기타 문서'],
  스프레드시트: [...DEFAULT_SPREADSHEET_SUBCATEGORIES.map(([name]) => name), '기타 스프레드시트'],
};
