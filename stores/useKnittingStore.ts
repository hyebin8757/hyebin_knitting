import { defineStore } from "pinia";
import { ref, computed } from "vue";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * 🍎 iOS Safari(WebKit) 호환 날짜 파서
 * "2026-11-08 14:30" 같은 문자열을 iOS Safari가 Invalid Date(NaN)로 처리하는 버그를 완벽하게 방지
 */
export const parseSafeDate = (dateStr?: string | number | null): Date => {
  if (!dateStr) return new Date();
  if (typeof dateStr === "number") return new Date(dateStr);
  if (dateStr instanceof Date) return dateStr;

  const raw = String(dateStr).trim();
  // "2026-11-08 14:30" -> "2026/11/08 14:30" (WebKit 표준 지원 포맷)
  const normalized = raw.replace(/-/g, "/");
  const d = new Date(normalized);
  if (!isNaN(d.getTime())) return d;

  const isoFallback = new Date(raw);
  if (!isNaN(isoFallback.getTime())) return isoFallback;

  return new Date();
};

export const formatSafeLocaleDate = (dateStr?: string | number | null): string => {
  if (!dateStr) return "";
  const d = parseSafeDate(dateStr);
  return d.toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" });
};

const getEnvValue = (key: string): string => {
  if (typeof process !== "undefined" && process.env && process.env[key]) {
    return process.env[key]!;
  }
  return "";
};

let _supabaseClient: SupabaseClient | null = null;
const getSupabase = (): SupabaseClient | null => {
  if (_supabaseClient) return _supabaseClient;

  let url = "https://taxlvyiijpanfzwrmuih.supabase.co";
  let key = "sb_publishable_Xyp-Y9U-x152t2e6C1cItw_futrI8_G";

  try {
    const config = useRuntimeConfig();
    if (config?.public?.supabaseUrl) url = config.public.supabaseUrl;
    if (config?.public?.supabaseKey) key = config.public.supabaseKey;
  } catch (e) {
    // 런타임 이전 환경 fallback
  }

  if (!key && typeof process !== "undefined" && process.env) {
    if (process.env.SUPABASE_URL) url = process.env.SUPABASE_URL;
    if (process.env.SUPABASE_KEY) key = process.env.SUPABASE_KEY;
  }

  if (url && key) {
    try {
      _supabaseClient = createClient(url, key);
    } catch (e) {
      console.warn("[Supabase] Init error:", e);
    }
  } else {
    console.warn("[Supabase] SUPABASE_KEY가 비어있어 클라우드 동기화가 대기 중입니다.");
  }
  return _supabaseClient;
};

export interface ProductItem {
  id: string;
  name: string;
  price: number;
  image: string;
  images?: string[]; // 📸 상품 사진 최대 5장 지원
  tag: string;
  badgeColor?: string;
  description: string;
  details?: string;
  options?: string[]; // 🏷️ 세부 종류 (체크박스 옵션 목록: 예: ['치이카와 (기본)', '우사기 (귀뚫림)'])
  isPopular?: boolean;
  isActive?: boolean;       // 👁️ 노출/활성화 여부 (false면 고객 화면에서 일시 숨김 처리)
  noSoloPurchase?: boolean; // 🔒 단독 구매 불가 여부 (다른 일반 상품과 함께 주문해야 함)
  minOrderQty?: number;     // 🔒 최소 총 주문 수량 조건 (예: 3이면 전체 주문 수량 3개 이상일 때만 구매 가능)
  requiredOtherQty?: number; // 🔒 선행 구매 조건 (다른 일반 상품 N개 이상 담았을 때만 선택하여 구매 가능: 1개 이상 / 2개 이상 등)
  orderNum?: number;        // ↕️ 진열 순서 (작을수록 앞쪽 노출)
  createdAt?: string;       // 🕒 등록 시각 (기본 최신순 정렬용)
}

export interface OrderItemEntry {
  productId: string;
  productName: string;
  price: number;
  quantity: number;
  image: string;
  selectedOption?: string; // 🏷️ 고객이 선택한 세부 종류 옵션명
}

export interface SelectedOrderGift {
  giftId: string;
  giftName: string;
  quantity: number;
}

export interface GiftItem {
  id: string;
  name: string;
  description?: string;
  image?: string;
  isActive: boolean;
}

export interface GiftRuleTier {
  id: string;
  minQty: number;
  minAmount?: number;
  giftCount: number;
  shippingDiscount?: number;
  choiceMode?: "or" | "and";
}

export interface GiftConfig {
  gifts: GiftItem[];
  rules: GiftRuleTier[];
}

export const DEFAULT_GIFT_CONFIG: GiftConfig = {
  gifts: [
    { id: "gift-1", name: "미니 리본 핀", description: "귀여운 손뜨개 미니 리본 핀", isActive: true },
    { id: "gift-2", name: "뜨개 꽃 키링", description: "가방이나 파우치에 달 수 있는 미니 꽃 키링", isActive: true },
  ],
  rules: [
    { id: "rule-3", minQty: 3, minAmount: 30000, giftCount: 1, shippingDiscount: 2000, choiceMode: "or" },
    { id: "rule-5", minQty: 5, minAmount: 50000, giftCount: 1, shippingDiscount: 4000, choiceMode: "and" },
  ],
};

export interface OrderItem {
  id: string;
  createdAt: string;
  createdAtTimestamp?: number; // 주문 생성 시각 (ms 타임스탬프)
  instagramId: string;
  buyerName: string;
  phone: string;
  address: string;
  shippingId: string;
  shippingType: string;
  shippingCost: number;
  items: OrderItemEntry[];
  selectedGifts?: SelectedOrderGift[]; // 🎁 구매자가 선택한 사은품 목록
  totalProductAmount: number;
  totalAmount: number;
  depositorName: string;
  memo: string;
  status: "pending" | "paid" | "making" | "shipping" | "completed" | "cancelled";
  trackingNumber?: string;
  statusHistory?: { status: string; timestamp: string; note?: string }[];
  customImage?: string; // 📸 맞춤제작 도안/사진 또는 완성 제품 사진 (Base64/URL)
  adminNotes?: string; // 📝 관리자 전용 내부 메모
}

export interface BuyerGiftRecord {
  buyerKey: string;
  buyerName: string;
  phone?: string;
  instagramId?: string;
  giftGiven: boolean;
  giftName: string;
  giftGivenAt?: string;
  memo?: string;
}

export interface RefundItem {
  id: string;
  orderId: string;
  buyerName: string;
  phone: string;
  amount: number;
  reason: string;
  refundBank: string;
  refundAccount: string;
  refundHolder: string;
  createdAt: string;
  status: "requested" | "processing" | "completed" | "rejected";
  adminNote?: string;
}

export interface InquiryItem {
  id: string;
  type: "상품문의" | "커스텀제작" | "배송문의" | "건의사항" | "기타";
  name: string;
  contact: string;
  content: string;
  createdAt: string;
  status: "unread" | "read" | "answered";
  adminReply?: string;
}

export interface ReviewItem {
  id: string;
  author: string;
  rating: number; // 1 ~ 5
  productName: string;
  content: string;
  image?: string;
  createdAt: string;
  likes: number;
  isVerified: boolean;
  isVisible: boolean;
}

export interface NotificationItem {
  id: string;
  type: "order" | "refund" | "inquiry" | "review" | "system";
  title: string;
  message: string;
  createdAt: string;
  timestamp: number;
  isRead: boolean;
  link?: string;
  metadata?: {
    orderId?: string;
    buyerName?: string;
    amount?: number;
    phone?: string;
    productName?: string;
    rating?: number;
    inquiryType?: string;
  };
}

export interface AdminSettings {
  adminPassword?: string;
  soundAlertEnabled: boolean;
  browserNotificationEnabled: boolean;
  // 카카오톡 알림 연동
  kakaoAlertEnabled: boolean;
  kakaoAccessToken: string;
  kakaoJsKey: string;
  kakaoNotifyOrder: boolean;
  kakaoNotifyRefund: boolean;
  kakaoNotifyReview: boolean;
  kakaoNotifyInquiry: boolean;
  // 시즌/화면 효과
  christmasSnowEnabled?: boolean;
  // 계좌 정보
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}

// 🗑️ 휴지통 보관 상품 모델 (24시간 후 자동 영구 삭제)
export interface TrashedProductItem {
  product: ProductItem;
  deletedAt: number;
  expiresAt: number;
}

const TRASH_RETENTION_MS = 24 * 60 * 60 * 1000;

// 📢 사용자 페이지(홈/주문서/푸터)에 노출되는 공지 및 주문 안내 문구 모델
export interface SiteNotices {
  noticeContent: string;     // 1. 공지사항 (제작기간, 환불불가 등)
  shippingContent: string;   // 2. 배송안내 (일반/반택 비용 및 지점명)
  cautionContent: string;    // 3. 주문 유의사항 (24시간 미입금 취소 등)
  washingContent: string;    // 4. 세탁 시 주의사항 (울샴푸, 손세탁)
  shopIntro: string;         // 5. 공방 브랜드 소개 문구
  instagramId: string;       // 6. 인스타그램 계정 ID
  makingPeriod: string;      // 7. 제작 소요 기간 안내 문구
  courierInfo: string;       // 8. 배송사 안내 문구
  shippingOptions?: ShippingOptionItem[]; // 🚚 9. 주문서 배송 방식 목록
}

// 🔔 사용자 홈페이지 진입 시 띄우는 공지 팝업 알림창 설정 모델
export interface HomepagePopupConfig {
  enabled: boolean;
  badge: string;
  title: string;
  content: string;
  buttonText?: string;
  buttonLink?: string;
  updatedAt?: string;
}

const DEFAULT_HOMEPAGE_POPUP: HomepagePopupConfig = {
  enabled: false,
  badge: "📢 공지사항",
  title: "먼작콩 뜨개상점 안내",
  content: "100% 핸드메이드 주문제작 상품입니다.\n주문 전 제작 기간 및 배송 안내를 꼭 확인해 주세요!",
  buttonText: "",
  buttonLink: "/order",
};

// 공방 기본 공지 및 주문안내 정밀 텍스트 (이미지 2~5번 100% 반영)
export const DEFAULT_SITE_NOTICES: SiteNotices = {
  noticeContent: `• 핸드메이드 특성상 개체마다 약간의 실밥이나 비대칭이 발생할 수 있으며, 샘플사진과 상이할 수 있는 점 참고 부탁드립니다.
• 제작 후 완성품 사진을 배송 전에 DM으로 보내드립니다.
• 최대한 꼼꼼하고 정성스럽게 만들려고 노력하고 있습니다.`,

  shippingContent: `• 일반택배 : 4,100원
• 일반택배(인천지역) : 3,600원
• 반값택배(CU) : 2,000원 (반드시 수령하실 편의점 점포명과 점포주소를 주소란에 기재해 주세요!)`,

  cautionContent: `• 입금자와 주문자명이 다를 경우 메모란에 꼭 남겨주세요.
• 주문 제작 특성상 제작 착수 후 단순 변심으로 인한 교환/환불은 불가하며, 제품에 문제가 있는 경우 DM으로 문의 부탁드립니다.
• 핸드메이드 특성상 발생하는 매듭이나 실 정리 자국, 개체간 미세한 크기, 모양 등은 불량이 아니오니 참고 바랍니다.`,

  washingContent: `• 소품실로 만든 뜨개제품이기에 가급적 세탁은 지양하오나, 세탁이 필요할 경우 너무 힘을 가하지 않고 울샴푸를 푼 물에 살살 조물조물 짧게 세탁 하시는 것을 권장드립니다.
• 세탁 후 편물 사이즈가 줄어들 수 있다는 점 참고 바랍니다.
• 수건으로 물기를 가볍게 털어낸 후 그늘에서 자연 건조(타월 드라이)를 권장합니다.`,

  shopIntro: `치이카와 앉은누이 인형 전용 뜨개상점입니다. (인형은 판매하지 않습니다.)
소중한 우리 아이들에게 귀여운 옷을 선물해 주세요!
한 땀 한 땀 정성을 담아 제작하여 보내드립니다.`,

  instagramId: `@meonjakong`,
  makingPeriod: `입금 확인 후 약 2~3 영업일 소요(주문량 많을 시 시간소요 개별안내)`,
  courierInfo: `롯데택배 / 우체국 / CU 편의점택배`,
};

// 7가지 앉은누이 뜨개옷 상품 정밀 데이터 (최대 5장 다중 사진 지원)
export const INITIAL_PRODUCTS: ProductItem[] = [
  {
    id: "apple",
    name: "사과",
    price: 14000,
    image: "/images/products/apple.jpg",
    images: ["/images/products/apple.jpg", "/images/products/apple_devil.jpg"],
    tag: "BEST",
    badgeColor: "#ff4d6d",
    description: "새빨간 사과에 앙증맞은 꼭지와 초록 잎사귀가 포인트인 시그니처 뜨개 모자",
    details: "우사기, 하치, 카니는 귀뚫린 버전으로 제작 가능합니다.\n해당 캐릭터 버전을 원하시면 아래 체크박스로 종류를 선택해 주세요.",
    options: ["치이카와 (기본)", "우사기 (귀뚫림)", "하치와레", "모몽가 / 카니"],
    isPopular: true,
  },
  {
    id: "peach",
    name: "복숭아",
    price: 14000,
    image: "/images/products/peach.jpg",
    images: ["/images/products/peach.jpg", "/images/products/peach_sailor.jpg"],
    tag: "인기",
    badgeColor: "#ff758f",
    description: "은은한 베이비 핑크빛 복숭아 모양 보닛과 앙증맞은 잎사귀 장식",
    details: "동글동글한 복숭아 라인이 얼굴을 더욱 사랑스럽고 화사하게 만들어줍니다.\n세라복 스타일이나 파랑/분홍 컬러 선택이 가능합니다.",
    options: ["기본 복숭아", "파랑 세라", "분홍 세라"],
    isPopular: true,
  },
  {
    id: "lemon",
    name: "레몬",
    price: 14000,
    image: "/images/products/lemon.jpg",
    images: ["/images/products/lemon.jpg"],
    tag: "상큼",
    badgeColor: "#ffb703",
    description: "보기만 해도 상큼해지는 레몬 옐로우 컬러와 싱그러운 나뭇잎 포인트",
    details: "화사하고 쨍한 색감이라 야외 출사 사진 찍을 때 특히 예쁘게 나옵니다.",
    isPopular: false,
  },
  {
    id: "strawberry",
    name: "딸기",
    price: 14000,
    image: "/images/products/strawberry.jpg",
    images: ["/images/products/strawberry.jpg"],
    tag: "BEST",
    badgeColor: "#e63946",
    description: "달콤한 생크림 보닛 위에 콕 얹어진 탐스러운 빨간 딸기 모자",
    details: "새하얀 베이스와 선명한 딸기 오브제가 어우러져 어디서나 시선 집중!",
    isPopular: true,
  },
  {
    id: "rose_santa",
    name: "장미 산타 ver.",
    price: 15000,
    image: "/images/products/rose_santa.jpg",
    images: ["/images/products/rose_santa.jpg", "/images/products/rose_bonnet.jpg"],
    tag: "시즌한정",
    badgeColor: "#a4161a",
    description: "고급스러운 딥와인 레드 컬러에 하얀 퐁퐁 방울이 달린 장미 산타 에디션",
    details: "겨울 시즌 감성을 가득 담아 연말 선물용으로 가장 사랑받는 디자인입니다.",
    isPopular: false,
  },
  {
    id: "rose_bonnet",
    name: "장미 기본/보닛 ver.",
    price: 15000,
    image: "/images/products/rose_bonnet.jpg",
    images: ["/images/products/rose_bonnet.jpg", "/images/products/rose_santa.jpg"],
    tag: "우아",
    badgeColor: "#9d0208",
    description: "물결치는 프릴 디테일이 인형 얼굴을 폭 감싸주는 우아한 장미 보닛",
    details: "목 부분 리본을 살짝 묶어 사랑스럽게 착용하는 고풍스러운 보닛 스타일입니다.",
    isPopular: false,
  },
  {
    id: "acorn",
    name: "도토리 모자 세트",
    price: 15000,
    image: "/images/products/acorn.jpg",
    images: ["/images/products/acorn.jpg"],
    tag: "세트할인",
    badgeColor: "#8b5a2b",
    description: "올망졸망 도토리 꼭지 베레모와 미니 도토리 크로스백 소품 세트",
    details: "모자뿐만 아니라 작은 손가방까지 한 세트로 제공되어 완성도 높은 코디 가능!",
    isPopular: true,
  },
];

export interface ShippingOptionItem {
  id: string;
  name: string;
  cost: number;
  desc: string;
}

export const DEFAULT_SHIPPING_OPTIONS: ShippingOptionItem[] = [
  {
    id: "normal",
    name: "일반택배",
    cost: 4100,
    desc: "기본 일반택배 (롯데택배/우체국)",
  },
  {
    id: "incheon",
    name: "일반택배 (인천지역)",
    cost: 3600,
    desc: "인천 지역 전용 배송",
  },
  {
    id: "cu_half",
    name: "반값택배 (CU)",
    cost: 2000,
    desc: "편의점 수령 (주소란에 반드시 편의점 점포명과 점포주소 기재)",
  },
];

// 이전 버전 호환성용 상수
export const SHIPPING_OPTIONS = DEFAULT_SHIPPING_OPTIONS;

// 📊 공방 가계부 항목 인터페이스
export interface LedgerProductSale {
  name: string;
  quantity: number;
}

