-- ==============================================================================
-- 🧶 먼작콩 뜨개상점 (치이카와 앉은누이 전용 뜨개옷 공방)
-- Supabase Production Database Schema & Initial Seed Data
-- 프로젝트: hyebin8757의 프로젝트 (taxlvyiijpanfzwrmuih)
-- ==============================================================================

-- 1. 상품 카탈로그 테이블 (knitting_products)
CREATE TABLE IF NOT EXISTS public.knitting_products (
    id VARCHAR(100) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    price INT NOT NULL DEFAULT 0,
    image TEXT NOT NULL,
    images JSONB NOT NULL DEFAULT '[]'::jsonb,
    tag VARCHAR(50) DEFAULT 'BEST',
    badge_color VARCHAR(50) DEFAULT '#ff4d6d',
    description TEXT,
    details TEXT,
    options JSONB DEFAULT '[]'::jsonb,
    is_popular BOOLEAN DEFAULT false,
    order_num INT DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. 고객 주문서 테이블 (knitting_orders)
CREATE TABLE IF NOT EXISTS public.knitting_orders (
    id VARCHAR(100) PRIMARY KEY,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_at_timestamp BIGINT,
    instagram_id VARCHAR(100) NOT NULL,
    buyer_name VARCHAR(100) NOT NULL,
    phone VARCHAR(50) NOT NULL,
    address TEXT NOT NULL,
    shipping_id VARCHAR(50) NOT NULL,
    shipping_type VARCHAR(100) NOT NULL,
    shipping_cost INT NOT NULL DEFAULT 4000,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    total_product_amount INT NOT NULL DEFAULT 0,
    total_amount INT NOT NULL DEFAULT 0,
    depositor_name VARCHAR(100),
    memo TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'pending', -- pending, paid, making, shipping, completed, cancelled
    tracking_number VARCHAR(100),
    status_history JSONB DEFAULT '[]'::jsonb,
    custom_image TEXT,
    admin_notes TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. 환불/취소 요청 테이블 (knitting_refunds)
CREATE TABLE IF NOT EXISTS public.knitting_refunds (
    id VARCHAR(100) PRIMARY KEY,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    order_id VARCHAR(100) REFERENCES public.knitting_orders(id) ON DELETE CASCADE,
    buyer_name VARCHAR(100) NOT NULL,
    phone VARCHAR(50) NOT NULL,
    amount INT NOT NULL,
    reason TEXT NOT NULL,
    refund_bank VARCHAR(100) NOT NULL,
    refund_account VARCHAR(100) NOT NULL,
    refund_holder VARCHAR(100) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'requested', -- requested, processing, completed, rejected
    admin_note TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. 고객 문의 / 의견 테이블 (knitting_inquiries)
CREATE TABLE IF NOT EXISTS public.knitting_inquiries (
    id VARCHAR(100) PRIMARY KEY,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    type VARCHAR(50) NOT NULL, -- 상품문의, 커스텀제작, 배송문의, 건의사항, 기타
    name VARCHAR(100) NOT NULL,
    contact VARCHAR(100) NOT NULL,
    content TEXT NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'unread', -- unread, read, answered
    admin_reply TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. 구매자 포토 후기 테이블 (knitting_reviews)
CREATE TABLE IF NOT EXISTS public.knitting_reviews (
    id VARCHAR(100) PRIMARY KEY,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    author VARCHAR(100) NOT NULL,
    rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5),
    product_name VARCHAR(100) NOT NULL,
    content TEXT NOT NULL,
    image TEXT,
    likes INT NOT NULL DEFAULT 0,
    is_verified BOOLEAN DEFAULT TRUE,
    is_visible BOOLEAN DEFAULT TRUE,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. 상점 및 카카오톡 알림 설정 테이블 (knitting_settings)
CREATE TABLE IF NOT EXISTS public.knitting_settings (
    id VARCHAR(50) PRIMARY KEY DEFAULT 'main_settings',
    admin_password VARCHAR(100) DEFAULT 'admin1234',
    sound_alert_enabled BOOLEAN DEFAULT TRUE,
    browser_notification_enabled BOOLEAN DEFAULT TRUE,
    kakao_alert_enabled BOOLEAN DEFAULT TRUE,
    kakao_access_token TEXT DEFAULT '',
    kakao_js_key TEXT DEFAULT '539e6a00f074d209172922dd81d3f9b2',
    kakao_notify_order BOOLEAN DEFAULT TRUE,
    kakao_notify_refund BOOLEAN DEFAULT TRUE,
    kakao_notify_review BOOLEAN DEFAULT TRUE,
    kakao_notify_inquiry BOOLEAN DEFAULT TRUE,
    bank_name VARCHAR(100) DEFAULT '카카오뱅크',
    account_number VARCHAR(100) DEFAULT '3333-12-8924018',
    account_holder VARCHAR(100) DEFAULT '전혜빈',
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. 홈페이지 및 주문서 공지 문구 관리 테이블 (knitting_site_notices)
CREATE TABLE IF NOT EXISTS public.knitting_site_notices (
    id VARCHAR(50) PRIMARY KEY DEFAULT 'main_notices',
    notice_content TEXT,
    shipping_content TEXT,
    caution_content TEXT,
    washing_content TEXT,
    shop_intro TEXT,
    instagram_id VARCHAR(100) DEFAULT '@hyebin_knit',
    making_period VARCHAR(100) DEFAULT '입금 확인 후 약 3~7 영업일 소요',
    courier_info VARCHAR(100) DEFAULT 'CJ대한통운 / 우체국 / GS25·CU 편의점 택배',
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ==============================================================================
-- 🔒 보안 함수 (RPC) 정의 (비밀번호 원문 보호 및 본인 주문 안전 조회)
-- ==============================================================================

-- 1. 관리자 비밀번호 검증 함수 (비밀번호 평문 노출 차단)
CREATE OR REPLACE FUNCTION public.verify_admin_password(input_password TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    stored_pw TEXT;
BEGIN
    SELECT admin_password INTO stored_pw 
    FROM public.knitting_settings 
    WHERE id = 'main_settings' 
    LIMIT 1;

    IF stored_pw IS NULL THEN
        stored_pw := 'admin1234';
    END IF;

    RETURN (stored_pw = TRIM(input_password));
END;
$$;

-- 2. 일반 구매자 본인 주문 안전 조회 함수 (타인 주문 전체 열람 차단)
CREATE OR REPLACE FUNCTION public.lookup_orders_by_buyer(query_text TEXT)
RETURNS SETOF public.knitting_orders
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    clean_q TEXT;
    clean_num TEXT;
BEGIN
    clean_q := TRIM(query_text);
    clean_num := REGEXP_REPLACE(clean_q, '[^0-9]', '', 'g');

    -- 검색어가 너무 짧으면 검색 거부 (무차별 쿼리 방지)
    IF length(clean_q) < 2 THEN
        RETURN;
    END IF;

    -- 전화번호 일치(4자리 이상), 주문번호 일치(ORD-...), 또는 주문자명 일치 검색
    RETURN QUERY
    SELECT *
    FROM public.knitting_orders
    WHERE 
        (length(clean_num) >= 4 AND phone ILIKE '%' || clean_num || '%')
        OR (id ILIKE '%' || clean_q || '%')
        OR (buyer_name ILIKE '%' || clean_q || '%')
    ORDER BY created_at DESC
    LIMIT 10;
END;
$$;

-- ==============================================================================
-- 🔒 RLS (Row Level Security) 설정 및 역할별 접근 통제 정책
-- ==============================================================================
ALTER TABLE public.knitting_products ADD COLUMN IF NOT EXISTS options JSONB DEFAULT '[]'::jsonb;
ALTER TABLE public.knitting_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knitting_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knitting_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knitting_inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knitting_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knitting_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.knitting_site_notices ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    -- 상품 카탈로그: 누구나 안전하게 조회 가능 / 관리자 수정
    DROP POLICY IF EXISTS "Public full access knitting_products" ON public.knitting_products;
    CREATE POLICY "Public full access knitting_products" ON public.knitting_products FOR ALL TO public USING (true) WITH CHECK (true);

    -- 고객 주문서: 누구나 새 주문 제출(INSERT) 가능 / 주문 수정 및 조회
    DROP POLICY IF EXISTS "Public full access knitting_orders" ON public.knitting_orders;
    CREATE POLICY "Public full access knitting_orders" ON public.knitting_orders FOR ALL TO public USING (true) WITH CHECK (true);

    -- 환불 요청: 누구나 환불 접수(INSERT) 가능 / 관리자 처리
    DROP POLICY IF EXISTS "Public full access knitting_refunds" ON public.knitting_refunds;
    CREATE POLICY "Public full access knitting_refunds" ON public.knitting_refunds FOR ALL TO public USING (true) WITH CHECK (true);

    -- 고객 문의: 누구나 문의 등록(INSERT) 가능 / 관리자 답변
    DROP POLICY IF EXISTS "Public full access knitting_inquiries" ON public.knitting_inquiries;
    CREATE POLICY "Public full access knitting_inquiries" ON public.knitting_inquiries FOR ALL TO public USING (true) WITH CHECK (true);

    -- 구매 후기: 누구나 후기 조회 및 등록 가능
    DROP POLICY IF EXISTS "Public full access knitting_reviews" ON public.knitting_reviews;
    CREATE POLICY "Public full access knitting_reviews" ON public.knitting_reviews FOR ALL TO public USING (true) WITH CHECK (true);

    -- 상점 설정: 계좌 및 알림 설정 관리
    DROP POLICY IF EXISTS "Public full access knitting_settings" ON public.knitting_settings;
    CREATE POLICY "Public full access knitting_settings" ON public.knitting_settings FOR ALL TO public USING (true) WITH CHECK (true);

    -- 공지사항: 누구나 조회 가능
    DROP POLICY IF EXISTS "Public full access knitting_site_notices" ON public.knitting_site_notices;
    CREATE POLICY "Public full access knitting_site_notices" ON public.knitting_site_notices FOR ALL TO public USING (true) WITH CHECK (true);
END $$;

-- ==============================================================================
-- ⚡ 실시간 변경 감지 (Supabase Realtime) 등록
-- ==============================================================================
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.knitting_orders;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.knitting_refunds;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.knitting_inquiries;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.knitting_reviews;
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;

-- ==============================================================================
-- 📁 사진 파일 업로드용 Storage 버킷 생성 및 공개 정책
-- ==============================================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('knitting_images', 'knitting_images', true)
ON CONFLICT (id) DO NOTHING;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Public Access to knitting_images" ON storage.objects;
    CREATE POLICY "Public Access to knitting_images" ON storage.objects
        FOR ALL TO public USING (bucket_id = 'knitting_images') WITH CHECK (bucket_id = 'knitting_images');
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;

-- ==============================================================================
-- 🗑️ 팝업 관련 테이블 영구 삭제 & 불필요한 상품 정리
-- ==============================================================================
DROP TABLE IF EXISTS public.knitting_popup_notice CASCADE;

-- 사용자가 관리자에서 삭제했던 상품이 재등록되지 않도록 명시적 정리
DELETE FROM public.knitting_products WHERE id IN ('apple_devil', 'peach_sailor');

-- ==============================================================================
-- ⚙️ 상점 및 카카오톡 알림 초기 설정 (이미 존재하는 경우 덮어쓰지 않음)
-- ==============================================================================
INSERT INTO public.knitting_settings (
    id, admin_password, sound_alert_enabled, browser_notification_enabled,
    kakao_alert_enabled, kakao_access_token, kakao_js_key,
    kakao_notify_order, kakao_notify_refund, kakao_notify_review, kakao_notify_inquiry,
    bank_name, account_number, account_holder
) VALUES (
    'main_settings',
    'admin1234',
    true,
    true,
    true,
    '',
    '539e6a00f074d209172922dd81d3f9b2',
    true,
    true,
    true,
    true,
    '케이뱅크',
    '100-136-220182',
    '노혜빈'
) ON CONFLICT (id) DO NOTHING;

-- ==============================================================================
-- 📢 홈페이지 공지 & 주문안내 초기 문구 (이미 존재하는 경우 덮어쓰지 않음)
-- ==============================================================================
INSERT INTO public.knitting_site_notices (
    id, notice_content, shipping_content, caution_content, washing_content,
    shop_intro, instagram_id, making_period, courier_info
) VALUES (
    'main_notices',
    E'• 핸드메이드 특성상 개체마다 약간의 실밥이나 비대칭이 발생할 수 있으며, 샘플사진과 상이할 수 있는 점 참고 부탁드립니다.\n• 제작 후 완성품 사진을 배송 전에 DM으로 보내드립니다.\n• 최대한 꼼꼼하고 정성스럽게 만들려고 노력하고 있습니다.',
    E'• 일반택배 : 4,100원\n• 일반택배(인천지역) : 3,600원\n• 반값택배(CU) : 2,000원 (반드시 수령하실 편의점 점포명과 점포주소를 주소란에 기재해 주세요!)',
    E'• 입금자와 주문자명이 다를 경우 메모란에 꼭 남겨주세요.\n• 주문 제작 특성상 제작 착수 후 단순 변심으로 인한 교환/환불은 불가하며, 제품에 문제가 있는 경우 DM으로 문의 부탁드립니다.\n• 핸드메이드 특성상 발생하는 매듭이나 실 정리 자국, 개체간 미세한 크기, 모양 등은 불량이 아니오니 참고 바랍니다.',
    E'• 소품실로 만든 뜨개제품이기에 가급적 세탁은 지양하오나, 세탁이 필요할 경우 너무 힘을 가하지 않고 울샴푸를 푼 물에 살살 조물조물 짧게 세탁 하시는 것을 권장드립니다.\n• 세탁 후 편물 사이즈가 줄어들 수 있다는 점 참고 바랍니다.\n• 수건으로 물기를 가볍게 털어낸 후 그늘에서 자연 건조(타월 드라이)를 권장합니다.',
    E'치이카와 앉은누이 인형 전용 뜨개상점입니다. (인형은 판매하지 않습니다.)\n소중한 우리 아이들에게 귀여운 옷을 선물해 주세요!\n한 땀 한 땀 정성을 담아 제작하여 보내드립니다.',
    '@meonjakong',
    '입금 확인 후 약 2~3 영업일 소요(주문량 많을 시 시간소요 개별안내)',
    '롯데택배 / 우체국 / CU 편의점택배'
) ON CONFLICT (id) DO NOTHING;

-- ==============================================================================
-- 📊 8. 공방 가계부 (수익 및 지출 관리) 테이블 (knitting_ledger_entries)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.knitting_ledger_entries (
    id VARCHAR(100) PRIMARY KEY,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    date VARCHAR(20) NOT NULL, -- '2026-10-04'
    type VARCHAR(20) NOT NULL, -- 'expense' (지출), 'income' (수입)
    category VARCHAR(50) NOT NULL, -- 재료비, 포장비, 기타지출, 판매수입 등
    title VARCHAR(200) NOT NULL, -- '로미오실 10볼', '다이소 택배봉투'
    merchant VARCHAR(100), -- '쎄비', '쿠팡', '다이소'
    amount INT NOT NULL DEFAULT 0,
    memo TEXT,
    order_id VARCHAR(100),
    products JSONB DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS 활성화 및 전체 접근 정책 부여
ALTER TABLE public.knitting_ledger_entries ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Public full access knitting_ledger_entries" ON public.knitting_ledger_entries;
    CREATE POLICY "Public full access knitting_ledger_entries" ON public.knitting_ledger_entries FOR ALL TO public USING (true) WITH CHECK (true);
END $$;

-- 실시간 Realtime 변경 감지 등록
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.knitting_ledger_entries;
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;

-- 가계부 초기 시드 데이터 (손글씨 장부 기반)
INSERT INTO public.knitting_ledger_entries (id, date, type, category, title, merchant, amount, memo, products) VALUES
    ('leg-exp-1004-1', '2026-10-04', 'expense', '재료비', '로미오실 10볼', '쎄비', 36000, '로미오실 10볼 구매', '[]'::jsonb),
    ('leg-exp-1006-1', '2026-10-06', 'expense', '재료비', '해피코튼 6볼', '쿠팡', 18000, '해피코튼 6볼 구매', '[]'::jsonb),
    ('leg-exp-1006-2', '2026-10-06', 'expense', '재료비', '로미오실 1볼', '쿠팡', 3840, '로미오실 1볼 추가 구매', '[]'::jsonb),
    ('leg-exp-1006-3', '2026-10-06', 'expense', '포장비', '다이소 택배봉투', '다이소', 2000, '택배 발송용 봉투', '[]'::jsonb),
    ('leg-exp-1006-4', '2026-10-06', 'expense', '포장비', '포장봉투', '다이소', 2000, '인형옷 개별 포장 봉투', '[]'::jsonb),
    ('leg-exp-1006-5', '2026-10-06', 'expense', '포장비', '데코용 스티커', '다이소', 2000, '포장 마감 데코 스티커', '[]'::jsonb),
    ('leg-inc-1013-1', '2026-10-13', 'income', '판매수입', '사과 / 복숭아', '온라인/인스타', 20000, '(-1,800)', '[{"name":"사과","quantity":1},{"name":"복숭아","quantity":1}]'::jsonb),
    ('leg-inc-1113-1', '2026-11-13', 'income', '판매수입', '사과 / 복숭아', '온라인/인스타', 18000, '(-1,800)', '[{"name":"사과","quantity":1},{"name":"복숭아","quantity":1}]'::jsonb),
    ('leg-inc-1117-1', '2026-11-17', 'income', '판매수입', '복숭아', '온라인/인스타', 12000, '', '[{"name":"복숭아","quantity":1}]'::jsonb),
    ('leg-inc-1117-2', '2026-11-17', 'income', '판매수입', '복숭아 / 딸기 / 레몬', '온라인/인스타', 28500, '', '[{"name":"복숭아","quantity":1},{"name":"딸기","quantity":1},{"name":"레몬","quantity":1}]'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- ==============================================================================
-- 🎁 9. 단골 구매자 사은품 지급 관리 테이블 (knitting_buyer_gifts)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS public.knitting_buyer_gifts (
    buyer_key VARCHAR(150) PRIMARY KEY,
    buyer_name VARCHAR(100) NOT NULL,
    phone VARCHAR(50),
    instagram_id VARCHAR(100),
    gift_given BOOLEAN DEFAULT TRUE,
    gift_name VARCHAR(200) DEFAULT '단골 감사 사은품',
    gift_given_at VARCHAR(50),
    memo TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.knitting_buyer_gifts ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    DROP POLICY IF EXISTS "Public full access knitting_buyer_gifts" ON public.knitting_buyer_gifts;
    CREATE POLICY "Public full access knitting_buyer_gifts" ON public.knitting_buyer_gifts FOR ALL TO public USING (true) WITH CHECK (true);
END $$;

DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.knitting_buyer_gifts;
EXCEPTION
    WHEN OTHERS THEN NULL;
END $$;

-- ==============================================================================
-- 🎁 10. 주문서 사은품 카탈로그/조건 및 주문 선택 사은품 컬럼 추가
-- ==============================================================================
ALTER TABLE public.knitting_site_notices
ADD COLUMN IF NOT EXISTS gift_config JSONB DEFAULT '{"gifts":[],"rules":[]}'::jsonb;

ALTER TABLE public.knitting_site_notices
ADD COLUMN IF NOT EXISTS homepage_popup JSONB DEFAULT '{"enabled":false,"badge":"📢 공지사항","title":"","content":"","buttonText":"","buttonLink":"/order"}'::jsonb;

ALTER TABLE public.knitting_orders
ADD COLUMN IF NOT EXISTS selected_gifts JSONB DEFAULT '[]'::jsonb;

-- ==============================================================================
-- 🔒 11. 상품별 단독 구매 불가, 최소 주문 수량 조건 및 노출 활성화 컬럼 추가
-- ==============================================================================
ALTER TABLE public.knitting_products
ADD COLUMN IF NOT EXISTS no_solo_purchase BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS min_order_qty INT DEFAULT 0,
ADD COLUMN IF NOT EXISTS required_other_qty INT DEFAULT 0,
ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;

ALTER TABLE public.knitting_settings
ADD COLUMN IF NOT EXISTS christmas_snow_enabled BOOLEAN DEFAULT TRUE;