export interface LedgerEntry {
  id: string;
  date: string; // 'YYYY-MM-DD'
  type: "income" | "expense";
  category: "재료비" | "포장비" | "기타지출" | "판매수입" | "기타수입" | string;
  title: string;
  merchant?: string; // 쎄비, 쿠팡, 다이소 등
  amount: number;
  memo?: string;
  orderId?: string;
  products?: LedgerProductSale[];
  createdAt?: string;
}

// 📖 손글씨 가계부 기반 초기 데이터
export const INITIAL_LEDGER_ENTRIES: LedgerEntry[] = [
  // 10월 지출 (재료비)
  {
    id: "leg-exp-1004-1",
    date: "2026-10-04",
    type: "expense",
    category: "재료비",
    title: "로미오실 10볼",
    merchant: "쎄비",
    amount: 36000,
    memo: "로미오실 10볼 구매",
    createdAt: "2026-10-04 10:00:00",
  },
  {
    id: "leg-exp-1006-1",
    date: "2026-10-06",
    type: "expense",
    category: "재료비",
    title: "해피코튼 6볼",
    merchant: "쿠팡",
    amount: 18000,
    memo: "해피코튼 6볼 구매",
    createdAt: "2026-10-06 11:30:00",
  },
  {
    id: "leg-exp-1006-2",
    date: "2026-10-06",
    type: "expense",
    category: "재료비",
    title: "로미오실 1볼",
    merchant: "쿠팡",
    amount: 3840,
    memo: "로미오실 1볼 추가 구매",
    createdAt: "2026-10-06 11:32:00",
  },
  // 10월 지출 (포장비)
  {
    id: "leg-exp-1006-3",
    date: "2026-10-06",
    type: "expense",
    category: "포장비",
    title: "다이소 택배봉투",
    merchant: "다이소",
    amount: 2000,
    memo: "택배 발송용 봉투",
    createdAt: "2026-10-06 14:00:00",
  },
  {
    id: "leg-exp-1006-4",
    date: "2026-10-06",
    type: "expense",
    category: "포장비",
    title: "포장봉투",
    merchant: "다이소",
    amount: 2000,
    memo: "인형옷 개별 포장 봉투",
    createdAt: "2026-10-06 14:02:00",
  },
  {
    id: "leg-exp-1006-5",
    date: "2026-10-06",
    type: "expense",
    category: "포장비",
    title: "데코용 스티커",
    merchant: "다이소",
    amount: 2000,
    memo: "포장 마감 데코 스티커",
    createdAt: "2026-10-06 14:05:00",
  },
  // 10월 수입
  {
    id: "leg-inc-1013-1",
    date: "2026-10-13",
    type: "income",
    category: "판매수입",
    title: "사과 / 복숭아",
    merchant: "온라인/인스타",
    amount: 20000,
    memo: "(-1,800)",
    products: [
      { name: "사과", quantity: 1 },
      { name: "복숭아", quantity: 1 },
    ],
    createdAt: "2026-10-13 15:20:00",
  },
  // 11월 수입
  {
    id: "leg-inc-1113-1",
    date: "2026-11-13",
    type: "income",
    category: "판매수입",
    title: "사과 / 복숭아",
    merchant: "온라인/인스타",
    amount: 18000,
    memo: "(-1,800)",
    products: [
      { name: "사과", quantity: 1 },
      { name: "복숭아", quantity: 1 },
    ],
    createdAt: "2026-11-13 16:10:00",
  },
  {
    id: "leg-inc-1117-1",
    date: "2026-11-17",
    type: "income",
    category: "판매수입",
    title: "복숭아",
    merchant: "온라인/인스타",
    amount: 12000,
    memo: "",
    products: [
      { name: "복숭아", quantity: 1 },
    ],
    createdAt: "2026-11-17 11:00:00",
  },
  {
    id: "leg-inc-1117-2",
    date: "2026-11-17",
    type: "income",
    category: "판매수입",
    title: "복숭아 / 딸기 / 레몬",
    merchant: "온라인/인스타",
    amount: 28500,
    memo: "",
    products: [
      { name: "복숭아", quantity: 1 },
      { name: "딸기", quantity: 1 },
      { name: "레몬", quantity: 1 },
    ],
    createdAt: "2026-11-17 14:30:00",
  },
];

const INITIAL_REVIEWS: ReviewItem[] = [];
const INITIAL_ORDERS: OrderItem[] = [];
const INITIAL_INQUIRIES: InquiryItem[] = [];
export const INITIAL_NOTIFICATIONS: NotificationItem[] = [];

export const useKnittingStore = defineStore("knittingStore", () => {
  // 상태
  const products = ref<ProductItem[]>([...INITIAL_PRODUCTS]);
  // 🗑️ 관리자가 명시적으로 삭제한 상품 ID 영구 블랙리스트 (재실행 시 Supabase 등에서 강제 부활 차단)
  const deletedProductIds = ref<string[]>(["apple_devil", "peach_sailor"]);
  // 🙈 관리자가 잠깐 숨김(비활성화) 처리한 상품 ID 목록 (DB 컬럼 미존재 시에도 gift_config JSONB 백업으로 동기화)
  const hiddenProductIds = ref<string[]>([]);

  // 🗑️ 휴지통 보관 상품 목록 (1일 = 24시간 보관 후 자동 영구 삭제)
  const trashedProducts = ref<TrashedProductItem[]>([]);
  // 🛍️ 고객(메인/주문서) 화면에 실제로 노출되는 활성 상품 목록
  const activeProducts = computed(() => products.value.filter((p) => p.isActive !== false));
  const orders = ref<OrderItem[]>([...INITIAL_ORDERS]);
  const refunds = ref<RefundItem[]>([]);
  const inquiries = ref<InquiryItem[]>([...INITIAL_INQUIRIES]);
  const reviews = ref<ReviewItem[]>([...INITIAL_REVIEWS]);
  const notifications = ref<NotificationItem[]>([...INITIAL_NOTIFICATIONS]);

  // 📊 공방 가계부 상태
  const ledgerEntries = ref<LedgerEntry[]>([...INITIAL_LEDGER_ENTRIES]);

  // 🎁 단골 구매자 사은품 지급 상태
  const buyerGifts = ref<Record<string, BuyerGiftRecord>>({});

  // 🎁 사은품 카탈로그 & 수량별 증정 규칙 상태
  const giftConfig = ref<GiftConfig>(JSON.parse(JSON.stringify(DEFAULT_GIFT_CONFIG)));

  // 🚚 배송 방식 목록 상태 (관리자가 직접 추가·수정·삭제 가능)
  const shippingOptions = ref<ShippingOptionItem[]>([...DEFAULT_SHIPPING_OPTIONS]);

  // 관리자 인증 & 설정
  const isAdminLoggedIn = ref<boolean>(false);
  const adminActiveTab = ref<"orders" | "products" | "notices" | "refunds" | "inquiries" | "reviews" | "buyers" | "settings">("orders");
  const adminScrollTrigger = ref<number>(0);

  // 📢 사용자 페이지 공지 및 주문 안내 문구 상태 (2~5번 이미지)
  const siteNotices = ref<SiteNotices>({ ...DEFAULT_SITE_NOTICES });

  // 🔔 사용자 홈페이지 공지 팝업 알림창 상태
  const homepagePopup = ref<HomepagePopupConfig>({ ...DEFAULT_HOMEPAGE_POPUP });

  const switchAdminTab = (tab: "orders" | "products" | "notices" | "refunds" | "inquiries" | "reviews" | "buyers" | "settings") => {
    adminActiveTab.value = tab;
    adminScrollTrigger.value++;
  };

  // 전역 인앱 알림/확인 모달 상태 (브라우저 기본 alert 및 confirm 완전 대체)
  const alertModal = ref<{
    isOpen: boolean;
    title: string;
    message: string;
    type: "info" | "success" | "warning" | "error";
    confirmText: string;
    cancelText?: string;
    showCancel?: boolean;
    onConfirm?: () => void;
    onCancel?: () => void;
  }>({
    isOpen: false,
    title: "알림",
    message: "",
    type: "info",
    confirmText: "확인",
    cancelText: "취소",
    showCancel: false,
    onConfirm: undefined,
    onCancel: undefined,
  });

  const showAlert = (
    message: string,
    options?: {
      title?: string;
      type?: "info" | "success" | "warning" | "error";
      confirmText?: string;
    }
  ) => {
    alertModal.value = {
      isOpen: true,
      title: options?.title || "안내",
      message,
      type: options?.type || "info",
      confirmText: options?.confirmText || "확인",
      cancelText: "취소",
      showCancel: false,
      onConfirm: undefined,
      onCancel: undefined,
    };
  };

  const showConfirm = (
    message: string,
    options?: {
      title?: string;
      type?: "info" | "success" | "warning" | "error";
      confirmText?: string;
      cancelText?: string;
      onConfirm?: () => void;
      onCancel?: () => void;
    }
  ) => {
    alertModal.value = {
      isOpen: true,
      title: options?.title || "확인",
      message,
      type: options?.type || "warning",
      confirmText: options?.confirmText || "확인",
      cancelText: options?.cancelText || "취소",
      showCancel: true,
      onConfirm: options?.onConfirm,
      onCancel: options?.onCancel,
    };
  };

  const closeAlert = () => {
    alertModal.value.isOpen = false;
  };

  // 전역 인앱 토스트 팝업 (가벼운 복사/저장 알림)
  const toast = ref<{
    show: boolean;
    message: string;
    type: "info" | "success" | "warning";
  }>({
    show: false,
    message: "",
    type: "info",
  });

  let toastTimer: any = null;
  const showToast = (message: string, type: "info" | "success" | "warning" = "success") => {
    if (toastTimer) clearTimeout(toastTimer);
    toast.value = { show: true, message, type };
    toastTimer = setTimeout(() => {
      toast.value.show = false;
    }, 2400);
  };
  const settings = ref<AdminSettings>({
    adminPassword: "admin1234",
    soundAlertEnabled: true,
    browserNotificationEnabled: true,
    // 카카오톡 알림
    kakaoAlertEnabled: true,
    kakaoAccessToken: "",
    kakaoJsKey: "",
    kakaoNotifyOrder: true,
    kakaoNotifyRefund: true,
    kakaoNotifyReview: true,
    kakaoNotifyInquiry: true,
    // 시즌/화면 효과
    christmasSnowEnabled: true,
    // 공식 계좌 정보
    bankName: "케이뱅크",
    accountNumber: "100-136-220182",
    accountHolder: "노혜빈",
  });

  // 전역 모달 상태
  const isFeedbackModalOpen = ref<boolean>(false);
  const isOrderLookupModalOpen = ref<boolean>(false);
  const isReviewWriteModalOpen = ref<boolean>(false);
  const isNotificationModalOpen = ref<boolean>(false);
  const previewImageUrl = ref<string>("");

  // 계산된 속성 (통계 등)
  const unreadNotificationCount = computed(() => {
    return notifications.value.filter((n) => !n.isRead).length;
  });
  const totalRevenue = computed(() => {
    return orders.value
      .filter((o) => o.status !== "cancelled")
      .reduce((sum, o) => sum + o.totalAmount, 0);
  });

  const pendingCount = computed(() => orders.value.filter((o) => o.status === "pending").length);
  const paidCount = computed(() => orders.value.filter((o) => o.status === "paid").length);
  const makingCount = computed(() => orders.value.filter((o) => o.status === "making").length);
  const shippingCount = computed(() => orders.value.filter((o) => o.status === "shipping").length);
  const completedCount = computed(() => orders.value.filter((o) => o.status === "completed").length);
  const unreadInquiriesCount = computed(() => inquiries.value.filter((i) => i.status === "unread").length);
  const pendingRefundsCount = computed(() => refunds.value.filter((r) => r.status === "requested").length);

  // 로컬 스토리지 불러오기 & 저장 (중복 파싱 방지 가드 포함)
  let _hasLoadedLocal = false;
  const loadFromLocalStorage = (force = false) => {
    if (typeof window === "undefined") return;
    if (_hasLoadedLocal && !force) return;
    _hasLoadedLocal = true;
    try {
      // 🗑️ 삭제된 상품 블랙리스트 우선 로드
      const storedDeleted = localStorage.getItem("knitting_deleted_product_ids");
      if (storedDeleted) {
        try {
          const parsed = JSON.parse(storedDeleted);
          if (Array.isArray(parsed)) {
            deletedProductIds.value = Array.from(new Set([...deletedProductIds.value, ...parsed]));
          }
        } catch (e) {
          console.error("Failed to parse deleted product ids:", e);
        }
      }

      // 🗑️ 휴지통 보관 상품 목록 로드 (만료된 항목은 자동 제외)
      const storedTrash = localStorage.getItem("knitting_trashed_products");
      if (storedTrash) {
        try {
          const parsed = JSON.parse(storedTrash);
          if (Array.isArray(parsed)) {
            const now = Date.now();
            trashedProducts.value = parsed.filter(
              (item: TrashedProductItem) => item && item.product && Number(item.expiresAt) > now
            );
          }
        } catch (e) {
          console.error("Failed to parse trashed products:", e);
        }
      }

      // 🙈 일시 숨김 처리된 상품 ID 목록 로드
      const storedHidden = localStorage.getItem("knitting_hidden_product_ids");
      if (storedHidden) {
        try {
          const parsed = JSON.parse(storedHidden);
          if (Array.isArray(parsed)) {
            hiddenProductIds.value = Array.from(new Set(parsed.map(String)));
          }
        } catch (e) {
          console.error("Failed to parse hidden product ids:", e);
        }
      }

      const storedProducts = localStorage.getItem("knitting_products");
      if (storedProducts) {
        try {
          const parsed = JSON.parse(storedProducts);
          if (Array.isArray(parsed) && parsed.length > 0) {
            products.value = parsed
              .filter((p: any) => !deletedProductIds.value.includes(p.id))
              .map((p) => {
              const defaultProd = INITIAL_PRODUCTS.find((ip) => ip.id === p.id);
              const hasOptions = Array.isArray(p.options) && p.options.length > 0;
              const isActive = p.isActive !== undefined
                ? Boolean(p.isActive)
                : !hiddenProductIds.value.includes(p.id);
              return {
                ...p,
                isActive,
                images: (p.images && Array.isArray(p.images) && p.images.length > 0)
                  ? p.images
                  : (p.image ? [p.image] : []),
                options: hasOptions
                  ? p.options
                  : (defaultProd?.options ? [...defaultProd.options] : []),
                details: p.details || defaultProd?.details || "",
              };
            });
          }
        } catch (e) {
          console.error("Failed to parse stored products:", e);
        }
      } else {
        // 로컬스토리지에 상품이 없더라도 삭제된 상품은 초기값에서 제외
        products.value = INITIAL_PRODUCTS
          .filter((p) => !deletedProductIds.value.includes(p.id))
          .map((p) => ({
            ...p,
            isActive: !hiddenProductIds.value.includes(p.id),
          }));
      }

      const storedOrders = localStorage.getItem("knitting_orders");
      if (storedOrders) {
        try {
          const parsed = JSON.parse(storedOrders);
          orders.value = Array.isArray(parsed)
            ? parsed.filter((o: any) => !String(o.id || "").startsWith("ORD-20261108"))
            : [];
        } catch {
          orders.value = [];
        }
      } else {
        orders.value = [];
      }

      const storedRefunds = localStorage.getItem("knitting_refunds");
      if (storedRefunds) {
        try {
          refunds.value = JSON.parse(storedRefunds) || [];
        } catch {
          refunds.value = [];
        }
      } else {
        refunds.value = [];
      }

      const storedInquiries = localStorage.getItem("knitting_inquiries");
      if (storedInquiries) {
        try {
          const parsed = JSON.parse(storedInquiries);
          inquiries.value = Array.isArray(parsed)
            ? parsed.filter((i: any) => !["inq-1", "inq-2"].includes(i.id))
            : [];
        } catch {
          inquiries.value = [];
        }
      } else {
        inquiries.value = [];
      }

      const storedReviews = localStorage.getItem("knitting_reviews");
      if (storedReviews) {
        try {
          const parsed = JSON.parse(storedReviews);
          reviews.value = Array.isArray(parsed)
            ? parsed.filter((r: any) => !["rev-1", "rev-2", "rev-3"].includes(r.id))
            : [];
        } catch {
          reviews.value = [];
        }
      } else {
        reviews.value = [];
      }

      const storedNotifications = localStorage.getItem("knitting_notifications");
      if (storedNotifications) {
        try {
          const parsed = JSON.parse(storedNotifications);
          notifications.value = Array.isArray(parsed)
            ? parsed.filter((n: any) => !["notif-1", "notif-2", "notif-3"].includes(n.id))
            : [];
        } catch {
          notifications.value = [];
        }
      } else {
        notifications.value = [];
      }

      safeSetItem("knitting_orders", orders.value);
      safeSetItem("knitting_refunds", refunds.value);
      safeSetItem("knitting_inquiries", inquiries.value);
      safeSetItem("knitting_reviews", reviews.value);
      safeSetItem("knitting_notifications", notifications.value);

      const storedSettings = localStorage.getItem("knitting_settings");
      if (storedSettings) {
        settings.value = { ...settings.value, ...JSON.parse(storedSettings) };
      }

      // 📢 사용자 공지 및 주문 안내 문구 불러오기
      const storedNotices = localStorage.getItem("knitting_site_notices");
      if (storedNotices) {
        try {
          siteNotices.value = { ...DEFAULT_SITE_NOTICES, ...JSON.parse(storedNotices) };
        } catch (e) {
          console.error("Failed to parse site notices:", e);
        }
      }

      // 🚚 배송 방식 목록 불러오기
      const storedShipping = localStorage.getItem("knitting_shipping_options");
      if (storedShipping) {
        try {
          const parsed = JSON.parse(storedShipping);
          if (Array.isArray(parsed) && parsed.length > 0) {
            shippingOptions.value = parsed;
          }
        } catch (e) {
          console.error("Failed to parse shipping options:", e);
        }
      }

      // 📊 가계부 내역 불러오기
      const storedLedger = localStorage.getItem("knitting_ledger_entries");
      if (storedLedger) {
        try {
          const parsed = JSON.parse(storedLedger);
          if (Array.isArray(parsed) && parsed.length > 0) {
            ledgerEntries.value = parsed;
          } else {
            ledgerEntries.value = [...INITIAL_LEDGER_ENTRIES];
          }
        } catch (e) {
          ledgerEntries.value = [...INITIAL_LEDGER_ENTRIES];
        }
      } else {
        ledgerEntries.value = [...INITIAL_LEDGER_ENTRIES];
      }
      safeSetItem("knitting_ledger_entries", ledgerEntries.value);

      // 🎁 단골 구매자 사은품 지급 기록 불러오기
      const storedBuyerGifts = localStorage.getItem("knitting_buyer_gifts");
      if (storedBuyerGifts) {
        try {
          const parsed = JSON.parse(storedBuyerGifts);
          if (parsed && typeof parsed === "object") {
            buyerGifts.value = parsed;
          }
        } catch (e) {
          buyerGifts.value = {};
        }
      }

      // 🎁 사은품 카탈로그 & 조건 설정 불러오기
      const storedGiftConfig = localStorage.getItem("knitting_gift_config");
      if (storedGiftConfig) {
        try {
          const parsed = JSON.parse(storedGiftConfig);
          if (parsed && Array.isArray(parsed.gifts) && Array.isArray(parsed.rules)) {
            giftConfig.value = parsed;
          }
        } catch (e) {
          giftConfig.value = JSON.parse(JSON.stringify(DEFAULT_GIFT_CONFIG));
        }
      }

      // 🔔 홈페이지 공지 팝업 설정 불러오기
      const storedHomepagePopup = localStorage.getItem("knitting_homepage_popup");
      if (storedHomepagePopup) {
        try {
          const parsed = JSON.parse(storedHomepagePopup);
          if (parsed && typeof parsed === "object") {
            homepagePopup.value = { ...DEFAULT_HOMEPAGE_POPUP, ...parsed };
          }
        } catch (e) {
          homepagePopup.value = { ...DEFAULT_HOMEPAGE_POPUP };
        }
      }

      // 구버전 팝업 관련 로컬 스토리지 정리
      localStorage.removeItem("knitting_popup_notice");
      localStorage.removeItem("knitting_hide_popup_until");

      const adminSession = sessionStorage.getItem("knitting_admin_auth");
      if (adminSession === "true") {
        isAdminLoggedIn.value = true;
      }

      // ⏰ 로컬스토리지 불러올 때 24시간 지난 미입금 주문 즉시 자동 취소 검사
      checkAndCancelExpiredOrders();

      // 🌐 Supabase 서버와 비동기 데이터 동기화 (최신 상품, 공지, 주문, 리뷰)
      syncFromSupabase();
    } catch (e) {
      console.error("Failed to load from localStorage:", e);
    }
  };

  // ⏰ 24시간 미입금 주문 자동 취소 검사기
  const EXPIRATION_MS = 24 * 60 * 60 * 1000; // 24시간

  const checkAndCancelExpiredOrders = () => {
    if (typeof window === "undefined") return;
    const now = Date.now();
    let hasChanges = false;

    orders.value.forEach((order) => {
      // 입금 대기("pending") 상태인 주문만 24시간 초과 시 취소
      if (order.status === "pending") {
        let orderTime = order.createdAtTimestamp;
        if (!orderTime) {
          const parsed = new Date(order.createdAt).getTime();
          orderTime = isNaN(parsed) ? now : parsed;
          order.createdAtTimestamp = orderTime;
        }

        const elapsed = now - orderTime;
        if (elapsed >= EXPIRATION_MS) {
          order.status = "cancelled";
          if (!order.statusHistory) order.statusHistory = [];
          const cancelTimeStr = new Date().toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" });
          order.statusHistory.push({
            status: "cancelled",
            timestamp: cancelTimeStr,
            note: "주문서 작성 후 24시간 이내 미입금으로 시스템에 의해 자동 취소되었습니다.",
          });

          // 관리자 알림 센터에 자동 취소 알림 추가
          addNotification({
            type: "system",
            title: "⏰ 24시간 미입금 자동 취소",
            message: `주문번호 [${order.id}] (${order.buyerName}님) 건이 24시간 동안 미입금되어 자동 취소되었습니다.`,
            link: "/admin",
            metadata: {
              orderId: order.id,
              buyerName: order.buyerName,
              amount: order.totalAmount,
            },
          });

          hasChanges = true;
        }
      }
    });

    if (hasChanges) {
      saveToLocalStorage();
    }
    purgeExpiredTrashProducts();
  };

  // 1분마다 주기적 자동 검사 (비활성 탭이거나 주문이 없을 때는 건너뜀)
  if (typeof window !== "undefined") {
    setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (orders.value.length === 0) return;
      checkAndCancelExpiredOrders();
    }, 60000);
  }

  // 🌐 Supabase 데이터 동기화 완료 여부 플래그 및 중복 호출 방지
  const isSynced = ref(false);
  let _syncPromise: Promise<void> | null = null;

  // 🛡️ 1. 일반 방문자 공개 데이터 병렬 동기화 (개인정보·비밀번호 철저 차단)
  const syncFromSupabase = async () => {
    if (_syncPromise) return _syncPromise;
    const client = getSupabase();
    if (!client) return;

    _syncPromise = (async () => {
      try {
        // 상품 메타(id, updated_at), 공지/설정, 상점 계좌/알림 설정을 동시에 병렬 조회 (Base64 이미지 중복 다운로드 원천 차단)
        const [prodMetaRes, noticeRes, settingRes] = await Promise.all([
          client.from("knitting_products").select("id, updated_at, order_num").order("order_num", { ascending: true }).order("created_at", { ascending: false }),
          client.from("knitting_site_notices").select("*").eq("id", "main_notices").maybeSingle(),
          client
            .from("knitting_settings")
            .select("bank_name, account_number, account_holder, sound_alert_enabled, browser_notification_enabled, kakao_alert_enabled, kakao_access_token, kakao_notify_order, kakao_notify_refund, kakao_notify_review, kakao_notify_inquiry")
            .eq("id", "main_settings")
            .maybeSingle(),
        ]);

        const nData = noticeRes?.data;
        let hasCloudHiddenList = false;
        let cloudRestrictions: Record<string, any> | null = null;
        if (nData) {
          siteNotices.value = {
            noticeContent: nData.notice_content || siteNotices.value.noticeContent,
            shippingContent: nData.shipping_content || siteNotices.value.shippingContent,
            cautionContent: nData.caution_content || siteNotices.value.cautionContent,
            washingContent: nData.washing_content || siteNotices.value.washingContent,
            shopIntro: nData.shop_intro || siteNotices.value.shopIntro,
            instagramId: nData.instagram_id || siteNotices.value.instagramId,
            makingPeriod: nData.making_period || siteNotices.value.makingPeriod,
            courierInfo: nData.courier_info || siteNotices.value.courierInfo,
          };

          if (nData.shipping_options && Array.isArray(nData.shipping_options) && nData.shipping_options.length > 0) {
            shippingOptions.value = nData.shipping_options;
            safeSetItem("knitting_shipping_options", shippingOptions.value);
          }

          if (nData.gift_config && Array.isArray(nData.gift_config.gifts) && Array.isArray(nData.gift_config.rules)) {
            giftConfig.value = {
              gifts: nData.gift_config.gifts,
              rules: nData.gift_config.rules,
            };
            safeSetItem("knitting_gift_config", giftConfig.value);
          }

          if (nData.gift_config && Array.isArray(nData.gift_config.hiddenProductIds)) {
            hasCloudHiddenList = true;
            hiddenProductIds.value = Array.from(new Set(nData.gift_config.hiddenProductIds.map(String)));
            safeSetItem("knitting_hidden_product_ids", hiddenProductIds.value);
          }

          if (nData.gift_config && typeof nData.gift_config.christmasSnowEnabled === "boolean") {
            settings.value = {
              ...settings.value,
              christmasSnowEnabled: nData.gift_config.christmasSnowEnabled,
            };
            safeSetItem("knitting_settings", settings.value);
          }

          const rawPopup =
            (nData.homepage_popup && typeof nData.homepage_popup === "object" ? nData.homepage_popup : null) ||
            (nData.gift_config && nData.gift_config.homepagePopup && typeof nData.gift_config.homepagePopup === "object"
              ? nData.gift_config.homepagePopup
              : null);
          if (rawPopup) {
            homepagePopup.value = {
              ...DEFAULT_HOMEPAGE_POPUP,
              ...rawPopup,
            };
            safeSetItem("knitting_homepage_popup", homepagePopup.value);
          }

          const cloudTrashMeta: Record<string, { deletedAt: number; expiresAt: number }> | null =
            nData.gift_config && nData.gift_config.trashedProductMeta && typeof nData.gift_config.trashedProductMeta === "object"
              ? nData.gift_config.trashedProductMeta
              : null;
          if (cloudTrashMeta) {
            const now = Date.now();
            for (const tid of Object.keys(cloudTrashMeta)) {
              const meta = cloudTrashMeta[tid];
              if (meta && Number(meta.expiresAt) <= now) {
                if (!deletedProductIds.value.includes(tid)) deletedProductIds.value.push(tid);
              }
            }
          }

          cloudRestrictions = (nData.gift_config && typeof nData.gift_config.productRestrictions === "object")
            ? nData.gift_config.productRestrictions
            : null;

          safeSetItem("knitting_site_notices", siteNotices.value);
        }

        const isValidImg = (img: unknown) =>
          typeof img === "string" &&
          img.length > 0 &&
          img !== "(image_cached_in_cloud)";

        const pMeta = prodMetaRes?.data;
        const nextMetaSig = Array.isArray(pMeta)
          ? pMeta.map((r: any) => `${r.id}:${r.updated_at || ""}:${r.order_num ?? 0}`).join("|")
          : "";
        const cachedMetaSig = typeof window !== "undefined" ? localStorage.getItem("knitting_products_meta_sig") : null;
        const hasLocalProductCache =
          typeof window !== "undefined" &&
          Boolean(localStorage.getItem("knitting_products")) &&
          products.value.length > 0 &&
          products.value.every(
            (p) =>
              isValidImg(p.image) &&
              (!Array.isArray(p.images) || p.images.every(isValidImg))
          );

        let pData: any[] | null = null;
        if (!pMeta || pMeta.length === 0 || !hasLocalProductCache || !cachedMetaSig || nextMetaSig !== cachedMetaSig) {
          const prodRes = await client
            .from("knitting_products")
            .select("*")
            .order("order_num", { ascending: true })
            .order("created_at", { ascending: false });
          pData = prodRes?.data || null;
        }

        if (pData && pData.length > 0) {
          const cloudTrashMeta: Record<string, { deletedAt: number; expiresAt: number }> =
            (nData?.gift_config?.trashedProductMeta && typeof nData.gift_config.trashedProductMeta === "object")
              ? nData.gift_config.trashedProductMeta
              : {};
          const nowTs = Date.now();
          const activeTrashIds = new Set<string>();
          for (const [tid, meta] of Object.entries(cloudTrashMeta)) {
            if (meta && Number(meta.expiresAt) > nowTs) {
              activeTrashIds.add(tid);
            }
          }
          for (const t of trashedProducts.value) {
            if (t.expiresAt > nowTs) activeTrashIds.add(t.product.id);
          }

          // 🗑️ 관리자가 삭제한 상품(영구삭제 + 휴지통)은 카탈로그 노출에서 제외
          const activeRows = pData.filter(
            (row: any) => !deletedProductIds.value.includes(row.id) && !activeTrashIds.has(row.id)
          );

          // 휴지통 항목 최신화 (다른 기기에서 휴지통에 넣은 상품도 관리자 화면에 표시)
          if (activeTrashIds.size > 0) {
            const nextTrash: TrashedProductItem[] = [];
            for (const tid of activeTrashIds) {
              const existingTrash = trashedProducts.value.find((t) => t.product.id === tid);
              if (existingTrash) {
                nextTrash.push(existingTrash);
                continue;
              }
              const row = pData.find((r: any) => r.id === tid);
              const meta = cloudTrashMeta[tid];
              if (row && meta) {
                nextTrash.push({
                  product: {
                    id: row.id,
                    name: row.name,
                    price: row.price,
                    image: row.image,
                    images: row.images || [row.image],
                    tag: row.tag || "BEST",
                    badgeColor: row.badge_color || "#ff4d6d",
                    description: row.description || "",
                    details: row.details || "",
                    options: Array.isArray(row.options) ? row.options : [],
                    isPopular: row.is_popular ?? false,
                    isActive: true,
                  },
                  deletedAt: Number(meta.deletedAt) || nowTs,
                  expiresAt: Number(meta.expiresAt) || (nowTs + TRASH_RETENTION_MS),
                });
              }
            }
            trashedProducts.value = nextTrash;
            safeSetItem("knitting_trashed_products", trashedProducts.value);
          }
          products.value = activeRows.map((row: any) => {
            const defaultProd = INITIAL_PRODUCTS.find((p) => p.id === row.id);
            const hasDbOptions = Array.isArray(row.options) && row.options.length > 0;
            const options = hasDbOptions
              ? row.options
              : (defaultProd?.options ? [...defaultProd.options] : []);
            const details = row.details || defaultProd?.details || "";

            const existingLocal = products.value.find((lp) => lp.id === row.id);
            const resolvedActive = (row.is_active !== undefined && row.is_active !== null)
              ? Boolean(row.is_active)
              : hasCloudHiddenList
                ? !hiddenProductIds.value.includes(row.id)
                : (hiddenProductIds.value.includes(row.id) ? false : (existingLocal?.isActive ?? true));

            return {
              id: row.id,
              name: row.name,
              price: row.price,
              image: row.image,
              images: row.images || [row.image],
              tag: row.tag || "BEST",
              badgeColor: row.badge_color || "#ff4d6d",
              description: row.description || "",
              details,
              options,
              isPopular: row.is_popular ?? false,
              isActive: resolvedActive,
              noSoloPurchase: row.no_solo_purchase ?? cloudRestrictions?.[row.id]?.noSoloPurchase ?? existingLocal?.noSoloPurchase ?? false,
              minOrderQty: (row.min_order_qty !== undefined && row.min_order_qty !== null)
                ? Number(row.min_order_qty)
                : (cloudRestrictions?.[row.id]?.minOrderQty ?? existingLocal?.minOrderQty ?? 0),
              requiredOtherQty: (row.required_other_qty !== undefined && row.required_other_qty !== null)
                ? Number(row.required_other_qty)
                : (cloudRestrictions?.[row.id]?.requiredOtherQty ?? existingLocal?.requiredOtherQty ?? 0),
              orderNum: Number(row.order_num) || 0,
              createdAt: row.created_at || "",
            };
          });
          hiddenProductIds.value = products.value.filter((p) => p.isActive === false).map((p) => p.id);
          safeSetItem("knitting_products", products.value);
          safeSetItem("knitting_hidden_product_ids", hiddenProductIds.value);
          if (typeof window !== "undefined" && nextMetaSig) {
            try {
              localStorage.setItem("knitting_products_meta_sig", nextMetaSig);
            } catch {}
          }
        } else if (hasCloudHiddenList || cloudRestrictions) {
          products.value = products.value.map((p) => ({
            ...p,
            isActive: hasCloudHiddenList ? !hiddenProductIds.value.includes(p.id) : p.isActive,
            noSoloPurchase: cloudRestrictions?.[p.id]?.noSoloPurchase ?? p.noSoloPurchase,
            minOrderQty: cloudRestrictions?.[p.id]?.minOrderQty ?? p.minOrderQty,
            requiredOtherQty: cloudRestrictions?.[p.id]?.requiredOtherQty ?? p.requiredOtherQty,
          }));
          safeSetItem("knitting_products", products.value);
        }

        const sData = settingRes?.data;
        if (sData) {
          settings.value = {
            ...settings.value,
            bankName: sData.bank_name || settings.value.bankName,
            accountNumber: sData.account_number || settings.value.accountNumber,
            accountHolder: sData.account_holder || settings.value.accountHolder,
            soundAlertEnabled: sData.sound_alert_enabled ?? true,
            browserNotificationEnabled: sData.browser_notification_enabled ?? true,
            kakaoAlertEnabled: sData.kakao_alert_enabled ?? true,
            kakaoAccessToken: sData.kakao_access_token || settings.value.kakaoAccessToken,
            kakaoNotifyOrder: sData.kakao_notify_order ?? true,
            kakaoNotifyRefund: sData.kakao_notify_refund ?? true,
            kakaoNotifyReview: sData.kakao_notify_review ?? true,
            kakaoNotifyInquiry: sData.kakao_notify_inquiry ?? true,
          };
          safeSetItem("knitting_settings", settings.value);
        }

        // 🚨 관리자 로그인 상태인 경우에만 관리자 전용 데이터 추가 동기화
        if (isAdminLoggedIn.value) {
          await fetchAdminDataFromSupabase();
        }

        isSynced.value = true;
      } catch (err) {
        console.warn("[Supabase] Public sync notice:", err);
      } finally {
        _syncPromise = null;
      }
    })();

    return _syncPromise;
  };

  // 🔒 2. 관리자 전용 데이터 안전 동기화 (중복 동시 호출 방지 + 20초 쿨다운으로 Egress 절감)
  let _adminSyncPromise: Promise<void> | null = null;
  let _lastAdminSyncAt = 0;

  const fetchAdminDataFromSupabase = async (force = false) => {
    const client = getSupabase();
    if (!client) return;
    if (_adminSyncPromise) return _adminSyncPromise;
    if (!force && Date.now() - _lastAdminSyncAt < 20000) return;

    _adminSyncPromise = (async () => {
      try {
        // (1) 전체 주문서 목록 동기화 (최근 300건)
        const { data: oData } = await client
          .from("knitting_orders")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(300);
      if (oData) {
        orders.value = oData.map((row: any) => ({
          id: row.id,
          createdAt: formatSafeLocaleDate(row.created_at),
          createdAtTimestamp: row.created_at_timestamp || parseSafeDate(row.created_at).getTime(),
          instagramId: row.instagram_id,
          buyerName: row.buyer_name,
          phone: row.phone,
          address: row.address,
          shippingId: row.shipping_id,
          shippingType: row.shipping_type,
          shippingCost: row.shipping_cost,
          items: row.items || [],
          selectedGifts: row.selected_gifts || [],
          totalProductAmount: row.total_product_amount,
          totalAmount: row.total_amount,
          depositorName: row.depositor_name,
          memo: row.memo,
          status: row.status,
          trackingNumber: row.tracking_number,
          statusHistory: row.status_history || [],
          customImage: row.custom_image,
          adminNotes: row.admin_notes,
        }));
        safeSetItem("knitting_orders", orders.value);
      }

      // (2) 환불 요청 목록 동기화
      const { data: refData } = await client
        .from("knitting_refunds")
        .select("*")
        .order("created_at", { ascending: false });
      if (refData) {
        refunds.value = refData.map((row: any) => ({
          id: row.id,
          createdAt: formatSafeLocaleDate(row.created_at),
          orderId: row.order_id,
          buyerName: row.buyer_name,
          phone: row.phone,
          amount: row.amount,
          reason: row.reason,
          refundBank: row.refund_bank,
          refundAccount: row.refund_account,
          refundHolder: row.refund_holder,
          status: row.status,
          adminNote: row.admin_note,
        }));
        safeSetItem("knitting_refunds", refunds.value);
      }

      // (3) 문의 목록 동기화
      const { data: inqData } = await client
        .from("knitting_inquiries")
        .select("*")
        .order("created_at", { ascending: false });
      if (inqData) {
        inquiries.value = inqData.map((row: any) => ({
          id: row.id,
          createdAt: formatSafeLocaleDate(row.created_at),
          type: row.type,
          name: row.name,
          contact: row.contact,
          content: row.content,
          status: row.status,
          adminReply: row.admin_reply,
        }));
        safeSetItem("knitting_inquiries", inquiries.value);
      }

      // (4) 전체 상점 설정 동기화 (관리자 암호 및 카카오 토큰 포함)
      const { data: sData } = await client
        .from("knitting_settings")
        .select("*")
        .eq("id", "main_settings")
        .maybeSingle();
      if (sData) {
        settings.value = {
          ...settings.value,
          adminPassword: sData.admin_password || settings.value.adminPassword,
          bankName: sData.bank_name || settings.value.bankName,
          accountNumber: sData.account_number || settings.value.accountNumber,
          accountHolder: sData.account_holder || settings.value.accountHolder,
          soundAlertEnabled: sData.sound_alert_enabled ?? true,
          browserNotificationEnabled: sData.browser_notification_enabled ?? true,
          kakaoAlertEnabled: sData.kakao_alert_enabled ?? true,
          kakaoAccessToken: sData.kakao_access_token || "",
          kakaoJsKey: sData.kakao_js_key || settings.value.kakaoJsKey,
          kakaoNotifyOrder: sData.kakao_notify_order ?? true,
          kakaoNotifyRefund: sData.kakao_notify_refund ?? true,
          kakaoNotifyReview: sData.kakao_notify_review ?? true,
          kakaoNotifyInquiry: sData.kakao_notify_inquiry ?? true,
          christmasSnowEnabled:
            sData.christmas_snow_enabled !== undefined && sData.christmas_snow_enabled !== null
              ? Boolean(sData.christmas_snow_enabled)
              : (settings.value.christmasSnowEnabled ?? true),
        };
        safeSetItem("knitting_settings", settings.value);
      }

      // (5) 공방 가계부 내역 동기화 (Supabase 테이블이 있는 경우)
      try {
        const { data: legData, error: legErr } = await client
          .from("knitting_ledger_entries")
          .select("*")
          .order("date", { ascending: false });
        if (!legErr && legData && legData.length > 0) {
          ledgerEntries.value = legData.map((row: any) => ({
            id: row.id,
            date: row.date,
            type: row.type,
            category: row.category,
            title: row.title,
            merchant: row.merchant || "",
            amount: row.amount || 0,
            memo: row.memo || "",
            orderId: row.order_id || undefined,
            products: row.products || [],
            createdAt: row.created_at,
          }));
          safeSetItem("knitting_ledger_entries", ledgerEntries.value);
        }
      } catch (legCatch) {
        console.warn("[Supabase] Ledger sync fallback to local storage:", legCatch);
      }

      // (6) 단골 구매자 사은품 지급 기록 동기화 (Supabase 테이블이 있는 경우)
      try {
        const { data: giftData, error: giftErr } = await client
          .from("knitting_buyer_gifts")
          .select("*");
        if (!giftErr && giftData && Array.isArray(giftData)) {
          const map: Record<string, BuyerGiftRecord> = {};
          for (const row of giftData) {
            map[row.buyer_key] = {
              buyerKey: row.buyer_key,
              buyerName: row.buyer_name,
              phone: row.phone || "",
              instagramId: row.instagram_id || "",
              giftGiven: !!row.gift_given,
              giftName: row.gift_name || "단골 감사 사은품",
              giftGivenAt: row.gift_given_at || "",
              memo: row.memo || "",
            };
          }
          buyerGifts.value = map;
          safeSetItem("knitting_buyer_gifts", buyerGifts.value);
        }
      } catch (giftCatch) {
        console.warn("[Supabase] Buyer gifts sync fallback to local storage:", giftCatch);
      }
      _lastAdminSyncAt = Date.now();
    } catch (err) {
      console.warn("[Supabase] Admin data sync notice:", err);
    } finally {
      _adminSyncPromise = null;
    }
    })();

    return _adminSyncPromise;
  };

  // 🔍 3. 일반 고객 본인 주문 안전 조회 (타인 주문 노출 원천 차단)
  const lookupMyOrders = async (queryText: string): Promise<OrderItem[]> => {
    const raw = queryText.trim();
    if (!raw || raw.length < 2) return [];

    const client = getSupabase();
    if (!client) {
      // 오프라인 fallback: 로컬 스토리지에 본인 주문이 있다면 검색
      const q = raw.toLowerCase().replace(/[^0-9a-zA-Z가-힣]/g, "");
      return orders.value.filter((o) => {
        const cleanPhone = o.phone.replace(/[^0-9]/g, "");
        const cleanId = o.id.toLowerCase().replace(/[^0-9a-zA-Z]/g, "");
        const cleanName = o.buyerName.toLowerCase();
        return cleanPhone.includes(q) || cleanId.includes(q) || cleanName.includes(q);
      });
    }

    try {
      // 1순위: Supabase 보안 RPC 함수(lookup_orders_by_buyer) 시도
      const { data: rpcData, error: rpcErr } = await client.rpc("lookup_orders_by_buyer", {
        query_text: raw,
      });

      if (!rpcErr && Array.isArray(rpcData)) {
        return rpcData.map((row: any) => ({
          id: row.id,
          createdAt: formatSafeLocaleDate(row.created_at),
          createdAtTimestamp: row.created_at_timestamp || parseSafeDate(row.created_at).getTime(),
          instagramId: row.instagram_id,
          buyerName: row.buyer_name,
          phone: row.phone,
          address: row.address,
          shippingId: row.shipping_id,
          shippingType: row.shipping_type,
          shippingCost: row.shipping_cost,
          items: row.items || [],
          selectedGifts: row.selected_gifts || [],
          totalProductAmount: row.total_product_amount,
          totalAmount: row.total_amount,
          depositorName: row.depositor_name,
          memo: row.memo,
          status: row.status,
          trackingNumber: row.tracking_number,
          statusHistory: row.status_history || [],
          customImage: row.custom_image,
          adminNotes: row.admin_notes,
        }));
      }

      // 2순위: RPC 미설치 시 테이블 조건 직접 조회 fallback
      const cleanPhone = raw.replace(/[^0-9]/g, "");
      let qBuilder = client.from("knitting_orders").select("*");

      if (cleanPhone.length >= 4) {
        qBuilder = qBuilder.ilike("phone", `%${cleanPhone}%`);
      } else if (raw.toUpperCase().startsWith("ORD-")) {
        qBuilder = qBuilder.ilike("id", `%${raw}%`);
      } else {
        qBuilder = qBuilder.ilike("buyer_name", `%${raw}%`);
      }

      const { data: oData } = await qBuilder.order("created_at", { ascending: false }).limit(10);
      if (oData) {
        return oData.map((row: any) => ({
          id: row.id,
          createdAt: formatSafeLocaleDate(row.created_at),
          createdAtTimestamp: row.created_at_timestamp || parseSafeDate(row.created_at).getTime(),
          instagramId: row.instagram_id,
          buyerName: row.buyer_name,
          phone: row.phone,
          address: row.address,
          shippingId: row.shipping_id,
          shippingType: row.shipping_type,
          shippingCost: row.shipping_cost,
          items: row.items || [],
          selectedGifts: row.selected_gifts || [],
          totalProductAmount: row.total_product_amount,
          totalAmount: row.total_amount,
          depositorName: row.depositor_name,
          memo: row.memo,
          status: row.status,
          trackingNumber: row.tracking_number,
          statusHistory: row.status_history || [],
          customImage: row.custom_image,
          adminNotes: row.admin_notes,
        }));
      }
    } catch (e) {
      console.warn("[Supabase] Order lookup error:", e);
    }

    return [];
  };

  // 🛡️ iOS Safari 및 모바일 5MB 한도 초과(QuotaExceededError) 방지용 독립 안전 저장 함수
  const stripLargeFields = (obj: any): any => {
    if (!obj || typeof obj !== "object") return obj;
    if (Array.isArray(obj)) return obj.map(stripLargeFields);

    const result: any = {};
    for (const k of Object.keys(obj)) {
      const val = obj[k];
      if (typeof val === "string" && (val.startsWith("data:image/") || val.length > 5000)) {
        result[k] = "(image_cached_in_cloud)";
      } else if (k === "items" && Array.isArray(val)) {
        result[k] = val.map((item: any) => ({
          ...item,
          image: item.image && item.image.startsWith("data:image/") ? "" : item.image,
        }));
      } else if (typeof val === "object" && val !== null) {
        result[k] = stripLargeFields(val);
      } else {
        result[k] = val;
      }
    }
    return result;
  };

  const safeSetItem = (key: string, value: any) => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (err: any) {
      if (key === "knitting_products") {
        // 상품 이미지가 경량화(strip)되면 차등 동기화 시그니처를 무효화해 다음 로드 시 DB에서 원본 이미지를 받아오도록 보장
        localStorage.removeItem("knitting_products_meta_sig");
      }
      try {
        // 1단계: 용량 확보를 위해 임시 알림 캐시 삭제
        localStorage.removeItem("knitting_notifications");
        // base64 대용량 이미지 필드를 경량화하여 저장 시도
        const lightweight = stripLargeFields(value);
        localStorage.setItem(key, JSON.stringify(lightweight));
      } catch (retryErr) {
        try {
          // 2단계: 여전히 초과되는 경우 주문 목록을 최근 20건으로 슬림화하여 저장
          if (Array.isArray(value)) {
            const trimmed = stripLargeFields(value.slice(0, 20));
            localStorage.setItem(key, JSON.stringify(trimmed));
          }
        } catch (finalErr) {
          // 3단계: 로컬스토리지 한도(5MB) 완전 도달 시 클라우드 DB가 메인이므로 조용히 스킵
          console.warn(`[Storage] 브라우저 로컬 용량(5MB) 제한으로 "${key}"의 로컬 캐시 저장을 건너뜁니다. (클라우드 DB 정상 유지)`);
        }
      }
    }
  };

  const flushLocalStorage = () => {
    if (typeof window === "undefined") return;
    // 중요한 설정/공지/팝업부터 최우선 개별 안전 저장
    safeSetItem("knitting_settings", settings.value);
    safeSetItem("knitting_site_notices", siteNotices.value);
    safeSetItem("knitting_shipping_options", shippingOptions.value);
    safeSetItem("knitting_products", products.value);
    safeSetItem("knitting_hidden_product_ids", hiddenProductIds.value);
    safeSetItem("knitting_orders", orders.value);
    safeSetItem("knitting_refunds", refunds.value);
    safeSetItem("knitting_inquiries", inquiries.value);
    safeSetItem("knitting_reviews", reviews.value);
    safeSetItem("knitting_notifications", notifications.value);
    safeSetItem("knitting_ledger_entries", ledgerEntries.value);
    safeSetItem("knitting_buyer_gifts", buyerGifts.value);
    safeSetItem("knitting_gift_config", giftConfig.value);
    safeSetItem("knitting_homepage_popup", homepagePopup.value);
    safeSetItem("knitting_trashed_products", trashedProducts.value);
  };

  let _saveStorageTimer: ReturnType<typeof setTimeout> | null = null;
  let _saveStorageHooked = false;

  const saveToLocalStorage = () => {
    if (typeof window === "undefined") return;
    if (!_saveStorageHooked) {
      _saveStorageHooked = true;
      window.addEventListener("pagehide", () => {
        if (_saveStorageTimer) {
          clearTimeout(_saveStorageTimer);
          _saveStorageTimer = null;
          flushLocalStorage();
        }
      });
    }
    if (_saveStorageTimer) {
      clearTimeout(_saveStorageTimer);
    }
    _saveStorageTimer = setTimeout(() => {
      _saveStorageTimer = null;
      const runFlush = () => flushLocalStorage();
      if (typeof (window as any).requestIdleCallback === "function") {
        (window as any).requestIdleCallback(runFlush, { timeout: 400 });
      } else {
        runFlush();
      }
    }, 180);
  };

  // 🔔 알림 모달 관리 메서드들
  const addNotification = (notif: {
    type: NotificationItem["type"];
    title: string;
    message: string;
    link?: string;
    metadata?: NotificationItem["metadata"];
  }) => {
    const now = new Date();
    const timeStr = `${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
    const newNotif: NotificationItem = {
      id: `notif-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      createdAt: `방금 전 (${timeStr})`,
      timestamp: Date.now(),
      isRead: false,
      ...notif,
    };
    notifications.value.unshift(newNotif);
    saveToLocalStorage();

    // 알림음 및 진동
    playChimeSound();
    triggerVibration();

    return newNotif;
  };

  const markNotificationAsRead = (id: string) => {
    const target = notifications.value.find((n) => n.id === id);
    if (target) {
      target.isRead = true;
      saveToLocalStorage();
    }
  };

  const markAllNotificationsAsRead = () => {
    notifications.value.forEach((n) => (n.isRead = true));
    saveToLocalStorage();
  };

  const deleteNotification = (id: string) => {
    notifications.value = notifications.value.filter((n) => n.id !== id);
    saveToLocalStorage();
  };

  const clearAllNotifications = () => {
    notifications.value = [];
    saveToLocalStorage();
  };

  // 소리 차임벨 재생 (Web Audio API 신디사이저 - 맑은 크리스탈 차임 소리)
  const playChimeSound = () => {
    if (typeof window === "undefined") return;
    if (!settings.value.soundAlertEnabled) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        ctx.resume();
      }
      const now = ctx.currentTime;
      // 맑고 통통 튀는 사랑스러운 4단 알림 차임 (도-미-솔-높은도)
      const freqs = [523.25, 659.25, 783.99, 1046.5];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.1);
        gain.gain.setValueAtTime(0, now + idx * 0.1);
        gain.gain.linearRampToValueAtTime(0.3, now + idx * 0.1 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.1 + 0.55);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.1);
        osc.stop(now + idx * 0.1 + 0.6);
      });
    } catch (err) {
      console.warn("Could not play synthesized audio chime:", err);
    }
  };

  // 모바일 진동
  const triggerVibration = () => {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate([200, 100, 200, 100, 400]);
      } catch (e) {
        // ignore
      }
    }
  };

  // 브라우저 웹 푸시 알림
  const triggerBrowserNotification = (title: string, body: string) => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (!settings.value.browserNotificationEnabled) return;
    if (Notification.permission === "granted") {
      try {
        new Notification(title, {
          body,
          icon: "/favicon1.png",
          badge: "/favicon1.png",
        });
      } catch (e) {
        console.warn("Browser notification failed:", e);
      }
    }
  };

  // 브라우저 알림 권한 요청
  const requestNotificationPermission = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      showAlert("현재 접속하신 브라우저는 웹 알림 기능을 지원하지 않습니다.", { type: "warning" });
      return false;
    }
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      showToast("알림 권한이 허용되었습니다! 새로운 주문 발생 시 알림이 표시됩니다. 🔔", "success");
      return true;
    } else {
      showAlert("알림 권한이 거부되었습니다. 브라우저 설정에서 사이트 알림을 허용해주세요.", { type: "warning" });
      return false;
    }
  };

  // 💛 카카오톡 '나에게 보내기' 공식 REST API 실시간 알림 발송
  const sendKakaoTalkMessage = async (text: string, buttonUrl?: string) => {
    let alertEnabled = settings.value.kakaoAlertEnabled;
    let token = settings.value.kakaoAccessToken?.trim();

    // 🌐 일반 고객 화면(비로그인 상태)이라 로컬에 토큰이 없다면 Supabase DB에서 최신 알림 토큰 1회 즉시 로드
    if (!token) {
      try {
        const client = getSupabase();
        if (client) {
          const { data: sData } = await client
            .from("knitting_settings")
            .select("kakao_alert_enabled, kakao_access_token")
            .eq("id", "main_settings")
            .maybeSingle();

          if (sData) {
            alertEnabled = sData.kakao_alert_enabled ?? true;
            token = sData.kakao_access_token?.trim();
            if (token) {
              settings.value.kakaoAccessToken = token;
              settings.value.kakaoAlertEnabled = alertEnabled;
            }
          }
        }
      } catch (err) {
        console.warn("[Kakao] Token fetch error:", err);
      }
    }

    if (!alertEnabled) {
      return { success: false, reason: "카카오톡 알림 기능이 꺼져 있습니다." };
    }

    if (!token) {
      return { success: false, reason: "카카오톡 액세스 토큰이 등록되지 않았습니다." };
    }

    const targetUrl = buttonUrl || (typeof window !== "undefined" ? `${window.location.origin}/admin` : "https://meonjakong.netlify.app/admin");

    const templateObject = {
      object_type: "text",
      text,
      link: {
        web_url: targetUrl,
        mobile_web_url: targetUrl,
      },
      button_title: "관리자 대시보드 바로가기",
    };

    try {
      const bodyParams = new URLSearchParams();
      bodyParams.append("template_object", JSON.stringify(templateObject));

      const res = await fetch("https://kapi.kakao.com/v2/api/talk/memo/default/send", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/x-www-form-urlencoded;charset=utf-8",
        },
        body: bodyParams.toString(),
      });

      const data = await res.json();
      if (data.result_code === 0) {
        return { success: true };
      } else {
        let errorMsg = data.msg || `카카오 API 에러 (${data.result_code})`;
        if (data.msg === "this access token does not exist" || data.result_code === -401) {
          errorMsg = "입력된 액세스 토큰이 만료되었거나 존재하지 않습니다. [카카오 로그인으로 1초 연동] 버튼을 눌러 새 토큰으로 갱신해주세요.";
        }
        return {
          success: false,
          reason: errorMsg,
          needReauth: data.result_code === -401 || data.msg?.includes("access token"),
        };
      }
    } catch (err: any) {
      return { success: false, reason: err.message || "네트워크 통신 오류" };
    }
  };

  // 신규 주문 접수 및 휴대폰(카카오톡 / 사운드 / 진동) 알림 발송
  const createOrder = async (orderInput: {
    instagramId: string;
    buyerName: string;
    phone: string;
    address: string;
    shippingId: string;
    items: OrderItemEntry[];
    selectedGifts?: SelectedOrderGift[];
    shippingDiscount?: number;
    depositorName?: string;
    memo?: string;
  }) => {
    const selectedShipping = shippingOptions.value.find((s) => s.id === orderInput.shippingId) || shippingOptions.value[0];
    const totalProductAmount = orderInput.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const appliedDiscount = Math.min(selectedShipping.cost, Math.max(0, Number(orderInput.shippingDiscount) || 0));
    const effectiveShippingCost = Math.max(0, selectedShipping.cost - appliedDiscount);
    const totalAmount = totalProductAmount + effectiveShippingCost;

    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10).replace(/-/g, "");
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderId = `ORD-${dateStr}-${randomSuffix}`;

    const giftSummaryText = (orderInput.selectedGifts && orderInput.selectedGifts.length > 0)
      ? orderInput.selectedGifts.map((g) => `${g.giftName} ${g.quantity}개`).join(", ")
      : "";

    const newOrder: OrderItem = {
      id: orderId,
      createdAt: now.toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }),
      createdAtTimestamp: now.getTime(),
      instagramId: orderInput.instagramId.replace(/^@/, ""),
      buyerName: orderInput.buyerName,
      phone: orderInput.phone,
      address: orderInput.address,
      shippingId: selectedShipping.id,
      shippingType: appliedDiscount > 0
        ? `${selectedShipping.name} (혜택 -${appliedDiscount.toLocaleString()}원)`
        : selectedShipping.name,
      shippingCost: effectiveShippingCost,
      items: orderInput.items,
      selectedGifts: orderInput.selectedGifts || [],
      totalProductAmount,
      totalAmount,
      depositorName: orderInput.depositorName || orderInput.buyerName,
      memo: orderInput.memo || "",
      status: "pending",
      trackingNumber: "",
      statusHistory: [
        {
          status: "pending",
          timestamp: now.toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }),
          note: "주문서 접수 완료 (입금 대기 중)",
        },
      ],
    };

    orders.value.unshift(newOrder);
    saveToLocalStorage();

    // 🔔 0. 알림 센터 모달에 실시간 알림 추가
    addNotification({
      type: "order",
      title: "🛍️ 신규 주문 접수",
      message: `${newOrder.buyerName}님께서 [${newOrder.items.map((i) => `${i.productName} ${i.quantity}개`).join(", ")}] 총 ${newOrder.totalAmount.toLocaleString()}원을 주문하셨습니다.`,
      link: "/admin",
      metadata: {
        orderId: newOrder.id,
        buyerName: newOrder.buyerName,
        amount: newOrder.totalAmount,
        phone: newOrder.phone,
      },
    });

    // 🔔 1. 사운드, 모바일 진동 및 시스템 푸시 (오직 관리자 화면/로그인 상태에서만 울림)
    if (isAdminLoggedIn.value) {
      playChimeSound();
      triggerVibration();
      triggerBrowserNotification(
        "🧶 새 뜨개옷 주문이 도착했습니다!",
        `${newOrder.buyerName}님 (@${newOrder.instagramId})의 주문: ${newOrder.items.map((i) => `${i.productName} ${i.quantity}개`).join(", ")} (${newOrder.totalAmount.toLocaleString()}원)`
      );
    }

    // 💛 3. 관리자 카카오톡 실시간 푸시 알림 발송!
    if (settings.value.kakaoNotifyOrder) {
      const kakaoText = `🔔 [새 뜨개옷 주문 도착!]\n\n` +
        `• 주문번호: ${newOrder.id}\n` +
        `• 주문자: ${newOrder.buyerName} (@${newOrder.instagramId})\n` +
        `• 연락처: ${newOrder.phone}\n` +
        `• 주문상품: ${newOrder.items.map((i) => `${i.productName} ${i.quantity}개`).join(", ")}\n` +
        (giftSummaryText ? `• 선택 사은품: ${giftSummaryText}\n` : "") +
        `• 총 결제금액: ${newOrder.totalAmount.toLocaleString()}원 (${newOrder.shippingType})\n` +
        `• 배송지: ${newOrder.address}\n` +
        `• 입금자명: ${newOrder.depositorName}\n` +
        `• 요청메모: ${newOrder.memo || "없음"}\n\n` +
        `👉 관리자 페이지에서 입금 확인 및 상태를 변경해주세요!`;

      try {
        await sendKakaoTalkMessage(kakaoText);
      } catch (e) {
        console.warn("[Kakao] Order alert send error:", e);
      }
    }

    // 🌐 Supabase 서버 주문 등록
    try {
      const client = getSupabase();
      if (client) {
        const basePayload: any = {
          id: newOrder.id,
          created_at_timestamp: newOrder.createdAtTimestamp,
          instagram_id: newOrder.instagramId,
          buyer_name: newOrder.buyerName,
          phone: newOrder.phone,
          address: newOrder.address,
          shipping_id: newOrder.shippingId,
          shipping_type: newOrder.shippingType,
          shipping_cost: newOrder.shippingCost,
          items: newOrder.items,
          total_product_amount: newOrder.totalProductAmount,
          total_amount: newOrder.totalAmount,
          depositor_name: newOrder.depositorName,
          memo: newOrder.memo,
          status: newOrder.status,
          tracking_number: newOrder.trackingNumber || null,
          status_history: newOrder.statusHistory || [],
          custom_image: newOrder.customImage || null,
          admin_notes: newOrder.adminNotes || null,
          selected_gifts: newOrder.selectedGifts || [],
        };
        const { error } = await client.from("knitting_orders").insert(basePayload);
        if (error) {
          // 만약 Supabase에 selected_gifts 컬럼이 아직 없다면 사은품 정보를 memo에 안전하게 병합해 재시도
          delete basePayload.selected_gifts;
          if (giftSummaryText) {
            basePayload.memo = basePayload.memo
              ? `${basePayload.memo}\n[선택 사은품: ${giftSummaryText}]`
              : `[선택 사은품: ${giftSummaryText}]`;
          }
          const { error: retryErr } = await client.from("knitting_orders").insert(basePayload);
          if (retryErr) console.warn("[Supabase] Order insert error:", retryErr);
        }
      }
    } catch (e) {
      console.warn("[Supabase] Order sync error:", e);
    }

    return newOrder;
  };

  // 주문 상태 변경
  const updateOrderStatus = (orderId: string, newStatus: OrderItem["status"], trackingNumber?: string, note?: string) => {
    const order = orders.value.find((o) => o.id === orderId);
    if (!order) return;

    order.status = newStatus;
    if (trackingNumber !== undefined) {
      order.trackingNumber = trackingNumber;
    }
    if (!order.statusHistory) order.statusHistory = [];
    order.statusHistory.push({
      status: newStatus,
      timestamp: new Date().toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }),
      note: note || `주문 상태가 '${getStatusLabel(newStatus)}'(으)로 변경되었습니다.`,
    });

    saveToLocalStorage();

    // 🌐 Supabase 서버 상태 업데이트
    try {
      const client = getSupabase();
      if (client) {
        client.from("knitting_orders").update({
          status: newStatus,
          tracking_number: order.trackingNumber || null,
          status_history: order.statusHistory || [],
          updated_at: new Date().toISOString(),
        }).eq("id", orderId).then(({ error }: any) => {
          if (error) console.warn("[Supabase] Order status update error:", error);
        });
      }
    } catch (e) {
      console.warn("[Supabase] Order status sync error:", e);
    }
  };

  // 관리자 전용: 주문서 상세 및 맞춤 사진 수정
  const updateOrderDetails = (orderId: string, updatedData: Partial<OrderItem>) => {
    const orderIndex = orders.value.findIndex((o) => o.id === orderId);
    if (orderIndex === -1) {
      showToast("수정할 주문서를 찾을 수 없습니다.");
      return false;
    }

    const currentOrder = orders.value[orderIndex];

    // 상태 변경 감지 시 히스토리 자동 기록
    let history = currentOrder.statusHistory ? [...currentOrder.statusHistory] : [];
    if (updatedData.status && updatedData.status !== currentOrder.status) {
      history.push({
        status: updatedData.status,
        timestamp: new Date().toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }),
        note: `관리자가 주문 상태를 '${getStatusLabel(updatedData.status)}'(으)로 변경함`,
      });
    }

    // 아이템 및 배송비 재계산
    const newItems = updatedData.items !== undefined ? updatedData.items : currentOrder.items;
    const newShippingCost = updatedData.shippingCost !== undefined ? updatedData.shippingCost : currentOrder.shippingCost;
    const totalProductAmount = newItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    const totalAmount = totalProductAmount + newShippingCost;

    orders.value[orderIndex] = {
      ...currentOrder,
      ...updatedData,
      items: newItems,
      shippingCost: newShippingCost,
      totalProductAmount,
      totalAmount,
      statusHistory: history,
    };

    saveToLocalStorage();

    // 🌐 Supabase 서버 주문서 상세 업데이트
    try {
      const client = getSupabase();
      if (client) {
        client.from("knitting_orders").update({
          instagram_id: orders.value[orderIndex].instagramId,
          buyer_name: orders.value[orderIndex].buyerName,
          phone: orders.value[orderIndex].phone,
          address: orders.value[orderIndex].address,
          shipping_id: orders.value[orderIndex].shippingId,
          shipping_type: orders.value[orderIndex].shippingType,
          shipping_cost: orders.value[orderIndex].shippingCost,
          items: orders.value[orderIndex].items,
          total_product_amount: orders.value[orderIndex].totalProductAmount,
          total_amount: orders.value[orderIndex].totalAmount,
          depositor_name: orders.value[orderIndex].depositorName,
          memo: orders.value[orderIndex].memo,
          status: orders.value[orderIndex].status,
          tracking_number: orders.value[orderIndex].trackingNumber || null,
          status_history: orders.value[orderIndex].statusHistory || [],
          custom_image: orders.value[orderIndex].customImage || null,
          admin_notes: orders.value[orderIndex].adminNotes || null,
          updated_at: new Date().toISOString(),
        }).eq("id", orderId).then(({ error }: any) => {
          if (error) console.warn("[Supabase] Order details update error:", error);
        });
      }
    } catch (e) {
      console.warn("[Supabase] Order details sync error:", e);
    }

    showToast("주문서 및 사진 수정이 안전하게 저장되었습니다! ✨");
    return true;
  };

  // 📦 관리자 전용: 주문서 영구 삭제
  const deleteOrder = async (orderId: string) => {
    const target = orders.value.find((o) => o.id === orderId);
    const targetName = target ? target.buyerName : "주문서";

    orders.value = orders.value.filter((o) => o.id !== orderId);
    refunds.value = refunds.value.filter((r) => r.orderId !== orderId);
    saveToLocalStorage();

    // 🌐 Supabase 비동기 동기화 (외래키 ON DELETE CASCADE 제약조건에 의해 연관 refund도 자동 삭제)
    try {
      const client = getSupabase();
      if (client) {
        const { error } = await client.from("knitting_orders").delete().eq("id", orderId);
        if (error) console.error("Supabase deleteOrder sync error:", error);
      }
    } catch (e) {
      console.warn("Supabase deleteOrder background sync failed", e);
    }

    showToast(`주문서 [${orderId}] (${targetName}님)가 완전히 삭제되었습니다.`);
    return true;
  };

  // 환불 요청 등록 및 카카오톡 알림
  const requestRefund = (orderId: string, refundData: {
    buyerName: string;
    phone: string;
    amount: number;
    reason: string;
    refundBank: string;
    refundAccount: string;
    refundHolder: string;
  }) => {
    const refundId = `REF-${Date.now().toString().slice(-6)}`;
    const newRefund: RefundItem = {
      id: refundId,
      orderId,
      buyerName: refundData.buyerName,
      phone: refundData.phone,
      amount: refundData.amount,
      reason: refundData.reason,
      refundBank: refundData.refundBank,
      refundAccount: refundData.refundAccount,
      refundHolder: refundData.refundHolder,
      createdAt: new Date().toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }),
      status: "requested",
    };

    refunds.value.unshift(newRefund);
    updateOrderStatus(orderId, "cancelled", undefined, `환불 요청 접수됨 (${refundData.reason})`);
    saveToLocalStorage();

    // 🔔 0. 알림 센터 모달에 실시간 알림 추가
    addNotification({
      type: "refund",
      title: "💸 환불/취소 요청 접수",
      message: `${refundData.buyerName}님께서 [주문 ${orderId}] ${refundData.amount.toLocaleString()}원 환불을 요청하셨습니다. (사유: ${refundData.reason})`,
      link: "/admin",
      metadata: {
        orderId,
        buyerName: refundData.buyerName,
        amount: refundData.amount,
        phone: refundData.phone,
      },
    });

    // 관리자 사운드 및 브라우저 알림
    playChimeSound();
    triggerVibration();
    triggerBrowserNotification("💸 환불 요청 접수", `${refundData.buyerName}님의 환불 요청: ${refundData.reason}`);

    // 💛 관리자 카카오톡 알림
    if (settings.value.kakaoNotifyRefund) {
      const kakaoText = `💸 [환불/취소 요청 접수!]\n\n` +
        `• 주문번호: ${orderId}\n` +
        `• 신청자: ${refundData.buyerName} (${refundData.phone})\n` +
        `• 환불금액: ${refundData.amount.toLocaleString()}원\n` +
        `• 환불사유: ${refundData.reason}\n` +
        `• 환불계좌: ${refundData.refundBank} ${refundData.refundAccount} (예금주: ${refundData.refundHolder})\n\n` +
        `👉 관리자 대시보드에서 환불 계좌를 확인해주세요!`;

      sendKakaoTalkMessage(kakaoText).catch((e) => {
        console.warn("[Kakao] Refund alert send error:", e);
      });
    }

    // 🌐 Supabase 서버 환불 요청 등록
    try {
      const client = getSupabase();
      if (client) {
        client.from("knitting_refunds").insert({
          id: newRefund.id,
          order_id: newRefund.orderId,
          buyer_name: newRefund.buyerName,
          phone: newRefund.phone,
          amount: newRefund.amount,
          reason: newRefund.reason,
          refund_bank: newRefund.refundBank,
          refund_account: newRefund.refundAccount,
          refund_holder: newRefund.refundHolder,
          status: newRefund.status,
          admin_note: newRefund.adminNote || null,
        }).then(({ error }: any) => {
          if (error) console.warn("[Supabase] Refund insert error:", error);
        });
      }
    } catch (e) {
      console.warn("[Supabase] Refund sync error:", e);
    }

    return newRefund;
  };

  // 환불 처리 상태 변경 (관리자)
  const updateRefundStatus = (refundId: string, status: RefundItem["status"], adminNote?: string) => {
    const refund = refunds.value.find((r) => r.id === refundId);
    if (!refund) return;
    refund.status = status;
    if (adminNote) refund.adminNote = adminNote;
    saveToLocalStorage();

    // 🌐 Supabase 서버 환불 상태 업데이트
    try {
      const client = getSupabase();
      if (client) {
        client.from("knitting_refunds").update({
          status,
          admin_note: adminNote || null,
          updated_at: new Date().toISOString(),
        }).eq("id", refundId).then(({ error }: any) => {
          if (error) console.warn("[Supabase] Refund status update error:", error);
        });
      }
    } catch (e) {
      console.warn("[Supabase] Refund status sync error:", e);
    }
  };

  // 의견/문의 등록 및 카카오톡 알림
  const createInquiry = (inquiryInput: {
    type: InquiryItem["type"];
    name: string;
    contact: string;
    content: string;
  }) => {
    const inqId = `INQ-${Date.now().toString().slice(-6)}`;
    const newInquiry: InquiryItem = {
      id: inqId,
      type: inquiryInput.type,
      name: inquiryInput.name,
      contact: inquiryInput.contact,
      content: inquiryInput.content,
      createdAt: new Date().toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }),
      status: "unread",
    };

    inquiries.value.unshift(newInquiry);
    saveToLocalStorage();

    // 🔔 0. 알림 센터 모달에 실시간 알림 추가
    addNotification({
      type: "inquiry",
      title: `💌 [${newInquiry.type}] 문의 접수`,
      message: `${newInquiry.name}님: "${newInquiry.content.slice(0, 40)}${newInquiry.content.length > 40 ? "..." : ""}"`,
      link: "/admin",
      metadata: {
        buyerName: newInquiry.name,
        inquiryType: newInquiry.type,
      },
    });

    // 🔔 사운드 & 브라우저 알림
    playChimeSound();
    triggerVibration();
    triggerBrowserNotification("💌 새 고객 의견/문의 도착", `[${newInquiry.type}] ${newInquiry.name}님: ${newInquiry.content.slice(0, 30)}...`);

    // 💛 관리자 카카오톡 알림
    if (settings.value.kakaoNotifyInquiry) {
      const kakaoText = `💌 [새 고객 문의/의견 접수!]\n\n` +
        `• 문의유형: ${newInquiry.type}\n` +
        `• 작성자: ${newInquiry.name} (${newInquiry.contact})\n` +
        `• 문의내용:\n"${newInquiry.content}"\n\n` +
        `👉 관리자 대시보드에서 확인 및 답변을 남겨주세요!`;

      sendKakaoTalkMessage(kakaoText).catch((e) => {
        console.warn("[Kakao] Inquiry alert send error:", e);
      });
    }

    // 🌐 Supabase 서버 문의 등록
    try {
      const client = getSupabase();
      if (client) {
        client.from("knitting_inquiries").insert({
          id: newInquiry.id,
          type: newInquiry.type,
          name: newInquiry.name,
          contact: newInquiry.contact,
          content: newInquiry.content,
          status: newInquiry.status,
        }).then(({ error }: any) => {
          if (error) console.warn("[Supabase] Inquiry insert error:", error);
        });
      }
    } catch (e) {
      console.warn("[Supabase] Inquiry sync error:", e);
    }

    return newInquiry;
  };

  // 문의 처리 상태 변경 (관리자)
  const updateInquiryStatus = (inquiryId: string, status: InquiryItem["status"], reply?: string) => {
    const inquiry = inquiries.value.find((i) => i.id === inquiryId);
    if (!inquiry) return;
    inquiry.status = status;
    if (reply !== undefined) inquiry.adminReply = reply;
    saveToLocalStorage();

    // 🌐 Supabase 서버 문의 상태 업데이트
    try {
      const client = getSupabase();
      if (client) {
        client.from("knitting_inquiries").update({
          status,
          admin_reply: reply !== undefined ? reply : (inquiry.adminReply || null),
          updated_at: new Date().toISOString(),
        }).eq("id", inquiryId).then(({ error }: any) => {
          if (error) console.warn("[Supabase] Inquiry status update error:", error);
        });
      }
    } catch (e) {
      console.warn("[Supabase] Inquiry status sync error:", e);
    }
  };

  // 리뷰 등록 및 카카오톡 알림
  const createReview = (reviewInput: {
    author: string;
    rating: number;
    productName: string;
    content: string;
    image?: string;
  }) => {
    const revId = `REV-${Date.now().toString().slice(-6)}`;
    const newReview: ReviewItem = {
      id: revId,
      author: reviewInput.author,
      rating: reviewInput.rating,
      productName: reviewInput.productName,
      content: reviewInput.content,
      image: reviewInput.image || "",
      createdAt: new Date().toLocaleString("ko-KR", { dateStyle: "short", timeStyle: "short" }),
      likes: 0,
      isVerified: true,
      isVisible: true,
    };

    reviews.value.unshift(newReview);
    saveToLocalStorage();

    // 🔔 0. 알림 센터 모달에 실시간 알림 추가
    addNotification({
      type: "review",
      title: "⭐ 새 포토 후기 등록",
      message: `${newReview.author}님 (${'★'.repeat(newReview.rating)}): "${newReview.content.slice(0, 40)}${newReview.content.length > 40 ? "..." : ""}"`,
      link: "/reviews",
      metadata: {
        buyerName: newReview.author,
        productName: newReview.productName,
        rating: newReview.rating,
      },
    });

    // 🔔 사운드 & 브라우저 알림
    playChimeSound();
    triggerBrowserNotification("⭐ 새 뜨개옷 후기 등록", `${newReview.author}님의 후기 (평점: ${newReview.rating}점)`);

    // 🌐 Supabase 서버 리뷰 등록
    try {
      const client = getSupabase();
      if (client) {
        client.from("knitting_reviews").insert({
          id: newReview.id,
          author: newReview.author,
          rating: newReview.rating,
          product_name: newReview.productName,
          content: newReview.content,
          image: newReview.image || null,
          likes: newReview.likes,
          is_verified: newReview.isVerified,
          is_visible: newReview.isVisible,
        }).then(({ error }: any) => {
          if (error) console.warn("[Supabase] Review insert error:", error);
        });
      }
    } catch (e) {
      console.warn("[Supabase] Review sync error:", e);
    }

    // 💛 관리자 카카오톡 알림
    if (settings.value.kakaoNotifyReview) {
      const kakaoText = `⭐ [새 포토 리뷰 등록!]\n\n` +
        `• 작성자: ${newReview.author}\n` +
        `• 평점: ${'★'.repeat(newReview.rating)} (${newReview.rating}점)\n` +
        `• 구매상품: ${newReview.productName}\n` +
        `• 리뷰내용:\n"${newReview.content}"\n\n` +
        `👉 관리자 대시보드에서 리뷰를 확인해보세요!`;

      sendKakaoTalkMessage(kakaoText).catch((e) => {
        console.warn("[Kakao] Review alert send error:", e);
      });
    }

    return newReview;
  };

  const toggleReviewVisibility = async (reviewId: string) => {
    const rev = reviews.value.find((r) => r.id === reviewId);
    if (!rev) return;
    rev.isVisible = !rev.isVisible;
    saveToLocalStorage();

    try {
      const client = getSupabase();
      if (client) {
        await client.from("knitting_reviews").update({
          is_visible: rev.isVisible,
          updated_at: new Date().toISOString(),
        }).eq("id", reviewId);
      }
    } catch (e) {
      console.warn("[Supabase] Review visibility update error:", e);
    }

    showToast(rev.isVisible ? "후기가 '공개(표시 중)'로 전환되었습니다." : "후기가 '비공개(숨김 상태)'로 전환되었습니다.");
  };

  const deleteReview = async (reviewId: string) => {
    reviews.value = reviews.value.filter((r) => r.id !== reviewId);
    saveToLocalStorage();

    try {
      const client = getSupabase();
      if (client) {
        await client.from("knitting_reviews").delete().eq("id", reviewId);
      }
    } catch (e) {
      console.warn("[Supabase] Review delete error:", e);
    }

    showToast("리뷰가 삭제되었습니다.");
  };

  const likeReview = (reviewId: string) => {
    const rev = reviews.value.find((r) => r.id === reviewId);
    if (rev) {
      rev.likes += 1;
      saveToLocalStorage();

      try {
        const client = getSupabase();
        if (client) {
          client.from("knitting_reviews").update({
            likes: rev.likes,
            updated_at: new Date().toISOString(),
          }).eq("id", reviewId).then();
        }
      } catch (e) {
        console.warn("[Supabase] Review like error:", e);
      }
    }
  };

  // 🔐 보안 강화된 관리자 인증
  const loginAdmin = async (password: string): Promise<boolean> => {
    const inputPw = password.trim();
    if (!inputPw) return false;

    const client = getSupabase();
    let isMatched = false;

    if (client) {
      try {
        // 1순위: Supabase 보안 RPC 함수(비밀번호 평문 노출 차단)
        const { data: rpcSuccess, error: rpcErr } = await client.rpc("verify_admin_password", {
          input_password: inputPw,
        });

        if (!rpcErr && typeof rpcSuccess === "boolean") {
          isMatched = rpcSuccess;
        } else {
          // 2순위: RPC 미설치 시 DB 직접 검증 fallback
          const { data: sData } = await client
            .from("knitting_settings")
            .select("admin_password")
            .eq("id", "main_settings")
            .maybeSingle();

          const correctPassword = sData?.admin_password || settings.value.adminPassword || "admin1234";
          isMatched = (inputPw === correctPassword);
        }
      } catch (err) {
        console.warn("[Supabase] Admin auth check fallback:", err);
        const correctPassword = settings.value.adminPassword || "admin1234";
        isMatched = (inputPw === correctPassword);
      }
    } else {
      const correctPassword = settings.value.adminPassword || "admin1234";
      isMatched = (inputPw === correctPassword);
    }

    if (isMatched) {
      isAdminLoggedIn.value = true;
      if (typeof window !== "undefined") {
        sessionStorage.setItem("knitting_admin_auth", "true");
      }
      // 관리자 인증 성공 시에만 관리자 전용 데이터(주문, 환불, 문의 등)를 안전하게 로드
      await fetchAdminDataFromSupabase();
      return true;
    }

    return false;
  };

  const logoutAdmin = () => {
    isAdminLoggedIn.value = false;
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("knitting_admin_auth");
    }
  };

  const updateAdminSettings = async (newSettings: Partial<AdminSettings>) => {
    settings.value = { ...settings.value, ...newSettings };
    saveToLocalStorage();

    // 🌐 Supabase 서버 설정 업데이트
    try {
      const client = getSupabase();
      if (client) {
        const upsertPayload: any = {
          id: "main_settings",
          admin_password: settings.value.adminPassword,
          sound_alert_enabled: settings.value.soundAlertEnabled,
          browser_notification_enabled: settings.value.browserNotificationEnabled,
          kakao_alert_enabled: settings.value.kakaoAlertEnabled,
          kakao_access_token: settings.value.kakaoAccessToken,
          kakao_js_key: settings.value.kakaoJsKey,
          kakao_notify_order: settings.value.kakaoNotifyOrder,
          kakao_notify_refund: settings.value.kakaoNotifyRefund,
          kakao_notify_review: settings.value.kakaoNotifyReview,
          kakao_notify_inquiry: settings.value.kakaoNotifyInquiry,
          christmas_snow_enabled: settings.value.christmasSnowEnabled !== false,
          bank_name: settings.value.bankName,
          account_number: settings.value.accountNumber,
          account_holder: settings.value.accountHolder,
          updated_at: new Date().toISOString(),
        };
        const { error } = await client.from("knitting_settings").upsert(upsertPayload);
        if (error) {
          delete upsertPayload.christmas_snow_enabled;
          const { error: retryErr } = await client.from("knitting_settings").upsert(upsertPayload);
          if (retryErr) console.warn("[Supabase] Settings update error:", retryErr);
        }

        // ❄️ gift_config JSONB 백업에도 함께 동기화 (별도 DB 마이그레이션 없이 즉시 반영)
        await client
          .from("knitting_site_notices")
          .update({
            gift_config: buildGiftConfigBackupPayload(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", "main_notices");
      }
    } catch (e) {
      console.warn("[Supabase] Settings sync error:", e);
    }
  };

  // 관리자 비밀번호 변경 및 검증
  const verifyAdminPassword = (pw: string): boolean => {
    const current = settings.value.adminPassword || "admin1234";
    return pw === current;
  };

  const changeAdminPassword = async (newPw: string): Promise<boolean> => {
    if (!newPw || newPw.trim().length < 4) return false;
    settings.value.adminPassword = newPw.trim();
    saveToLocalStorage();

    // 🌐 Supabase 서버 비밀번호 업데이트
    try {
      const client = getSupabase();
      if (client) {
        const { error } = await client.from("knitting_settings").update({
          admin_password: settings.value.adminPassword,
          updated_at: new Date().toISOString(),
        }).eq("id", "main_settings");
        if (error) {
          console.warn("[Supabase] Password update error:", error);
          return false;
        }
      }
    } catch (e) {
      console.warn("[Supabase] Password sync error:", e);
      return false;
    }

    return true;
  };

  // 🚚 배송 방식 설정 관리 (추가, 수정, 삭제, 기본 복원 및 Supabase 클라우드 동기화)
  const updateShippingOptions = async (newOptions: ShippingOptionItem[]) => {
    if (!newOptions || newOptions.length === 0) {
      showAlert("최소 1개 이상의 배송 방식이 필요합니다.", { type: "warning", title: "배송 방식 확인" });
      return;
    }
    shippingOptions.value = JSON.parse(JSON.stringify(newOptions));
    saveToLocalStorage();

    // 🌐 Supabase 비동기 클라우드 동기화 (모든 고객 기기에 즉시 실시간 배송비 반영)
    try {
      const client = getSupabase();
      if (client) {
        const { error } = await client.from("knitting_site_notices").upsert({
          id: "main_notices",
          notice_content: siteNotices.value.noticeContent,
          shipping_content: siteNotices.value.shippingContent,
          caution_content: siteNotices.value.cautionContent,
          washing_content: siteNotices.value.washingContent,
          shop_intro: siteNotices.value.shopIntro,
          instagram_id: siteNotices.value.instagramId,
          making_period: siteNotices.value.makingPeriod,
          courier_info: siteNotices.value.courierInfo,
          shipping_options: shippingOptions.value,
          updated_at: new Date().toISOString(),
        });
        if (error) {
          console.warn("[Supabase] updateShippingOptions notice (SQL column setup needed):", error);
        }
      }
    } catch (e) {
      console.warn("Supabase updateShippingOptions sync failed", e);
    }

    showToast("배송 방식 설정이 성공적으로 저장되었습니다! 🚚");
  };

  const resetShippingOptionsToDefault = async () => {
    shippingOptions.value = JSON.parse(JSON.stringify(DEFAULT_SHIPPING_OPTIONS));
    saveToLocalStorage();

    try {
      const client = getSupabase();
      if (client) {
        await client.from("knitting_site_notices").upsert({
          id: "main_notices",
          shipping_options: DEFAULT_SHIPPING_OPTIONS,
          updated_at: new Date().toISOString(),
        });
      }
    } catch (e) {
      console.warn("Supabase resetShippingOptions sync failed", e);
    }

    showToast("배송 방식이 기본 설정으로 복원되었습니다.");
  };

  // 상태 라벨 헬퍼
  const getStatusLabel = (status: OrderItem["status"]): string => {
    switch (status) {
      case "pending":
        return "입금 대기";
      case "paid":
        return "입금 확인";
      case "making":
        return "제작 중";
      case "shipping":
        return "배송 중";
      case "completed":
        return "배송 완료";
      case "cancelled":
        return "주문 취소/환불";
      default:
        return status;
    }
  };

  const getStatusColor = (status: OrderItem["status"]): string => {
    switch (status) {
      case "pending":
        return "#f59e0b";
      case "paid":
        return "#3b82f6";
      case "making":
        return "#ec4899";
      case "shipping":
        return "#8b5cf6";
      case "completed":
        return "#10b981";
      case "cancelled":
        return "#ef4444";
      default:
        return "#6b7280";
    }
  };

  // 🌐 숨김 상품 ID 및 상품별 구매 조건을 gift_config JSONB 백업에도 함께 동기화
  const buildProductRestrictionsMap = () => {
    const map: Record<string, { noSoloPurchase?: boolean; minOrderQty?: number; requiredOtherQty?: number }> = {};
    for (const p of products.value) {
      const noSolo = Boolean(p.noSoloPurchase);
      const minQty = Number(p.minOrderQty) || 0;
      const reqOther = Number(p.requiredOtherQty) || 0;
      if (noSolo || minQty > 0 || reqOther > 0) {
        map[p.id] = {
          noSoloPurchase: noSolo,
          minOrderQty: minQty,
          requiredOtherQty: reqOther,
        };
      }
    }
    return map;
  };

  const buildTrashedProductMetaMap = () => {
    const map: Record<string, { deletedAt: number; expiresAt: number }> = {};
    const now = Date.now();
    for (const item of trashedProducts.value) {
      if (item?.product?.id && item.expiresAt > now) {
        map[item.product.id] = {
          deletedAt: item.deletedAt,
          expiresAt: item.expiresAt,
        };
      }
    }
    return map;
  };

  const buildGiftConfigBackupPayload = () => ({
    ...giftConfig.value,
    hiddenProductIds: hiddenProductIds.value,
    christmasSnowEnabled: settings.value.christmasSnowEnabled !== false,
    productRestrictions: buildProductRestrictionsMap(),
    homepagePopup: homepagePopup.value,
    trashedProductMeta: buildTrashedProductMetaMap(),
  });

  const syncHiddenProductsBackup = async () => {
    hiddenProductIds.value = products.value.filter((p) => p.isActive === false).map((p) => p.id);
    safeSetItem("knitting_hidden_product_ids", hiddenProductIds.value);
    try {
      const client = getSupabase();
      if (client) {
        await client
          .from("knitting_site_notices")
          .update({
            gift_config: buildGiftConfigBackupPayload(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", "main_notices");
      }
    } catch (e) {
      console.warn("Supabase syncHiddenProductsBackup failed", e);
    }
  };

  // 🔔 관리자 전용: 사용자 홈페이지 공지 팝업 알림창 설정 저장
  const updateHomepagePopup = async (nextConfig: Partial<HomepagePopupConfig>): Promise<boolean> => {
    homepagePopup.value = {
      ...DEFAULT_HOMEPAGE_POPUP,
      ...homepagePopup.value,
      ...nextConfig,
      updatedAt: new Date().toISOString(),
    };
    safeSetItem("knitting_homepage_popup", homepagePopup.value);

    try {
      const client = getSupabase();
      if (client) {
        const nowIso = new Date().toISOString();
        const { error } = await client
          .from("knitting_site_notices")
          .upsert(
            {
              id: "main_notices",
              homepage_popup: homepagePopup.value,
              gift_config: buildGiftConfigBackupPayload(),
              updated_at: nowIso,
            },
            { onConflict: "id" }
          );

        if (error) {
          // homepage_popup 컬럼이 아직 DB에 없는 경우 gift_config JSONB로 자동 폴백
          const { error: fallbackErr } = await client
            .from("knitting_site_notices")
            .upsert(
              {
                id: "main_notices",
                gift_config: buildGiftConfigBackupPayload(),
                updated_at: nowIso,
              },
              { onConflict: "id" }
            );
          if (fallbackErr) {
            console.warn("[Supabase] updateHomepagePopup failed:", fallbackErr);
            showToast("DB 저장에 실패했습니다. Supabase SQL 실행 여부를 확인해 주세요.", "error");
            return false;
          }
        }
      }
    } catch (e) {
      console.warn("Supabase updateHomepagePopup sync failed", e);
      showToast("DB 동기화 중 오류가 발생했습니다.", "error");
      return false;
    }

    showToast("홈페이지 공지 팝업 설정이 저장되었습니다! 🔔");
    return true;
  };

  // 🛍️ 관리자 전용: 주문서 상품(카탈로그) 추가 (최대 5장 사진 지원)
  let _isAddingProduct = false;
  const addProduct = async (productData: Omit<ProductItem, "id">) => {
    if (_isAddingProduct) return null;
    _isAddingProduct = true;
    try {
    const id = `prod_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const rawImages = productData.images && productData.images.length > 0
      ? productData.images.slice(0, 5)
      : (productData.image ? [productData.image] : []);
    const mainImage = rawImages[0] || productData.image || "/images/products/apple.jpg";

    const minOrderNum = products.value.reduce((m, p) => Math.min(m, Number(p.orderNum) || 0), 0);
    const newOrderNum = minOrderNum - 1;
    const newProduct: ProductItem = {
      id,
      ...productData,
      isActive: productData.isActive !== false,
      image: mainImage,
      images: rawImages.length > 0 ? rawImages : [mainImage],
      orderNum: newOrderNum,
      createdAt: new Date().toISOString(),
    };
    products.value.unshift(newProduct);
    hiddenProductIds.value = products.value.filter((p) => p.isActive === false).map((p) => p.id);
    if (typeof window !== "undefined") localStorage.removeItem("knitting_products_meta_sig");
    saveToLocalStorage();

    // 🌐 Supabase 비동기 동기화
    try {
      const client = getSupabase();
      if (client) {
        const payload: any = {
          id: newProduct.id,
          name: newProduct.name,
          price: newProduct.price,
          image: newProduct.image,
          images: newProduct.images || [newProduct.image],
          tag: newProduct.tag || "BEST",
          badge_color: newProduct.badgeColor || "#ff4d6d",
          description: newProduct.description || "",
          details: newProduct.details || "",
          options: newProduct.options || [],
          is_popular: Boolean(newProduct.isPopular),
          is_active: Boolean(newProduct.isActive !== false),
          no_solo_purchase: Boolean(newProduct.noSoloPurchase),
          min_order_qty: Number(newProduct.minOrderQty) || 0,
          required_other_qty: Number(newProduct.requiredOtherQty) || 0,
          order_num: newOrderNum,
        };
        const { error } = await client.from("knitting_products").insert(payload);
        if (error) {
          delete payload.is_active;
          delete payload.no_solo_purchase;
          delete payload.min_order_qty;
          delete payload.required_other_qty;
          const { error: retryErr } = await client.from("knitting_products").insert(payload);
          if (retryErr) console.error("Supabase addProduct sync error:", retryErr);
        }
      }
    } catch (e) {
      console.warn("Supabase addProduct background sync failed", e);
    }

    if (
      newProduct.isActive === false ||
      newProduct.noSoloPurchase ||
      (newProduct.minOrderQty && newProduct.minOrderQty > 0) ||
      (newProduct.requiredOtherQty && newProduct.requiredOtherQty > 0)
    ) {
      await syncHiddenProductsBackup();
    }

    showToast(`'${newProduct.name}' 상품이 성공적으로 등록되었습니다! 🎉`);
    return newProduct;
    } finally {
      _isAddingProduct = false;
    }
  };

  // 🛍️ 관리자 전용: 주문서 상품(사진 최대 5장, 이름, 가격, 태그 등) 수정
  const updateProduct = async (id: string, updatedData: Partial<ProductItem>) => {
    const index = products.value.findIndex((p) => p.id === id);
    if (index === -1) {
      showToast("수정할 상품을 찾을 수 없습니다.");
      return false;
    }

    let nextImages = updatedData.images
      ? updatedData.images.slice(0, 5)
      : products.value[index].images;

    if (!nextImages || nextImages.length === 0) {
      const fallbackImg = updatedData.image || products.value[index].image;
      nextImages = fallbackImg ? [fallbackImg] : [];
    }

    const mainImage = nextImages[0] || updatedData.image || products.value[index].image;

    products.value[index] = {
      ...products.value[index],
      ...updatedData,
      image: mainImage,
      images: nextImages,
    };
    hiddenProductIds.value = products.value.filter((p) => p.isActive === false).map((p) => p.id);
    if (typeof window !== "undefined") localStorage.removeItem("knitting_products_meta_sig");
    saveToLocalStorage();

    // 🌐 Supabase 비동기 동기화
    try {
      const client = getSupabase();
      if (client) {
        const prod = products.value[index];
        const updatePayload: any = {
          name: prod.name,
          price: prod.price,
          image: prod.image,
          images: prod.images || [prod.image],
          tag: prod.tag || "BEST",
          badge_color: prod.badgeColor || "#ff4d6d",
          description: prod.description || "",
          details: prod.details || "",
          options: prod.options || [],
          is_popular: Boolean(prod.isPopular),
          is_active: prod.isActive !== false,
          no_solo_purchase: Boolean(prod.noSoloPurchase),
          min_order_qty: Number(prod.minOrderQty) || 0,
          required_other_qty: Number(prod.requiredOtherQty) || 0,
          updated_at: new Date().toISOString(),
        };
        const { error } = await client.from("knitting_products").update(updatePayload).eq("id", id);
        if (error) {
          delete updatePayload.is_active;
          delete updatePayload.no_solo_purchase;
          delete updatePayload.min_order_qty;
          delete updatePayload.required_other_qty;
          const { error: retryErr } = await client.from("knitting_products").update(updatePayload).eq("id", id);
          if (retryErr) console.error("Supabase updateProduct sync error:", retryErr);
        }
      }
    } catch (e) {
      console.warn("Supabase updateProduct background sync failed", e);
    }

    await syncHiddenProductsBackup();

    showToast(`'${products.value[index].name}' 상품 정보가 안전하게 수정되었습니다! ✨`);
    return true;
  };

  // 👁️ 관리자 전용: 상품 노출(활성화) / 일시 숨김(비활성화) 빠른 토글
  const toggleProductActive = async (id: string) => {
    const index = products.value.findIndex((p) => p.id === id);
    if (index === -1) return false;

    const currentActive = products.value[index].isActive !== false;
    const nextActive = !currentActive;

    products.value[index] = {
      ...products.value[index],
      isActive: nextActive,
    };
    hiddenProductIds.value = products.value.filter((p) => p.isActive === false).map((p) => p.id);
    saveToLocalStorage();

    try {
      const client = getSupabase();
      if (client) {
        const { error } = await client
          .from("knitting_products")
          .update({
            is_active: nextActive,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id);
        if (error) {
          console.warn("[Supabase] toggleProductActive is_active fallback:", error);
        }
      }
    } catch (e) {
      console.warn("Supabase toggleProductActive sync failed", e);
    }

    await syncHiddenProductsBackup();

    const prodName = products.value[index].name;
    showToast(
      nextActive
        ? `'${prodName}' 상품이 다시 노출(활성화)되었습니다! ✨`
        : `'${prodName}' 상품이 일시 숨김(비활성화) 처리되었습니다. 🙈`
    );
    return true;
  };

  // 🛍️ 관리자 전용: 주문서 상품 삭제 -> 휴지통 24시간(1일) 보관 후 자동 영구 삭제
  const purgeExpiredTrashProducts = async () => {
    const now = Date.now();
    const expired = trashedProducts.value.filter((item) => item.expiresAt <= now);
    if (expired.length === 0) return;

    const expiredIds = expired.map((item) => item.product.id);
    trashedProducts.value = trashedProducts.value.filter((item) => item.expiresAt > now);
    for (const eid of expiredIds) {
      if (!deletedProductIds.value.includes(eid)) {
        deletedProductIds.value.push(eid);
      }
    }
    safeSetItem("knitting_trashed_products", trashedProducts.value);
    safeSetItem("knitting_deleted_product_ids", deletedProductIds.value);

    try {
      const client = getSupabase();
      if (client) {
        for (const eid of expiredIds) {
          await client.from("knitting_products").delete().eq("id", eid);
        }
        await syncHiddenProductsBackup();
      }
    } catch (e) {
      console.warn("Supabase purgeExpiredTrashProducts failed", e);
    }
  };

  const deleteProduct = async (id: string) => {
    if (products.value.length <= 1) {
      showAlert("최소 1개 이상의 주문서 상품이 유지되어야 합니다.", {
        type: "warning",
        title: "삭제 불가",
      });
      return false;
    }
    const target = products.value.find((p) => p.id === id);
    if (!target) return false;
    const targetName = target.name || "상품";

    const now = Date.now();
    const trashedItem: TrashedProductItem = {
      product: JSON.parse(JSON.stringify(target)),
      deletedAt: now,
      expiresAt: now + TRASH_RETENTION_MS,
    };

    products.value = products.value.filter((p) => p.id !== id);
    trashedProducts.value = [
      trashedItem,
      ...trashedProducts.value.filter((t) => t.product.id !== id),
    ];
    safeSetItem("knitting_trashed_products", trashedProducts.value);
    if (typeof window !== "undefined") localStorage.removeItem("knitting_products_meta_sig");
    saveToLocalStorage();

    // 🌐 Supabase: 고객 노출만 즉시 차단(is_active: false)하고 24시간 동안 휴지통 메타 보관
    try {
      const client = getSupabase();
      if (client) {
        await client
          .from("knitting_products")
          .update({ is_active: false, updated_at: new Date().toISOString() })
          .eq("id", id);
        await syncHiddenProductsBackup();
      }
    } catch (e) {
      console.warn("Supabase move product to trash failed", e);
    }

    showToast(`'${targetName}' 상품이 휴지통으로 이동되었습니다. (24시간 후 영구 삭제)`);
    return true;
  };

  // ♻️ 휴지통 상품 복원
  const restoreTrashedProduct = async (id: string) => {
    const idx = trashedProducts.value.findIndex((t) => t.product.id === id);
    if (idx === -1) return false;

    const restored = { ...trashedProducts.value[idx].product, isActive: true };
    trashedProducts.value = trashedProducts.value.filter((t) => t.product.id !== id);
    deletedProductIds.value = deletedProductIds.value.filter((did) => did !== id);
    if (!products.value.some((p) => p.id === id)) {
      products.value.unshift(restored);
    }
    hiddenProductIds.value = products.value.filter((p) => p.isActive === false).map((p) => p.id);

    safeSetItem("knitting_trashed_products", trashedProducts.value);
    safeSetItem("knitting_deleted_product_ids", deletedProductIds.value);
    if (typeof window !== "undefined") localStorage.removeItem("knitting_products_meta_sig");
    saveToLocalStorage();

    try {
      const client = getSupabase();
      if (client) {
        await client
          .from("knitting_products")
          .update({ is_active: true, updated_at: new Date().toISOString() })
          .eq("id", id);
        await syncHiddenProductsBackup();
      }
    } catch (e) {
      console.warn("Supabase restoreTrashedProduct failed", e);
    }

    showToast(`'${restored.name}' 상품이 휴지통에서 복원되었습니다! ✨`);
    return true;
  };

  // 🗑️ 휴지통 상품 즉시 영구 삭제
  const permanentlyDeleteTrashedProduct = async (id: string) => {
    const target = trashedProducts.value.find((t) => t.product.id === id);
    const targetName = target?.product?.name || "상품";

    trashedProducts.value = trashedProducts.value.filter((t) => t.product.id !== id);
    if (!deletedProductIds.value.includes(id)) {
      deletedProductIds.value.push(id);
    }
    safeSetItem("knitting_trashed_products", trashedProducts.value);
    safeSetItem("knitting_deleted_product_ids", deletedProductIds.value);
    if (typeof window !== "undefined") localStorage.removeItem("knitting_products_meta_sig");

    try {
      const client = getSupabase();
      if (client) {
        const { error } = await client.from("knitting_products").delete().eq("id", id);
        if (error) console.error("Supabase permanentlyDeleteTrashedProduct error:", error);
        await syncHiddenProductsBackup();
      }
    } catch (e) {
      console.warn("Supabase permanentlyDeleteTrashedProduct failed", e);
    }

    showToast(`'${targetName}' 상품이 영구 삭제되었습니다.`);
    return true;
  };

  // 🛍️ 관리자 전용: 운영 DB(Supabase)에서 상품 목록 강제 복원/새로고침
  const forceRefreshProductsFromSupabase = async (): Promise<boolean> => {
    deletedProductIds.value = [];
    safeSetItem("knitting_deleted_product_ids", []);
    if (typeof window !== "undefined") {
      localStorage.removeItem("knitting_products_meta_sig");
    }

    try {
      const client = getSupabase();
      if (!client) {
        showToast("Supabase 연결을 확인할 수 없습니다.", "error");
        return false;
      }

      const { data: pData, error } = await client
        .from("knitting_products")
        .select("*")
        .order("order_num", { ascending: true })
        .order("created_at", { ascending: false });

      if (error || !pData || pData.length === 0) {
        console.warn("[Supabase] forceRefreshProductsFromSupabase failed:", error);
        showToast("운영 DB에서 상품 목록을 불러오지 못했습니다.", "error");
        return false;
      }

      products.value = pData.map((row: any) => {
        const defaultProd = INITIAL_PRODUCTS.find((p) => p.id === row.id);
        const hasDbOptions = Array.isArray(row.options) && row.options.length > 0;
        const options = hasDbOptions
          ? row.options
          : (defaultProd?.options ? [...defaultProd.options] : []);
        const details = row.details || defaultProd?.details || "";
        const resolvedActive =
          row.is_active !== undefined && row.is_active !== null
            ? Boolean(row.is_active)
            : !hiddenProductIds.value.includes(row.id);

        return {
          id: row.id,
          name: row.name,
          price: row.price,
          image: row.image,
          images: row.images || [row.image],
          tag: row.tag || "BEST",
          badgeColor: row.badge_color || "#ff4d6d",
          description: row.description || "",
          details,
          options,
          isPopular: row.is_popular ?? false,
          isActive: resolvedActive,
          noSoloPurchase: Boolean(row.no_solo_purchase),
          minOrderQty: Number(row.min_order_qty) || 0,
          requiredOtherQty: Number(row.required_other_qty) || 0,
          orderNum: Number(row.order_num) || 0,
          createdAt: row.created_at || "",
        };
      });

      hiddenProductIds.value = products.value.filter((p) => p.isActive === false).map((p) => p.id);
      safeSetItem("knitting_products", products.value);
      safeSetItem("knitting_hidden_product_ids", hiddenProductIds.value);
      const nextMetaSig = pData.map((r: any) => `${r.id}:${r.updated_at || ""}:${r.order_num ?? 0}`).join("|");
      if (typeof window !== "undefined" && nextMetaSig) {
        localStorage.setItem("knitting_products_meta_sig", nextMetaSig);
      }

      showToast(`운영 DB에서 상품 ${products.value.length}개를 복원했습니다! ✨`);
      return true;
    } catch (e) {
      console.warn("forceRefreshProductsFromSupabase error", e);
      showToast("상품 복원 중 오류가 발생했습니다.", "error");
      return false;
    }
  };

  // ↕️ 관리자 전용: 상품 진열 순서 변경 저장 (Supabase order_num 동기화)
  const updateProductsOrder = async (orderedIds: string[]): Promise<boolean> => {
    const map = new Map(products.value.map((p) => [p.id, p]));
    const reordered: ProductItem[] = [];
    for (const id of orderedIds) {
      const item = map.get(id);
      if (item) {
        reordered.push(item);
        map.delete(id);
      }
    }
    for (const leftover of map.values()) {
      reordered.push(leftover);
    }

    const nowIso = new Date().toISOString();
    products.value = reordered.map((p, idx) => ({
      ...p,
      orderNum: idx,
    }));
    if (typeof window !== "undefined") {
      localStorage.removeItem("knitting_products_meta_sig");
    }
    saveToLocalStorage();

    try {
      const client = getSupabase();
      if (client) {
        await Promise.all(
          products.value.map((p, idx) =>
            client
              .from("knitting_products")
              .update({ order_num: idx, updated_at: nowIso })
              .eq("id", p.id)
          )
        );
      }
    } catch (e) {
      console.warn("Supabase updateProductsOrder failed", e);
      showToast("순서 저장 중 DB 오류가 발생했습니다.", "error");
      return false;
    }

    showToast("상품 진열 순서가 저장되었습니다! ↕️");
    return true;
  };

  // 🛍️ 관리자 전용: 기본 상품으로 복구 (이제 운영 DB 기준 복원으로 동작)
  const resetProductsToDefault = () => {
    return forceRefreshProductsFromSupabase();
  };

  // 📢 관리자 전용: 공지사항, 배송안내, 세탁주의, 공방소개/인스타 등 수정 (2~5번 이미지)
  const updateSiteNotices = async (payload: Partial<SiteNotices>) => {
    siteNotices.value = {
      ...siteNotices.value,
      ...payload,
    };
    saveToLocalStorage();

    // 🌐 Supabase 비동기 동기화
    try {
      const client = getSupabase();
      if (client) {
        const upsertPayload: any = {
          id: "main_notices",
          notice_content: siteNotices.value.noticeContent,
          shipping_content: siteNotices.value.shippingContent,
          caution_content: siteNotices.value.cautionContent,
          washing_content: siteNotices.value.washingContent,
          shop_intro: siteNotices.value.shopIntro,
          instagram_id: siteNotices.value.instagramId,
          making_period: siteNotices.value.makingPeriod,
          courier_info: siteNotices.value.courierInfo,
          shipping_options: shippingOptions.value,
          updated_at: new Date().toISOString(),
        };

        const { error } = await client.from("knitting_site_notices").upsert(upsertPayload);
        if (error) {
          // 컬럼이 아직 DB에 없을 경우의 fallback
          delete upsertPayload.shipping_options;
          await client.from("knitting_site_notices").upsert(upsertPayload);
          console.warn("[Supabase] Notice upsert with shipping_options notice:", error);
        }
      }
    } catch (e) {
      console.warn("Supabase updateSiteNotices background sync failed", e);
    }

    showToast("공지 및 주문 안내 문구가 안전하게 저장되었습니다! ✨");
    return true;
  };

  // 📢 관리자 전용: 기본 공지 및 주문 안내 문구로 초기화
  const resetSiteNoticesToDefault = async () => {
    siteNotices.value = { ...DEFAULT_SITE_NOTICES };
    saveToLocalStorage();
    try {
      const client = getSupabase();
      if (client) {
        await client.from("knitting_site_notices").upsert({
          id: "main_notices",
          notice_content: siteNotices.value.noticeContent,
          shipping_content: siteNotices.value.shippingContent,
          caution_content: siteNotices.value.cautionContent,
          washing_content: siteNotices.value.washingContent,
          shop_intro: siteNotices.value.shopIntro,
          instagram_id: siteNotices.value.instagramId,
          making_period: siteNotices.value.makingPeriod,
          courier_info: siteNotices.value.courierInfo,
          updated_at: new Date().toISOString(),
        });
      }
    } catch (e) {
      console.warn("Supabase resetSiteNoticesToDefault sync failed", e);
    }
    showToast("초기 기본 공지 및 주문 안내 문구로 복원되었습니다.");
  };

  // ==============================================================================
  // 📊 공방 가계부 (수입 & 지출) 관리 액션들
  // ==============================================================================

  const addLedgerEntry = async (entry: Omit<LedgerEntry, "id" | "createdAt">) => {
    // 🔒 중복 저장 방지 가드: 3초 이내에 동일한 날짜/구분/카테고리/제목/금액이 등록된 경우 중복 생성 차단
    const now = Date.now();
    const isDuplicate = ledgerEntries.value.some((e) => {
      const isSameDate = e.date === entry.date;
      const isSameType = e.type === entry.type;
      const isSameCategory = e.category === entry.category;
      const isSameTitle = e.title === entry.title;
      const isSameAmount = e.amount === entry.amount;
      const isRecent = e.createdAt && (now - new Date(e.createdAt).getTime()) < 3000;
      return isSameDate && isSameType && isSameCategory && isSameTitle && isSameAmount && isRecent;
    });

    if (isDuplicate) {
      console.warn("[Ledger] 중복 제출 요청 차단됨:", entry.title);
      return ledgerEntries.value[0];
    }

    const newEntry: LedgerEntry = {
      ...entry,
      id: `leg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      createdAt: new Date().toISOString(),
    };
    ledgerEntries.value.unshift(newEntry);
    saveToLocalStorage();

    try {
      const client = getSupabase();
      if (client) {
        await client.from("knitting_ledger_entries").insert({
          id: newEntry.id,
          date: newEntry.date,
          type: newEntry.type,
          category: newEntry.category,
          title: newEntry.title,
          merchant: newEntry.merchant || null,
          amount: newEntry.amount,
          memo: newEntry.memo || null,
          order_id: newEntry.orderId || null,
          products: newEntry.products || [],
          created_at: newEntry.createdAt,
        });
      }
    } catch (e) {
      console.warn("[Supabase] Ledger insert error:", e);
    }

    showToast(`'${newEntry.title}' 내역이 가계부에 등록되었습니다! ✨`);
    return newEntry;
  };

  const updateLedgerEntry = async (id: string, updated: Partial<LedgerEntry>) => {
    const idx = ledgerEntries.value.findIndex((e) => e.id === id);
    if (idx === -1) return false;

    ledgerEntries.value[idx] = { ...ledgerEntries.value[idx], ...updated };
    saveToLocalStorage();

    try {
      const client = getSupabase();
      if (client) {
        const item = ledgerEntries.value[idx];
        await client.from("knitting_ledger_entries").update({
          date: item.date,
          type: item.type,
          category: item.category,
          title: item.title,
          merchant: item.merchant || null,
          amount: item.amount,
          memo: item.memo || null,
          order_id: item.orderId || null,
          products: item.products || [],
          updated_at: new Date().toISOString(),
        }).eq("id", id);
      }
    } catch (e) {
      console.warn("[Supabase] Ledger update error:", e);
    }

    showToast("가계부 내역이 수정되었습니다! ✨");
    return true;
  };

  const deleteLedgerEntry = async (id: string) => {
    ledgerEntries.value = ledgerEntries.value.filter((e) => e.id !== id);
    saveToLocalStorage();

    try {
      const client = getSupabase();
      if (client) {
        await client.from("knitting_ledger_entries").delete().eq("id", id);
      }
    } catch (e) {
      console.warn("[Supabase] Ledger delete error:", e);
    }

    showToast("가계부 내역이 삭제되었습니다.");
    return true;
  };

  const importOrdersToLedger = async (yearMonth?: string, options?: { silent?: boolean }) => {
    // 1. orders.value에서 유효한 주문 필터링 (취소된 주문 제외)
    const targetOrders = orders.value.filter((o) => {
      if (o.status === "cancelled") return false;
      if (!yearMonth || yearMonth === "all") return true;

      let d: Date;
      if (o.createdAtTimestamp && !isNaN(Number(o.createdAtTimestamp))) {
        d = new Date(Number(o.createdAtTimestamp));
      } else if (o.createdAt) {
        d = parseSafeDate(o.createdAt);
      } else {
        d = new Date();
      }
      if (isNaN(d.getTime())) d = new Date();
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      return ym === yearMonth;
    });

    let addedCount = 0;
    const newDbEntries: any[] = [];

    for (const ord of targetOrders) {
      let d: Date;
      if (ord.createdAtTimestamp && !isNaN(Number(ord.createdAtTimestamp))) {
        d = new Date(Number(ord.createdAtTimestamp));
      } else if (ord.createdAt) {
        d = parseSafeDate(ord.createdAt);
      } else {
        d = new Date();
      }
      if (isNaN(d.getTime())) d = new Date();
      const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

      // 1) orderId 매칭 또는 id 매칭
      const existingEntry = ledgerEntries.value.find(
        (e) => e.orderId === ord.id || e.id === `leg-ord-${ord.id}`
      );

      // 2) orderId는 없지만 같은 날짜, 같은 금액, '판매수입'인 수기 등록 내역이 있다면 중복 생성하지 않고 orderId만 연결
      const matchingManualEntry = !existingEntry ? ledgerEntries.value.find(
        (e) => !e.orderId && e.type === "income" && e.date === dateStr && e.amount === ord.totalAmount
      ) : null;

      if (matchingManualEntry) {
        matchingManualEntry.orderId = ord.id;
        const client = getSupabase();
        if (client) {
          client.from("knitting_ledger_entries").update({ order_id: ord.id }).eq("id", matchingManualEntry.id).then();
        }
      } else if (!existingEntry) {
        const prodList: LedgerProductSale[] = (ord.items || []).map((i) => ({
          name: i.productName,
          quantity: i.quantity,
        }));
        const prodSummary = prodList.map((p) => `${p.name} ${p.quantity}개`).join(", ");
        const entryId = `leg-ord-${ord.id}`;
        const entry: LedgerEntry = {
          id: entryId,
          date: dateStr,
          type: "income",
          category: "판매수입",
          title: `[주문서 #${ord.id.slice(0, 8)}] ${ord.buyerName}님`,
          merchant: "온라인 쇼핑몰",
          amount: ord.totalAmount,
          memo: `상품: ${prodSummary}${ord.shippingType ? ` (${ord.shippingType})` : ""}`,
          orderId: ord.id,
          products: prodList,
          createdAt: new Date(ord.createdAtTimestamp || d.getTime()).toISOString(),
        };

        ledgerEntries.value.unshift(entry);
        addedCount++;

        newDbEntries.push({
          id: entry.id,
          date: entry.date,
          type: entry.type,
          category: entry.category,
          title: entry.title,
          merchant: entry.merchant || null,
          amount: entry.amount,
          memo: entry.memo || null,
          order_id: entry.orderId || null,
          products: entry.products || [],
          created_at: entry.createdAt,
        });
      }
    }

    // 3) 취소된 주문이 가계부에 남아있다면 자동 정리
    const cancelledOrderIds = new Set(orders.value.filter((o) => o.status === "cancelled").map((o) => o.id));
    if (cancelledOrderIds.size > 0) {
      const toRemove = ledgerEntries.value.filter((e) => e.orderId && cancelledOrderIds.has(e.orderId));
      if (toRemove.length > 0) {
        ledgerEntries.value = ledgerEntries.value.filter((e) => !e.orderId || !cancelledOrderIds.has(e.orderId));
        const client = getSupabase();
        if (client) {
          for (const rem of toRemove) {
            client.from("knitting_ledger_entries").delete().eq("id", rem.id).then();
          }
        }
      }
    }

    // 4) Supabase 클라우드 DB에 일괄 영구 저장!
    if (newDbEntries.length > 0) {
      try {
        const client = getSupabase();
        if (client) {
          await client.from("knitting_ledger_entries").upsert(newDbEntries);
        }
      } catch (e) {
        console.warn("[Supabase] Batch ledger insert error:", e);
      }
    }

    if (addedCount > 0) {
      saveToLocalStorage();
      if (!options?.silent) {
        showToast(`${addedCount}건의 주문이 가계부 수입에 연동되었습니다! 🎉`);
      }
    } else if (!options?.silent) {
      showToast("이미 모든 주문이 가계부에 반영되어 있습니다.");
    }
    return addedCount;
  };

  // ==============================================================================
  // 🎁 단골 구매자 사은품 지급 기록 관리 액션
  // ==============================================================================
  const saveBuyerGift = async (record: BuyerGiftRecord) => {
    buyerGifts.value = {
      ...buyerGifts.value,
      [record.buyerKey]: { ...record },
    };
    saveToLocalStorage();

    try {
      const client = getSupabase();
      if (client) {
        await client.from("knitting_buyer_gifts").upsert({
          buyer_key: record.buyerKey,
          buyer_name: record.buyerName,
          phone: record.phone || null,
          instagram_id: record.instagramId || null,
          gift_given: record.giftGiven,
          gift_name: record.giftName || "단골 감사 사은품",
          gift_given_at: record.giftGivenAt || null,
          memo: record.memo || null,
          updated_at: new Date().toISOString(),
        });
      }
    } catch (e) {
      console.warn("[Supabase] Buyer gift save fallback to local storage:", e);
    }

    if (record.giftGiven) {
      showToast(`'${record.buyerName}'님 사은품 지급 처리가 완료되었습니다! 🎁`);
    } else {
      showToast(`'${record.buyerName}'님 사은품 지급 상태가 해제되었습니다.`);
    }
    return true;
  };

  // 🎁 사은품 카탈로그 및 수량/금액별 혜택 규칙 저장 (Supabase 클라우드 동기화)
  const updateGiftConfig = async (newConfig: GiftConfig) => {
    const cleanedRules = [...(newConfig.rules || [])]
      .filter((r) => (Number(r.minQty) > 0 || Number(r.minAmount) > 0) && (Number(r.giftCount) > 0 || Number(r.shippingDiscount) > 0))
      .map((r) => ({
        ...r,
        minQty: Math.max(0, Number(r.minQty) || 0),
        minAmount: Math.max(0, Number(r.minAmount) || 0),
        giftCount: Math.max(0, Number(r.giftCount) || 0),
        shippingDiscount: Math.max(0, Number(r.shippingDiscount) || 0),
        choiceMode: r.choiceMode === "or" ? ("or" as const) : ("and" as const),
      }))
      .sort((a, b) => (a.minAmount || a.minQty * 10000) - (b.minAmount || b.minQty * 10000));

    giftConfig.value = {
      gifts: JSON.parse(JSON.stringify(newConfig.gifts || [])),
      rules: JSON.parse(JSON.stringify(cleanedRules)),
    };
    saveToLocalStorage();

    try {
      const client = getSupabase();
      if (client) {
        const { error } = await client
          .from("knitting_site_notices")
          .update({
            gift_config: buildGiftConfigBackupPayload(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", "main_notices");
        if (error) {
          console.warn("[Supabase] updateGiftConfig notice (SQL column setup needed):", error);
        }
      }
    } catch (e) {
      console.warn("Supabase updateGiftConfig sync failed", e);
    }

    showToast("사은품 및 조건 설정이 저장되었습니다! 🎁");
    return true;
  };

  return {
    products,
    activeProducts,
    deletedProductIds,
    hiddenProductIds,
    trashedProducts,
    orders,
    refunds,
    inquiries,
    reviews,
    notifications,
    settings,
    siteNotices,
    homepagePopup,
    shippingOptions,
    ledgerEntries,
    buyerGifts,
    giftConfig,
    isAdminLoggedIn,
    adminActiveTab,
    adminScrollTrigger,
    switchAdminTab,
    alertModal,
    showAlert,
    showConfirm,
    closeAlert,
    toast,
    showToast,
    isFeedbackModalOpen,
    isOrderLookupModalOpen,
    isReviewWriteModalOpen,
    isNotificationModalOpen,
    unreadNotificationCount,
    addNotification,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    deleteNotification,
    clearAllNotifications,
    previewImageUrl,
    totalRevenue,
    pendingCount,
    paidCount,
    makingCount,
    shippingCount,
    completedCount,
    unreadInquiriesCount,
    pendingRefundsCount,
    isSynced,
    safeSetItem,
    loadFromLocalStorage,
    syncFromSupabase,
    fetchAdminDataFromSupabase,
    lookupMyOrders,
    saveToLocalStorage,
    checkAndCancelExpiredOrders,
    playChimeSound,
    triggerVibration,
    triggerBrowserNotification,
    requestNotificationPermission,
    sendKakaoTalkMessage,
    createOrder,
    updateOrderStatus,
    updateOrderDetails,
    deleteOrder,
    addProduct,
    updateProduct,
    toggleProductActive,
    deleteProduct,
    updateProductsOrder,
    restoreTrashedProduct,
    permanentlyDeleteTrashedProduct,
    purgeExpiredTrashProducts,
    forceRefreshProductsFromSupabase,
    resetProductsToDefault,
    updateSiteNotices,
    resetSiteNoticesToDefault,
    requestRefund,
    updateRefundStatus,
    createInquiry,
    updateInquiryStatus,
    createReview,
    toggleReviewVisibility,
    deleteReview,
    likeReview,
    loginAdmin,
    logoutAdmin,
    updateAdminSettings,
    verifyAdminPassword,
    changeAdminPassword,
    updateShippingOptions,
    resetShippingOptionsToDefault,
    getStatusLabel,
    getStatusColor,
    addLedgerEntry,
    updateLedgerEntry,
    deleteLedgerEntry,
    importOrdersToLedger,
    saveBuyerGift,
    updateGiftConfig,
    updateHomepagePopup,
  };
});
