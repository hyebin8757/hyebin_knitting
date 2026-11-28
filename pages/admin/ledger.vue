<script setup lang="ts">
import { ref, computed, onMounted, watch } from "vue";
import { useRouter } from "vue-router";
import { useKnittingStore, type LedgerEntry, type LedgerProductSale } from "~/stores/useKnittingStore";

const router = useRouter();
const store = useKnittingStore();

// 🔒 관리자 인증 체크 & 페이지 입장 시 자동 업데이트
onMounted(async () => {
  store.loadFromLocalStorage();
  if (!store.isAdminLoggedIn) {
    router.push("/admin/login");
    return;
  }
  // 1. Supabase에서 주문 및 가계부 최신 데이터 동기화
  await store.fetchAdminDataFromSupabase();

  // 2. 페이지 입장 시 전체 주문서를 가계부에 자동 반영 (해당 달 및 전체 달 자동 동기화)
  await store.importOrdersToLedger("all", { silent: true });
});

// ==============================================================================
// 📅 날짜 & 월별 필터 상태
// ==============================================================================
const now = new Date();
const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
const selectedYearMonth = ref<string>(currentYM); // 'YYYY-MM' 또는 'all'
const specificDateFilter = ref<string>(""); // 'YYYY-MM-DD' 특정 일자 검색
const activeCategoryFilter = ref<string>("all"); // 'all' | 'income' | '재료비' | '포장비' | '기타지출'
const searchQuery = ref<string>("");

// 등록된 데이터(가계부 + 주문서) 기반 유효한 월 목록 동적 산출
const availableMonths = computed(() => {
  const months = new Set<string>();
  for (const e of store.ledgerEntries) {
    if (e.date) {
      const ym = e.date.trim().replace(/\./g, "-").slice(0, 7);
      if (ym.match(/^\d{4}-\d{2}$/)) months.add(ym);
    }
  }
  for (const o of store.orders) {
    const d = o.createdAtTimestamp ? new Date(o.createdAtTimestamp) : parseSafeDate(o.createdAt);
    if (!isNaN(d.getTime())) {
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      months.add(ym);
    }
  }
  const n = new Date();
  months.add(`${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}`);
  return Array.from(months).sort();
});

// 일자 검색 초기화
const clearDateFilter = () => {
  specificDateFilter.value = "";
};

// 특정 일자 선택 시 해당 연월로 월 필터 자동 동기화
watch(specificDateFilter, (newDate) => {
  if (newDate) {
    const normalized = newDate.trim().replace(/\./g, "-");
    if (normalized.length >= 7) {
      const ym = normalized.slice(0, 7);
      if (selectedYearMonth.value !== ym && ym.match(/^\d{4}-\d{2}$/)) {
        selectedYearMonth.value = ym;
      }
    }
  }
});

// 월 이동 함수들 (월 이동 시 일자 필터 자동 초기화)
const prevMonth = () => {
  clearDateFilter();
  if (selectedYearMonth.value === "all") {
    selectedYearMonth.value = currentYM;
    return;
  }
  const [year, month] = selectedYearMonth.value.split("-").map(Number);
  let newYear = year;
  let newMonth = month - 1;
  if (newMonth < 1) {
    newMonth = 12;
    newYear -= 1;
  }
  selectedYearMonth.value = `${newYear}-${newMonth.toString().padStart(2, "0")}`;
};

const nextMonth = () => {
  clearDateFilter();
  if (selectedYearMonth.value === "all") {
    selectedYearMonth.value = currentYM;
    return;
  }
  const [year, month] = selectedYearMonth.value.split("-").map(Number);
  let newYear = year;
  let newMonth = month + 1;
  if (newMonth > 12) {
    newMonth = 1;
    newYear += 1;
  }
  selectedYearMonth.value = `${newYear}-${newMonth.toString().padStart(2, "0")}`;
};

const setMonth = async (ym: string) => {
  clearDateFilter();
  selectedYearMonth.value = ym;
  await store.importOrdersToLedger(ym, { silent: true });
};

// ==============================================================================
// 📊 데이터 필터링 및 집계 계산
// ==============================================================================

// 1. 선택된 월의 전체 데이터 (월 기준 집계용)
const monthlyEntries = computed(() => {
  if (selectedYearMonth.value === "all") {
    return store.ledgerEntries;
  }
  return store.ledgerEntries.filter((e) => {
    const d = e.date ? e.date.trim().replace(/\./g, "-") : "";
    return d.startsWith(selectedYearMonth.value);
  });
});

// 2. 현재 선택된 월에서 실제 기록이 존재하는 날짜 목록 (빠른 날짜 선택 칩용)
const recordedDatesInMonth = computed(() => {
  const dates = new Set<string>();
  for (const e of monthlyEntries.value) {
    if (e.date) {
      const d = e.date.trim().replace(/\./g, "-").slice(0, 10);
      if (d) dates.add(d);
    }
  }
  return Array.from(dates).sort();
});

const selectQuickDate = (d: string) => {
  if (specificDateFilter.value === d) {
    specificDateFilter.value = "";
  } else {
    specificDateFilter.value = d;
  }
};

// 3. 현재 요약 통계(KPI 카드, 랭킹, 비용비중)의 기준이 되는 활성 데이터
// - 특정 일자(specificDateFilter)가 선택된 경우: 해당 일자의 데이터만 집계
// - 일자 필터가 없는 경우: 선택된 월(또는 전체) 데이터 집계
const activeSummaryEntries = computed(() => {
  if (specificDateFilter.value) {
    const target = specificDateFilter.value.trim().replace(/\./g, "-").slice(0, 10);
    return store.ledgerEntries.filter((e) => {
      const d = e.date ? e.date.trim().replace(/\./g, "-").slice(0, 10) : "";
      return d === target;
    });
  }
  return monthlyEntries.value;
});

// 4. 하단 테이블에 실제로 표시될 최종 필터링된 데이터
const displayedEntries = computed(() => {
  let list = activeSummaryEntries.value;

  // 카테고리 필터
  if (activeCategoryFilter.value !== "all") {
    if (activeCategoryFilter.value === "income") {
      list = list.filter((e) => e.type === "income");
    } else {
      list = list.filter((e) => e.category === activeCategoryFilter.value);
    }
  }

  // 텍스트 검색
  if (searchQuery.value.trim()) {
    const q = searchQuery.value.trim().toLowerCase();
    list = list.filter((entry) => {
      const matchTitle = entry.title.toLowerCase().includes(q);
      const matchMerchant = (entry.merchant || "").toLowerCase().includes(q);
      const matchMemo = (entry.memo || "").toLowerCase().includes(q);
      return matchTitle || matchMerchant || matchMemo;
    });
  }

  return list;
});

// 💰 1. 총 판매 수입 (매출)
const totalIncome = computed(() => {
  return activeSummaryEntries.value
    .filter((e) => e.type === "income")
    .reduce((sum, e) => sum + e.amount, 0);
});

// 💸 2. 총 지출 비용
const totalExpense = computed(() => {
  return activeSummaryEntries.value
    .filter((e) => e.type === "expense")
    .reduce((sum, e) => sum + e.amount, 0);
});

// 📈 3. 최종 순수익 (수입 - 지출)
const netProfit = computed(() => {
  return totalIncome.value - totalExpense.value;
});

// 순수익률 (%)
const profitMargin = computed(() => {
  if (totalIncome.value <= 0) return 0;
  return Number(((netProfit.value / totalIncome.value) * 100).toFixed(1));
});

// 📦 4. 판매 건수
const salesCount = computed(() => {
  return activeSummaryEntries.value.filter((e) => e.type === "income").length;
});

// 📅 월 누적 통계 (일자별 검색 시 비교 정보로 제공)
const monthTotalIncome = computed(() => {
  return monthlyEntries.value
    .filter((e) => e.type === "income")
    .reduce((sum, e) => sum + e.amount, 0);
});
const monthTotalExpense = computed(() => {
  return monthlyEntries.value
    .filter((e) => e.type === "expense")
    .reduce((sum, e) => sum + e.amount, 0);
});
const monthNetProfit = computed(() => {
  return monthTotalIncome.value - monthTotalExpense.value;
});

// 🧵 지출 카테고리별 세부 집계 (재료비 / 포장비 / 기타)
const expenseBreakdown = computed(() => {
  const expenses = activeSummaryEntries.value.filter((e) => e.type === "expense");
  const material = expenses.filter((e) => e.category === "재료비").reduce((s, e) => s + e.amount, 0);
  const packaging = expenses.filter((e) => e.category === "포장비").reduce((s, e) => s + e.amount, 0);
  const other = expenses.filter((e) => e.category !== "재료비" && e.category !== "포장비").reduce((s, e) => s + e.amount, 0);
  const total = material + packaging + other;

  return {
    material,
    materialPercent: total > 0 ? Math.round((material / total) * 100) : 0,
    packaging,
    packagingPercent: total > 0 ? Math.round((packaging / total) * 100) : 0,
    other,
    otherPercent: total > 0 ? Math.round((other / total) * 100) : 0,
    total,
  };
});

// 🏆 어떤 제품이 많이 팔렸는지 분석 (베스트셀러 랭킹)
const productRanking = computed(() => {
  const map: Record<string, { name: string; quantity: number; revenue: number }> = {};
  const incomeItems = activeSummaryEntries.value.filter((e) => e.type === "income");

  for (const item of incomeItems) {
    if (item.products && item.products.length > 0) {
      for (const p of item.products) {
        if (!map[p.name]) {
          map[p.name] = { name: p.name, quantity: 0, revenue: 0 };
        }
        map[p.name].quantity += p.quantity;
      }
    } else {
      // products 필드가 없는 경우 title 문자열 파싱 (예: "사과 / 복숭아")
      const parts = item.title.replace(/\[.*?\]/g, "").split(/[\/,+]/).map((s) => s.trim()).filter(Boolean);
      for (const part of parts) {
        const cleaned = part.replace(/\d+개/g, "").trim();
        if (cleaned) {
          if (!map[cleaned]) {
            map[cleaned] = { name: cleaned, quantity: 0, revenue: 0 };
          }
          map[cleaned].quantity += 1;
        }
      }
    }
  }

  const list = Object.values(map);
  list.sort((a, b) => b.quantity - a.quantity);

  const totalQuantity = list.reduce((sum, item) => sum + item.quantity, 0);

  return list.map((item, idx) => ({
    rank: idx + 1,
    name: item.name,
    quantity: item.quantity,
    percent: totalQuantity > 0 ? Math.round((item.quantity / totalQuantity) * 100) : 0,
  }));
});

// ==============================================================================
// ✏️ 가계부 내역 추가 / 수정 모달
// ==============================================================================
const isModalOpen = ref(false);
const isEditing = ref(false);
const editingId = ref<string>("");
const isSubmitting = ref(false); // 🔒 중복 제출 방지 플래그

const form = ref({
  date: "",
  type: "expense" as "income" | "expense",
  category: "재료비",
  title: "",
  merchant: "",
  amount: 0,
  memo: "",
  productsInput: "", // "사과 1, 복숭아 1" 형태 입력
});

const openAddModal = () => {
  isEditing.value = false;
  editingId.value = "";
  let defaultDate = new Date().toISOString().slice(0, 10);
  if (specificDateFilter.value) {
    defaultDate = specificDateFilter.value;
  } else if (selectedYearMonth.value !== "all") {
    defaultDate = `${selectedYearMonth.value}-01`;
  }

  form.value = {
    date: defaultDate,
    type: "expense",
    category: "재료비",
    title: "",
    merchant: "",
    amount: 0,
    memo: "",
    productsInput: "",
  };
  isModalOpen.value = true;
};

const openEditModal = (entry: LedgerEntry) => {
  isEditing.value = true;
  editingId.value = entry.id;

  const prodStr = entry.products
    ? entry.products.map((p) => `${p.name} ${p.quantity}개`).join(", ")
    : "";

  form.value = {
    date: entry.date,
    type: entry.type,
    category: entry.category,
    title: entry.title,
    merchant: entry.merchant || "",
    amount: entry.amount,
    memo: entry.memo || "",
    productsInput: prodStr,
  };
  isModalOpen.value = true;
};

const handleSave = async () => {
  if (isSubmitting.value) return;

  if (!form.value.title.trim()) {
    store.showAlert("품목명 또는 항목명을 입력해주세요.", { type: "warning" });
    return;
  }
  if (!form.value.date) {
    store.showAlert("날짜를 선택해주세요.", { type: "warning" });
    return;
  }
  if (form.value.amount <= 0) {
    store.showAlert("0원보다 큰 올바른 금액을 입력해주세요.", { type: "warning" });
    return;
  }

  isSubmitting.value = true;
  try {
    // 제품 파싱
    const parsedProducts: LedgerProductSale[] = [];
    if (form.value.productsInput.trim()) {
      const segments = form.value.productsInput.split(/[,/]/).map((s) => s.trim()).filter(Boolean);
      for (const seg of segments) {
        const match = seg.match(/^(.+?)\s*(\d+)개?$/);
        if (match) {
          parsedProducts.push({ name: match[1].trim(), quantity: Number(match[2]) });
        } else {
          parsedProducts.push({ name: seg, quantity: 1 });
        }
      }
    }

    if (isEditing.value && editingId.value) {
      await store.updateLedgerEntry(editingId.value, {
        date: form.value.date,
        type: form.value.type,
        category: form.value.category,
        title: form.value.title.trim(),
        merchant: form.value.merchant.trim(),
        amount: Number(form.value.amount),
        memo: form.value.memo.trim(),
        products: parsedProducts.length > 0 ? parsedProducts : undefined,
      });
    } else {
      await store.addLedgerEntry({
        date: form.value.date,
        type: form.value.type,
        category: form.value.category,
        title: form.value.title.trim(),
        merchant: form.value.merchant.trim(),
        amount: Number(form.value.amount),
        memo: form.value.memo.trim(),
        products: parsedProducts.length > 0 ? parsedProducts : undefined,
      });
    }

    isModalOpen.value = false;
  } finally {
    isSubmitting.value = false;
  }
};

const handleDelete = (entry: LedgerEntry) => {
  store.showConfirm(
    `'${entry.title}' (${entry.amount.toLocaleString()}원) 내역을 가계부에서 삭제하시겠습니까?`,
    {
      title: "내역 삭제",
      type: "error",
      confirmText: "삭제",
      onConfirm: async () => {
        await store.deleteLedgerEntry(entry.id);
      },
    }
  );
};

// 🛍️ 쇼핑몰 온라인 주문서 자동/수동 연동
const handleImportOrders = async () => {
  await store.importOrdersToLedger(selectedYearMonth.value);
};
</script>

<template>
  <div class="ledger-page">
    <!-- 상단 헤더 바 -->
    <header class="ledger-header">
      <div class="header-inner">
        <div class="header-left">
          <nuxt-link to="/admin" class="btn-back">
            <i class="material-icons">arrow_back</i>
            <span>관리자 대시보드</span>
          </nuxt-link>
          <div class="title-group">
            <span class="badge-mini">🧶 실시간 수익 & 지출 장부</span>
            <h1 class="page-title">먼작콩 공방 가계부</h1>
          </div>
        </div>

        <div class="header-right">
          <button type="button" class="btn-import-orders" @click="handleImportOrders" title="온라인 주문서에서 매출을 자동으로 가져옵니다">
            <i class="material-icons">sync</i>
            <span>쇼핑몰 주문서 연동</span>
          </button>
          <button type="button" class="btn-add-entry" @click="openAddModal">
            <i class="material-icons">add_circle</i>
            <span>+ 내역 추가하기</span>
          </button>
        </div>
      </div>
    </header>

    <main class="ledger-container">
      <!-- 📅 1. 월 선택 & 달력 검색 카드 -->
      <section class="card-box month-control-card">
        <div class="month-nav-row">
          <div class="month-top-actions">
            <div class="month-stepper">
              <button type="button" class="btn-step" @click="prevMonth" title="이전 달">
                <i class="material-icons">chevron_left</i>
              </button>
              <div class="current-month-display">
                <span class="cal-icon">📅</span>
                <span class="month-label font-mono">
                  {{ selectedYearMonth === 'all' ? '전체 기간' : selectedYearMonth.replace('-', '년 ') + '월' }}
                </span>
              </div>
              <button type="button" class="btn-step" @click="nextMonth" title="다음 달">
                <i class="material-icons">chevron_right</i>
              </button>
            </div>

            <!-- 빠른 이동 칩 -->
            <div class="quick-month-chips">
              <button
                v-for="ym in availableMonths"
                :key="ym"
                type="button"
                class="chip-btn"
                :class="{ active: selectedYearMonth === ym && !specificDateFilter }"
                @click="setMonth(ym)"
              >
                {{ ym.split('-')[0] }}년 {{ ym.split('-')[1] }}월
              </button>
              <button
                type="button"
                class="chip-btn"
                :class="{ active: selectedYearMonth === 'all' && !specificDateFilter }"
                @click="setMonth('all')"
              >
                전체 보기
              </button>
            </div>
          </div>

          <!-- 특정 일자 달력 검색 인풋 -->
          <div class="specific-date-box" :class="{ 'is-active': !!specificDateFilter }">
            <label class="date-input-label" for="spec-date">
              <i class="material-icons">calendar_month</i>
              <span>일자 검색:</span>
            </label>
            <input
              id="spec-date"
              type="date"
              v-model="specificDateFilter"
              class="date-picker-input font-mono"
            />
            <button
              v-if="specificDateFilter"
              type="button"
              class="btn-clear-date"
              @click="clearDateFilter"
              title="일자 검색 해제"
            >
              ✕ 해제
            </button>
          </div>
        </div>

        <!-- 📅 현재 월에 등록된 날짜 빠른 선택 칩 -->
        <div v-if="recordedDatesInMonth.length > 0" class="recorded-dates-row">
          <span class="recorded-dates-label">
            <i class="material-icons">event_available</i>
            <span>{{ selectedYearMonth === 'all' ? '기록일' : selectedYearMonth.split('-')[1] + '월 기록일' }}:</span>
          </span>
          <div class="date-chips-wrap">
            <button
              v-for="d in recordedDatesInMonth"
              :key="d"
              type="button"
              class="chip-date font-mono"
              :class="{ active: specificDateFilter === d }"
              @click="selectQuickDate(d)"
            >
              {{ d.slice(5).replace('-', '/') }}
            </button>
          </div>
        </div>
      </section>

      <!-- 🔎 일자 검색 활성화 상태 배너 -->
      <div v-if="specificDateFilter" class="date-filter-banner">
        <div class="banner-left">
          <span class="banner-icon">📅</span>
          <span class="banner-text font-mono">
            <strong>{{ specificDateFilter }}</strong> 일자 내역 조회 중 (총 {{ activeSummaryEntries.length }}건)
          </span>
        </div>
        <button type="button" class="btn-reset-date" @click="clearDateFilter">
          <span>전체 월 보기로 복귀</span>
          <i class="material-icons">close</i>
        </button>
      </div>

      <!-- 💰 2. 고정 핵심 KPI 지표 요약 카드 (절대 삭제 불가 영역) -->
      <section class="kpi-summary-grid">
        <!-- 1) 총 판매 수입 (매출) -->
        <div class="summary-card card-income">
          <div class="card-top">
            <span class="icon-circle bg-pink-light">💰</span>
            <span class="card-tag tag-pink">
              {{ specificDateFilter ? '당일 판매 수입' : (selectedYearMonth === 'all' ? '전체 판매 수입' : '월 판매 수입') }}
            </span>
          </div>
          <div class="card-body">
            <h3 class="stat-amount font-mono">+{{ totalIncome.toLocaleString() }}원</h3>
            <p class="stat-sub" v-if="specificDateFilter">
              당일 {{ salesCount }}건 (월 누적: +{{ monthTotalIncome.toLocaleString() }}원)
            </p>
            <p class="stat-sub" v-else>
              총 {{ salesCount }}건의 판매 수입 기록
            </p>
          </div>
        </div>

        <!-- 2) 총 지출 비용 (재료비 + 포장비) -->
        <div class="summary-card card-expense">
          <div class="card-top">
            <span class="icon-circle bg-orange-light">💸</span>
            <span class="card-tag tag-orange">
              {{ specificDateFilter ? '당일 지출 비용' : (selectedYearMonth === 'all' ? '전체 총 지출' : '월 총 지출') }}
            </span>
          </div>
          <div class="card-body">
            <h3 class="stat-amount font-mono text-orange">-{{ totalExpense.toLocaleString() }}원</h3>
            <p class="stat-sub" v-if="specificDateFilter">
              재료 {{ expenseBreakdown.material.toLocaleString() }} + 포장 {{ expenseBreakdown.packaging.toLocaleString() }} (월: -{{ monthTotalExpense.toLocaleString() }}원)
            </p>
            <p class="stat-sub" v-else>
              재료비 {{ expenseBreakdown.material.toLocaleString() }}원 + 포장비 {{ expenseBreakdown.packaging.toLocaleString() }}원
            </p>
          </div>
        </div>

        <!-- 3) 최종 순수익 (절대 삭제 불가) -->
        <div class="summary-card card-profit" :class="{ 'is-negative': netProfit < 0 }">
          <div class="card-top">
            <span class="icon-circle" :class="netProfit >= 0 ? 'bg-green-light' : 'bg-red-light'">
              {{ netProfit >= 0 ? '📈' : '📉' }}
            </span>
            <span class="card-tag" :class="netProfit >= 0 ? 'tag-green' : 'tag-red'">
              {{ specificDateFilter ? '당일 순수익' : '최종 순수익' }}
            </span>
          </div>
          <div class="card-body">
            <h3 class="stat-amount font-mono" :class="netProfit >= 0 ? 'text-green' : 'text-red'">
              {{ netProfit >= 0 ? '+' : '' }}{{ netProfit.toLocaleString() }}원
            </h3>
            <p class="stat-sub" v-if="specificDateFilter">
              당일 순익 (월 순익: {{ monthNetProfit >= 0 ? '+' : '' }}{{ monthNetProfit.toLocaleString() }}원)
            </p>
            <p class="stat-sub font-semibold" v-else>
              <span v-if="totalIncome > 0">순수익률 {{ profitMargin }}%</span>
              <span v-else>수입 등록 대기 중</span>
            </p>
          </div>
        </div>

        <!-- 4) 총 판매된 제품 수량 -->
        <div class="summary-card card-items">
          <div class="card-top">
            <span class="icon-circle bg-purple-light">📦</span>
            <span class="card-tag tag-purple">
              {{ specificDateFilter ? '당일 판매 제품' : '판매 제품 수량' }}
            </span>
          </div>
          <div class="card-body">
            <h3 class="stat-amount font-mono text-purple">
              {{ productRanking.reduce((sum, p) => sum + p.quantity, 0) }}개
            </h3>
            <p class="stat-sub">
              {{ productRanking.length > 0 ? `${productRanking[0].name}${productRanking.length > 1 ? ' 외 ' + (productRanking.length - 1) + '종' : ' 판매'}` : '판매 기록 없음' }}
            </p>
          </div>
        </div>
      </section>

      <!-- 📊 3. 제품별 판매 랭킹 & 비용 분석 그리드 (2열 레이아웃) -->
      <section class="analysis-two-col">
        <!-- (1) 어떤 제품이 많이 팔렸는지 분석 (인기 판매 랭킹) -->
        <div class="card-box ranking-card">
          <div class="sec-title-row">
            <div class="title-with-icon">
              <span class="sec-emoji">🏆</span>
              <div>
                <h3 class="sec-title">
                  {{ specificDateFilter ? `${specificDateFilter} 판매된 뜨개옷` : (selectedYearMonth === 'all' ? '전체 기간 가장 많이 팔린 뜨개옷' : '이번 달 가장 많이 팔린 뜨개옷') }}
                </h3>
                <p class="sec-sub">어떤 제품이 많이 팔렸는지 수량과 비중을 한눈에 확인합니다.</p>
              </div>
            </div>
          </div>

          <div v-if="productRanking.length > 0" class="ranking-list">
            <div
              v-for="prod in productRanking"
              :key="prod.name"
              class="ranking-item"
            >
              <div class="ranking-item-top">
                <div class="rank-name-box">
                  <span class="rank-medal" :class="'rank-' + prod.rank">
                    {{ prod.rank === 1 ? '🥇 1위' : prod.rank === 2 ? '🥈 2위' : prod.rank === 3 ? '🥉 3위' : `${prod.rank}위` }}
                  </span>
                  <span class="rank-prod-name">{{ prod.name }}</span>
                </div>
                <div class="rank-stat-box">
                  <span class="rank-qty font-mono">{{ prod.quantity }}개 판매</span>
                  <span class="rank-percent font-mono">({{ prod.percent }}%)</span>
                </div>
              </div>
              <!-- 프로그레스 바 -->
              <div class="progress-track">
                <div
                  class="progress-bar"
                  :class="'bar-rank-' + prod.rank"
                  :style="{ width: prod.percent + '%' }"
                ></div>
              </div>
            </div>
          </div>

          <div v-else class="empty-analytics">
            <i class="material-icons">sentiment_neutral</i>
            <p>선택하신 기간에 기록된 제품 판매 내역이 없습니다.</p>
            <span class="empty-sub">상단 '+ 내역 추가하기'로 수입을 등록해보세요!</span>
          </div>
        </div>

        <!-- (2) 비용 지출 세부 비중 (재료비 vs 포장비) -->
        <div class="card-box cost-card">
          <div class="sec-title-row">
            <div class="title-with-icon">
              <span class="sec-emoji">🧵</span>
              <div>
                <h3 class="sec-title">
                  {{ specificDateFilter ? `${specificDateFilter} 지출 세부 비중` : (selectedYearMonth === 'all' ? '전체 지출 세부 비중' : '지출 항목별 사용 금액 & 비중') }}
                </h3>
                <p class="sec-sub">재료비, 포장비, 기타 지출의 구체적인 비용 현황입니다.</p>
              </div>
            </div>
          </div>

          <div class="cost-breakdown-wrap">
            <!-- 재료비 -->
            <div class="cost-stat-row">
              <div class="cost-label-group">
                <span class="cost-dot bg-cyan"></span>
                <span class="cost-name">재료비 (실, 부자재)</span>
                <span class="cost-val font-mono">{{ expenseBreakdown.material.toLocaleString() }}원</span>
              </div>
              <span class="cost-pct font-mono">{{ expenseBreakdown.materialPercent }}%</span>
            </div>
            <div class="progress-track">
              <div class="progress-bar bg-cyan" :style="{ width: expenseBreakdown.materialPercent + '%' }"></div>
            </div>

            <!-- 포장비 -->
            <div class="cost-stat-row mt-4">
              <div class="cost-label-group">
                <span class="cost-dot bg-purple"></span>
                <span class="cost-name">포장비 (봉투, 스티커)</span>
                <span class="cost-val font-mono">{{ expenseBreakdown.packaging.toLocaleString() }}원</span>
              </div>
              <span class="cost-pct font-mono">{{ expenseBreakdown.packagingPercent }}%</span>
            </div>
            <div class="progress-track">
              <div class="progress-bar bg-purple" :style="{ width: expenseBreakdown.packagingPercent + '%' }"></div>
            </div>

            <!-- 기타 지출 -->
            <div class="cost-stat-row mt-4">
              <div class="cost-label-group">
                <span class="cost-dot bg-gray"></span>
                <span class="cost-name">기타 지출</span>
                <span class="cost-val font-mono">{{ expenseBreakdown.other.toLocaleString() }}원</span>
              </div>
              <span class="cost-pct font-mono">{{ expenseBreakdown.otherPercent }}%</span>
            </div>
            <div class="progress-track">
              <div class="progress-bar bg-gray" :style="{ width: expenseBreakdown.otherPercent + '%' }"></div>
            </div>

            <div class="cost-total-box font-mono">
              <span>총 지출 합계:</span>
              <span class="cost-total-amount text-orange">{{ expenseBreakdown.total.toLocaleString() }}원</span>
            </div>
          </div>
        </div>
      </section>

      <!-- 📑 4. 상세 내역 관리 테이블 (추가, 수정, 삭제) -->
      <section class="card-box table-card">
        <div class="table-top-bar">
          <!-- 카테고리 필터 탭 -->
          <div class="category-tabs">
            <button
              type="button"
              class="tab-chip"
              :class="{ active: activeCategoryFilter === 'all' }"
              @click="activeCategoryFilter = 'all'"
            >
              전체 ({{ activeSummaryEntries.length }})
            </button>
            <button
              type="button"
              class="tab-chip"
              :class="{ active: activeCategoryFilter === 'income' }"
              @click="activeCategoryFilter = 'income'"
            >
              수입 ({{ activeSummaryEntries.filter(e => e.type === 'income').length }})
            </button>
            <button
              type="button"
              class="tab-chip"
              :class="{ active: activeCategoryFilter === '재료비' }"
              @click="activeCategoryFilter = '재료비'"
            >
              재료비 ({{ activeSummaryEntries.filter(e => e.category === '재료비').length }})
            </button>
            <button
              type="button"
              class="tab-chip"
              :class="{ active: activeCategoryFilter === '포장비' }"
              @click="activeCategoryFilter = '포장비'"
            >
              포장비 ({{ activeSummaryEntries.filter(e => e.category === '포장비').length }})
            </button>
            <button
              type="button"
              class="tab-chip"
              :class="{ active: activeCategoryFilter === '기타지출' }"
              @click="activeCategoryFilter = '기타지출'"
            >
              기타지출 ({{ activeSummaryEntries.filter(e => e.category === '기타지출').length }})
            </button>
          </div>

          <!-- 검색창 -->
          <div class="search-input-wrap">
            <i class="material-icons">search</i>
            <input
              type="text"
              v-model="searchQuery"
              class="search-input"
              placeholder="품목명, 구매처, 메모 검색..."
            />
          </div>
        </div>

        <!-- 🖥️ 데스크탑 전용 테이블 (769px 이상) -->
        <div class="table-responsive desktop-only">
          <table class="ledger-table">
            <thead>
              <tr>
                <th style="width: 105px;">날짜</th>
                <th style="width: 90px;">구분</th>
                <th style="width: 110px;">구매/판매처</th>
                <th>품목명 & 상세 내용</th>
                <th style="width: 160px;">메모</th>
                <th style="width: 120px; text-align: right;">금액</th>
                <th style="width: 90px; text-align: center;">관리</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in displayedEntries" :key="item.id">
                <td class="font-mono text-date">{{ item.date }}</td>
                <td>
                  <span
                    class="type-pill"
                    :class="{
                      'pill-income': item.type === 'income',
                      'pill-material': item.category === '재료비',
                      'pill-packaging': item.category === '포장비',
                      'pill-other': item.category !== '재료비' && item.category !== '포장비' && item.type !== 'income'
                    }"
                  >
                    {{ item.type === 'income' ? '수입' : item.category }}
                  </span>
                </td>
                <td class="font-semibold text-merchant">
                  {{ item.merchant || '-' }}
                </td>
                <td>
                  <div class="item-title-col">
                    <span class="item-main-title font-semibold">{{ item.title }}</span>
                    <!-- 수입에 포함된 상품 태그 목록 -->
                    <div v-if="item.products && item.products.length > 0" class="item-prod-tags">
                      <span v-for="p in item.products" :key="p.name" class="mini-prod-tag">
                        {{ p.name }} {{ p.quantity }}개
                      </span>
                    </div>
                  </div>
                </td>
                <td class="text-memo font-mono">
                  {{ item.memo || '-' }}
                </td>
                <td class="font-mono text-amount" :class="item.type === 'income' ? 'amount-income' : 'amount-expense'">
                  {{ item.type === 'income' ? '+' : '-' }}{{ item.amount.toLocaleString() }}원
                </td>
                <td class="action-cell">
                  <button type="button" class="btn-action btn-edit" @click="openEditModal(item)" title="수정">
                    <i class="material-icons">edit</i>
                  </button>
                  <button type="button" class="btn-action btn-del" @click="handleDelete(item)" title="삭제">
                    <i class="material-icons">delete_outline</i>
                  </button>
                </td>
              </tr>

              <tr v-if="displayedEntries.length === 0">
                <td colspan="7" class="table-empty">
                  <div class="empty-box">
                    <i class="material-icons empty-icon">search_off</i>
                    <p class="empty-title">
                      {{ specificDateFilter ? `${specificDateFilter} 일자에 등록된 내역이 없습니다.` : '선택하신 조건에 해당하는 가계부 내역이 없습니다.' }}
                    </p>
                    <div class="empty-actions">
                      <button v-if="specificDateFilter" type="button" class="btn-empty-clear" @click="clearDateFilter">
                        전체 월 보기로 복귀 (일자 검색 해제)
                      </button>
                      <button type="button" class="btn-empty-add" @click="openAddModal">
                        + {{ specificDateFilter ? specificDateFilter + ' 내역 등록' : '새 내역 추가' }}
                      </button>
                    </div>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- 📱 모바일 전용 카드형 리스트 (768px 이하) -->
        <div class="mobile-only mobile-ledger-cards">
          <div
            v-for="item in displayedEntries"
            :key="'m-' + item.id"
            class="mobile-entry-card"
            :class="item.type === 'income' ? 'card-border-income' : 'card-border-expense'"
          >
            <!-- 1행: 날짜 + 구분 뱃지 + 구매/판매처 & 금액 -->
            <div class="m-card-top-row">
              <div class="m-tag-group">
                <span class="font-mono text-date">{{ item.date }}</span>
                <span
                  class="type-pill"
                  :class="{
                    'pill-income': item.type === 'income',
                    'pill-material': item.category === '재료비',
                    'pill-packaging': item.category === '포장비',
                    'pill-other': item.category !== '재료비' && item.category !== '포장비' && item.type !== 'income'
                  }"
                >
                  {{ item.type === 'income' ? '수입' : item.category }}
                </span>
                <span v-if="item.merchant" class="m-merchant-badge">
                  {{ item.merchant }}
                </span>
              </div>
              <div class="m-amount font-mono" :class="item.type === 'income' ? 'amount-income' : 'amount-expense'">
                {{ item.type === 'income' ? '+' : '-' }}{{ item.amount.toLocaleString() }}원
              </div>
            </div>

            <!-- 2행: 품목명 & 제품 태그 -->
            <div class="m-card-title-row">
              <h4 class="m-entry-title">{{ item.title }}</h4>
              <div v-if="item.products && item.products.length > 0" class="m-prod-tags">
                <span v-for="p in item.products" :key="p.name" class="mini-prod-tag">
                  {{ p.name }} {{ p.quantity }}개
                </span>
              </div>
              <p v-if="item.memo" class="m-entry-memo font-mono">
                <i class="material-icons">sticky_note_2</i>
                <span>{{ item.memo }}</span>
              </p>
            </div>

            <!-- 3행: 하단 구분 안내 및 관리(수정/삭제) 버튼 -->
            <div class="m-card-bottom-row">
              <span class="m-type-sub">
                {{ item.type === 'income' ? '💰 판매 매출 수입' : '💸 지출 비용' }}
              </span>
              <div class="m-action-btns">
                <button type="button" class="btn-m-action btn-m-edit" @click="openEditModal(item)">
                  <i class="material-icons">edit</i>
                  <span>수정</span>
                </button>
                <button type="button" class="btn-m-action btn-m-del" @click="handleDelete(item)">
                  <i class="material-icons">delete_outline</i>
                  <span>삭제</span>
                </button>
              </div>
            </div>
          </div>

          <!-- 모바일 빈 목록 상태 -->
          <div v-if="displayedEntries.length === 0" class="mobile-empty-card">
            <i class="material-icons empty-icon">search_off</i>
            <p class="empty-title">
              {{ specificDateFilter ? `${specificDateFilter} 일자에 등록된 내역이 없습니다.` : '선택하신 조건에 해당하는 가계부 내역이 없습니다.' }}
            </p>
            <div class="empty-actions">
              <button v-if="specificDateFilter" type="button" class="btn-empty-clear" @click="clearDateFilter">
                전체 월 보기로 복귀
              </button>
              <button type="button" class="btn-empty-add" @click="openAddModal">
                + {{ specificDateFilter ? specificDateFilter + ' 내역 등록' : '새 내역 추가' }}
              </button>
            </div>
          </div>
        </div>
      </section>
    </main>

    <!-- ✏️ 내역 추가 / 수정 모달 -->
    <div v-if="isModalOpen" class="modal-backdrop" @click.self="isModalOpen = false">
      <div class="modal-card">
        <div class="modal-head">
          <h3 class="modal-title">{{ isEditing ? '가계부 내역 수정' : '+ 새 내역 추가' }}</h3>
          <button type="button" class="btn-close-modal" @click="isModalOpen = false">✕</button>
        </div>

        <form class="modal-form" @submit.prevent="handleSave">
          <!-- 1) 구분 (수입 vs 지출) -->
          <div class="form-row">
            <label class="form-label">구분 <span class="req">*</span></label>
            <div class="type-radio-group">
              <label class="radio-btn" :class="{ active: form.type === 'expense' }">
                <input type="radio" value="expense" v-model="form.type" @change="form.category = '재료비'" />
                <span>💸 지출 (비용)</span>
              </label>
              <label class="radio-btn" :class="{ active: form.type === 'income' }">
                <input type="radio" value="income" v-model="form.type" @change="form.category = '판매수입'" />
                <span>💰 수입 (매출)</span>
              </label>
            </div>
          </div>

          <!-- 2) 날짜 & 카테고리 -->
          <div class="form-grid-2">
            <div class="form-group">
              <label class="form-label">날짜 <span class="req">*</span></label>
              <input type="date" v-model="form.date" class="form-control font-mono" required />
            </div>

            <div class="form-group">
              <label class="form-label">카테고리 <span class="req">*</span></label>
              <select v-if="form.type === 'expense'" v-model="form.category" class="form-control">
                <option value="재료비">재료비 (실, 부자재, 도안)</option>
                <option value="포장비">포장비 (봉투, 스티커, 박스)</option>
                <option value="기타지출">기타 지출 (배송비, 공구 등)</option>
              </select>
              <select v-else v-model="form.category" class="form-control">
                <option value="판매수입">판매 수입 (뜨개옷 판매)</option>
                <option value="기타수입">기타 수입</option>
              </select>
            </div>
          </div>

          <!-- 3) 구매처/판매처 & 품목명 -->
          <div class="form-grid-2">
            <div class="form-group">
              <label class="form-label">구매처 / 출처</label>
              <input
                type="text"
                v-model="form.merchant"
                class="form-control"
                placeholder="예: 쎄비, 쿠팡, 다이소, 인스타DM"
              />
            </div>

            <div class="form-group">
              <label class="form-label">품목명 / 항목명 <span class="req">*</span></label>
              <input
                type="text"
                v-model="form.title"
                class="form-control"
                placeholder="예: 로미오실 10볼, 사과 / 복숭아"
                required
              />
            </div>
          </div>

          <!-- 4) 수입일 때: 판매된 제품 내역 (랭킹 집계용) -->
          <div v-if="form.type === 'income'" class="form-group">
            <label class="form-label">판매된 제품명 & 수량 (선택사항, 쉼표로 구분)</label>
            <input
              type="text"
              v-model="form.productsInput"
              class="form-control"
              placeholder="예: 사과 1, 복숭아 1, 딸기 1"
            />
            <span class="field-hint">입력하신 제품은 상단 '가장 많이 팔린 뜨개옷' 랭킹에 자동 집계됩니다.</span>
          </div>

          <!-- 5) 금액 & 메모 -->
          <div class="form-grid-2">
            <div class="form-group">
              <label class="form-label">금액 (원) <span class="req">*</span></label>
              <input
                type="number"
                v-model.number="form.amount"
                class="form-control font-mono font-bold"
                placeholder="0"
                min="0"
                step="10"
                required
              />
            </div>

            <div class="form-group">
              <label class="form-label">메모 (선택사항)</label>
              <input
                type="text"
                v-model="form.memo"
                class="form-control"
                placeholder="예: (-1,800) 반택비 차감"
              />
            </div>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn-cancel" :disabled="isSubmitting" @click="isModalOpen = false">취소</button>
            <button type="submit" class="btn-submit" :disabled="isSubmitting">
              {{ isSubmitting ? '저장 처리 중...' : (isEditing ? '수정 완료' : '저장하기') }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<style scoped>
.ledger-page {
  background-color: #faf7f2;
  min-height: 100vh;
  padding-bottom: 80px;
}

/* 상단 헤더 */
.ledger-header {
  background: #ffffff;
  border-bottom: 1px solid #ebdcd0;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.03);
  position: sticky;
  top: 0;
  z-index: 20;
}

.header-inner {
  max-width: 1200px;
  margin: 0 auto;
  padding: 16px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 16px;
}

.header-left {
  display: flex;
  align-items: center;
  gap: 16px;
}

.btn-back {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #fdfaf6;
  border: 1px solid #e2d2c5;
  color: #5c4a45;
  padding: 8px 14px;
  border-radius: 10px;
  font-size: 0.88rem;
  font-weight: 700;
  text-decoration: none;
  transition: all 0.2s;
}

.btn-back:hover {
  background: #f5ebe1;
  color: #2b1f1d;
}

.title-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.badge-mini {
  font-size: 0.72rem;
  font-weight: 800;
  color: #ff4d6d;
}

.page-title {
  font-size: 1.35rem;
  font-weight: 900;
  color: #2b1f1d;
  margin: 0;
  letter-spacing: -0.5px;
}

.header-right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.btn-import-orders {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #ffffff;
  border: 1.5px solid #d1fae5;
  color: #059669;
  padding: 9px 16px;
  border-radius: 12px;
  font-size: 0.88rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-import-orders:hover {
  background: #ecfdf5;
  border-color: #10b981;
}

.btn-add-entry {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: linear-gradient(135deg, #ff758f 0%, #ff4d6d 100%);
  color: #ffffff;
  border: none;
  padding: 9px 20px;
  border-radius: 12px;
  font-size: 0.92rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(255, 77, 109, 0.3);
  transition: all 0.2s;
}

.btn-add-entry:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 18px rgba(255, 77, 109, 0.4);
}

/* 메인 컨테이너 */
.ledger-container {
  max-width: 1200px;
  margin: 24px auto 0;
  padding: 0 16px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

/* 카드 공통 */
.card-box {
  background: #ffffff;
  border: 1px solid #ebdcd0;
  border-radius: 18px;
  padding: 22px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.03);
}

/* 📅 월 선택 & 달력 바 */
.month-control-card {
  padding: 16px 20px;
}

.month-nav-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.month-top-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

.month-stepper {
  display: flex;
  align-items: center;
  gap: 6px;
}

.btn-step {
  background: #fdfaf6;
  border: 1px solid #ebdcd0;
  color: #4a3834;
  width: 34px;
  height: 34px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-step:hover {
  background: #f5ebe1;
}

.current-month-display {
  display: flex;
  align-items: center;
  gap: 6px;
  background: #fff0f3;
  padding: 5px 14px;
  border-radius: 10px;
  border: 1px solid #ffd6de;
}

.month-label {
  font-size: 1.05rem;
  font-weight: 900;
  color: #ff4d6d;
}

.quick-month-chips {
  display: flex;
  align-items: center;
  gap: 6px;
}

.chip-btn {
  background: #fdfaf6;
  border: 1px solid #ebdcd0;
  color: #6b5c58;
  font-size: 0.82rem;
  font-weight: 700;
  padding: 5px 12px;
  border-radius: 20px;
  cursor: pointer;
  transition: all 0.2s;
}

.chip-btn.active {
  background: #2b1f1d;
  color: #ffffff;
  border-color: #2b1f1d;
}

.specific-date-box {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #fdfaf6;
  padding: 5px 12px;
  border-radius: 10px;
  border: 1.5px solid #ebdcd0;
  transition: all 0.2s;
}

.specific-date-box.is-active {
  border-color: #ff4d6d;
  background: #fff5f7;
}

.date-input-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.82rem;
  font-weight: 700;
  color: #5c4a45;
  white-space: nowrap;
}

.date-input-label i {
  font-size: 1.05rem;
  color: #ff4d6d;
}

.date-picker-input {
  border: 1px solid #d8c6b8;
  background: #ffffff;
  border-radius: 6px;
  padding: 4px 8px;
  font-size: 0.85rem;
  color: #2b1f1d;
  outline: none;
}

.date-picker-input:focus {
  border-color: #ff4d6d;
}

.btn-clear-date {
  background: #ffe4e6;
  border: none;
  color: #e11d48;
  font-size: 0.76rem;
  font-weight: 800;
  cursor: pointer;
  padding: 3px 8px;
  border-radius: 6px;
  white-space: nowrap;
}

/* 📅 등록된 날짜 빠른 이동 칩 */
.recorded-dates-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 10px;
  border-top: 1px dashed #ebdcd0;
  margin-top: 10px;
}

.recorded-dates-label {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.78rem;
  font-weight: 800;
  color: #8c7a75;
  white-space: nowrap;
}

.recorded-dates-label i {
  font-size: 0.95rem;
  color: #ff4d6d;
}

.date-chips-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.chip-date {
  background: #ffffff;
  border: 1px solid #e5d5c8;
  color: #5c4a45;
  font-size: 0.76rem;
  font-weight: 800;
  padding: 3px 10px;
  border-radius: 14px;
  cursor: pointer;
  transition: all 0.2s;
}

.chip-date:hover {
  background: #fdf2f4;
  border-color: #fbcfe8;
  color: #e11d48;
}

.chip-date.active {
  background: #ff4d6d;
  border-color: #ff4d6d;
  color: #ffffff;
}

/* 🔎 일자 검색 활성화 상태 배너 */
.date-filter-banner {
  background: #fff0f3;
  border: 1.5px solid #ffccd5;
  border-radius: 12px;
  padding: 10px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.banner-left {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.88rem;
  color: #9f1239;
}

.banner-icon {
  font-size: 1.15rem;
}

.btn-reset-date {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #ffffff;
  border: 1px solid #fda4af;
  color: #e11d48;
  font-size: 0.78rem;
  font-weight: 800;
  padding: 5px 12px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-reset-date:hover {
  background: #ffe4e6;
}

.btn-reset-date i {
  font-size: 1rem;
}

/* 💰 2. KPI 요약 카드 그리드 (데스크탑/기본) */
.kpi-summary-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 14px;
}

.summary-card {
  background: #ffffff;
  border-radius: 16px;
  border: 1.5px solid #ebdcd0;
  padding: 14px 16px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.03);
  display: flex;
  flex-direction: column;
  gap: 8px;
  transition: all 0.2s;
  min-width: 0;
}

.summary-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.06);
}

.card-top {
  display: flex;
  align-items: center;
  gap: 8px;
}

.icon-circle {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1rem;
  flex-shrink: 0;
}

.bg-pink-light { background: #fff0f3; }
.bg-orange-light { background: #fff7ed; }
.bg-green-light { background: #f0fdf4; }
.bg-red-light { background: #fef2f2; }
.bg-purple-light { background: #fbf5ff; }

.card-tag {
  font-size: 0.74rem;
  font-weight: 800;
  padding: 2px 7px;
  border-radius: 5px;
  white-space: nowrap;
}

.tag-pink { color: #ff4d6d; background: #fff0f3; }
.tag-orange { color: #ea580c; background: #fff7ed; }
.tag-green { color: #16a34a; background: #f0fdf4; }
.tag-red { color: #dc2626; background: #fef2f2; }
.tag-purple { color: #9333ea; background: #fbf5ff; }

.card-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.stat-amount {
  font-size: 1.35rem;
  font-weight: 900;
  color: #ff4d6d;
  margin: 0;
  letter-spacing: -0.4px;
  line-height: 1.2;
  word-break: keep-all;
}

.stat-sub {
  font-size: 0.72rem;
  color: #7a6a66;
  margin: 0;
  line-height: 1.35;
  word-break: keep-all;
}

.text-orange { color: #ea580c !important; }
.text-green { color: #16a34a !important; }
.text-red { color: #dc2626 !important; }
.text-purple { color: #9333ea !important; }

/* 📊 3. 2열 레이아웃 (제품 랭킹 & 비용 분석) */
.analysis-two-col {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 20px;
}

.sec-title-row {
  margin-bottom: 18px;
}

.title-with-icon {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.sec-emoji {
  font-size: 1.4rem;
}

.sec-title {
  font-size: 1.1rem;
  font-weight: 800;
  color: #2b1f1d;
  margin: 0 0 2px;
}

.sec-sub {
  font-size: 0.8rem;
  color: #8c7a75;
  margin: 0;
}

/* 랭킹 리스트 */
.ranking-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.ranking-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.ranking-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.rank-name-box {
  display: flex;
  align-items: center;
  gap: 8px;
}

.rank-medal {
  font-size: 0.8rem;
  font-weight: 800;
  padding: 2px 8px;
  border-radius: 6px;
  background: #f3ebe1;
  color: #554440;
}

.rank-1 { background: #fef08a; color: #854d0e; }
.rank-2 { background: #e2e8f0; color: #475569; }
.rank-3 { background: #fed7aa; color: #9a3412; }

.rank-prod-name {
  font-size: 0.95rem;
  font-weight: 800;
  color: #2b1f1d;
}

.rank-stat-box {
  display: flex;
  align-items: center;
  gap: 6px;
}

.rank-qty {
  font-size: 0.92rem;
  font-weight: 800;
  color: #ff4d6d;
}

.rank-percent {
  font-size: 0.82rem;
  color: #8c7a75;
}

/* 프로그레스 바 */
.progress-track {
  width: 100%;
  height: 8px;
  background: #f3ebe1;
  border-radius: 10px;
  overflow: hidden;
}

.progress-bar {
  height: 100%;
  border-radius: 10px;
  transition: width 0.3s ease;
}

.bar-rank-1 { background: linear-gradient(90deg, #ff758f, #ff4d6d); }
.bar-rank-2 { background: #38bdf8; }
.bar-rank-3 { background: #f59e0b; }

.bg-cyan { background: #06b6d4; }
.bg-purple { background: #a855f7; }
.bg-gray { background: #94a3b8; }

.empty-analytics {
  padding: 30px;
  text-align: center;
  color: #8c7a75;
}

.empty-analytics i {
  font-size: 2.2rem;
  color: #d1c0b4;
  margin-bottom: 6px;
}

.empty-sub {
  font-size: 0.8rem;
  color: #b09e95;
  display: block;
  margin-top: 4px;
}

/* 비용 세부 비중 */
.cost-breakdown-wrap {
  display: flex;
  flex-direction: column;
}

.cost-stat-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.cost-label-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cost-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.cost-name {
  font-size: 0.9rem;
  font-weight: 700;
  color: #4a3834;
}

.cost-val {
  font-size: 0.88rem;
  font-weight: 800;
  color: #2b1f1d;
}

.cost-pct {
  font-size: 0.88rem;
  font-weight: 800;
  color: #6b5c58;
}

.mt-4 {
  margin-top: 14px;
}

.cost-total-box {
  margin-top: 20px;
  padding-top: 14px;
  border-top: 1px dashed #ebdcd0;
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 1rem;
  font-weight: 800;
  color: #2b1f1d;
}

.cost-total-amount {
  font-size: 1.25rem;
  font-weight: 900;
}

/* 📑 4. 상세 내역 관리 테이블 */
.table-card {
  padding: 20px;
}

.table-top-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 18px;
}

.category-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.tab-chip {
  background: #fdfaf6;
  border: 1px solid #ebdcd0;
  color: #5c4a45;
  font-size: 0.82rem;
  font-weight: 700;
  padding: 6px 14px;
  border-radius: 20px;
  cursor: pointer;
  transition: all 0.2s;
}

.tab-chip.active {
  background: #ff4d6d;
  color: #ffffff;
  border-color: #ff4d6d;
}

.search-input-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  background: #fdfaf6;
  border: 1px solid #ebdcd0;
  border-radius: 10px;
  padding: 6px 12px;
  min-width: 240px;
}

.search-input-wrap i {
  color: #8c7a75;
  font-size: 1.15rem;
}

.search-input {
  border: none;
  background: transparent;
  outline: none;
  font-size: 0.85rem;
  color: #2b1f1d;
  width: 100%;
}

.table-responsive {
  overflow-x: auto;
}

.ledger-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.ledger-table th {
  background: #f9f5f0;
  color: #6b5c58;
  font-size: 0.82rem;
  font-weight: 800;
  padding: 12px 14px;
  border-bottom: 2px solid #ebdcd0;
  white-space: nowrap;
}

.ledger-table td {
  padding: 14px;
  border-bottom: 1px solid #f3ebe1;
  font-size: 0.88rem;
  color: #3b2c28;
  vertical-align: middle;
}

.ledger-table tr:hover {
  background: #fdfaf6;
}

.text-date {
  color: #7a6a66;
  font-size: 0.85rem;
}

.type-pill {
  display: inline-block;
  font-size: 0.74rem;
  font-weight: 800;
  padding: 3px 8px;
  border-radius: 6px;
}

.pill-income { background: #fff0f3; color: #ff4d6d; border: 1px solid #ffd6de; }
.pill-material { background: #ecfeff; color: #0891b2; border: 1px solid #cffafe; }
.pill-packaging { background: #fbf5ff; color: #9333ea; border: 1px solid #f3e8ff; }
.pill-other { background: #f1f5f9; color: #475569; border: 1px solid #e2e8f0; }

.text-merchant {
  color: #2b1f1d;
}

.item-title-col {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.item-main-title {
  color: #2b1f1d;
}

.item-prod-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.mini-prod-tag {
  background: #fdf2f4;
  color: #e11d48;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 4px;
}

.text-memo {
  color: #8c7a75;
  font-size: 0.82rem;
}

.text-amount {
  font-size: 0.95rem;
  font-weight: 800;
  white-space: nowrap;
}

.amount-income {
  color: #16a34a;
}

.amount-expense {
  color: #ea580c;
}

.action-cell {
  text-align: center;
  white-space: nowrap;
}

.btn-action {
  background: none;
  border: none;
  width: 32px;
  height: 32px;
  border-radius: 8px;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s;
}

.btn-edit {
  color: #3b82f6;
}

.btn-edit:hover {
  background: #eff6ff;
}

.btn-del {
  color: #ef4444;
}

.btn-del:hover {
  background: #fef2f2;
}

.table-empty {
  text-align: center;
  padding: 36px 16px !important;
  color: #8c7a75;
}

.empty-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
}

.empty-icon {
  font-size: 2.4rem;
  color: #d8c6b8;
}

.empty-title {
  font-size: 0.95rem;
  font-weight: 700;
  color: #5c4a45;
  margin: 0;
}

.empty-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: center;
}

.btn-empty-clear {
  background: #ffffff;
  border: 1px solid #ebdcd0;
  color: #5c4a45;
  font-size: 0.82rem;
  font-weight: 700;
  padding: 6px 14px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-empty-clear:hover {
  background: #fdfaf6;
  border-color: #d4c2b4;
}

.btn-empty-add {
  background: #ff4d6d;
  border: none;
  color: #ffffff;
  font-size: 0.82rem;
  font-weight: 800;
  padding: 6px 14px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-empty-add:hover {
  background: #e11d48;
}

.desktop-only {
  display: block;
}

.mobile-only {
  display: none;
}

/* 📱 모바일 전용 가계부 카드 리스트 */
.mobile-ledger-cards {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mobile-entry-card {
  background: #ffffff;
  border: 1px solid #ebdcd0;
  border-radius: 14px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.03);
  transition: all 0.2s;
}

.card-border-income {
  border-left: 4.5px solid #ff4d6d;
}

.card-border-expense {
  border-left: 4.5px solid #ea580c;
}

.m-card-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.m-tag-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.m-merchant-badge {
  font-size: 0.74rem;
  font-weight: 700;
  color: #4a3834;
  background: #f5ebe1;
  padding: 2px 7px;
  border-radius: 5px;
  white-space: nowrap;
}

.m-amount {
  font-size: 1.15rem;
  font-weight: 900;
  white-space: nowrap;
  letter-spacing: -0.3px;
}

.m-card-title-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.m-entry-title {
  font-size: 0.98rem;
  font-weight: 800;
  color: #2b1f1d;
  margin: 0;
  line-height: 1.35;
  word-break: keep-all;
}

.m-prod-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.m-entry-memo {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.78rem;
  color: #8c7a75;
  margin: 0;
  background: #faf6f0;
  padding: 5px 8px;
  border-radius: 6px;
  border: 1px dashed #ebdcd0;
  word-break: break-all;
}

.m-entry-memo i {
  font-size: 0.92rem;
  color: #a89488;
}

.m-card-bottom-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding-top: 8px;
  border-top: 1px dashed #f0e6dc;
}

.m-type-sub {
  font-size: 0.74rem;
  font-weight: 700;
  color: #8c7a75;
}

.m-action-btns {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-m-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: none;
  border-radius: 6px;
  padding: 5px 11px;
  font-size: 0.78rem;
  font-weight: 800;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-m-action i {
  font-size: 0.95rem;
}

.btn-m-edit {
  background: #eff6ff;
  color: #2563eb;
}

.btn-m-edit:hover {
  background: #dbeafe;
}

.btn-m-del {
  background: #fef2f2;
  color: #dc2626;
}

.btn-m-del:hover {
  background: #fee2e2;
}

.mobile-empty-card {
  background: #ffffff;
  border: 1.5px dashed #ebdcd0;
  border-radius: 14px;
  padding: 30px 16px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
}

/* ✏️ 모달 스타일 */
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  backdrop-filter: blur(3px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
  padding: 16px;
}

.modal-card {
  background: #ffffff;
  border-radius: 20px;
  width: 100%;
  max-width: 540px;
  box-shadow: 0 10px 40px rgba(0, 0, 0, 0.2);
  overflow: hidden;
  animation: popIn 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes popIn {
  from { opacity: 0; transform: scale(0.96); }
  to { opacity: 1; transform: scale(1); }
}

.modal-head {
  padding: 18px 22px;
  border-bottom: 1px solid #ebdcd0;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.modal-title {
  font-size: 1.15rem;
  font-weight: 800;
  color: #2b1f1d;
  margin: 0;
}

.btn-close-modal {
  background: none;
  border: none;
  font-size: 1.1rem;
  color: #8c7a75;
  cursor: pointer;
}

.modal-form {
  padding: 22px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.form-grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 14px;
}

.form-label {
  font-size: 0.85rem;
  font-weight: 700;
  color: #4a3834;
}

.req {
  color: #ff4d6d;
}

.type-radio-group {
  display: flex;
  gap: 10px;
}

.radio-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 10px;
  border-radius: 12px;
  border: 1.5px solid #ebdcd0;
  background: #fdfaf6;
  font-size: 0.9rem;
  font-weight: 700;
  color: #5c4a45;
  cursor: pointer;
  transition: all 0.2s;
}

.radio-btn input {
  display: none;
}

.radio-btn.active {
  border-color: #ff4d6d;
  background: #fff0f3;
  color: #ff4d6d;
}

.form-control {
  border: 1.5px solid #ebdcd0;
  background: #ffffff;
  padding: 10px 14px;
  border-radius: 10px;
  font-size: 0.9rem;
  color: #2b1f1d;
  outline: none;
  transition: border-color 0.2s;
}

.form-control:focus {
  border-color: #ff4d6d;
}

.field-hint {
  font-size: 0.74rem;
  color: #8c7a75;
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  margin-top: 8px;
}

.btn-cancel {
  background: #f3ebe1;
  border: none;
  color: #5c4a45;
  font-weight: 700;
  padding: 10px 18px;
  border-radius: 10px;
  cursor: pointer;
}

.btn-submit {
  background: linear-gradient(135deg, #ff758f 0%, #ff4d6d 100%);
  border: none;
  color: #ffffff;
  font-weight: 800;
  padding: 10px 24px;
  border-radius: 10px;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(255, 77, 109, 0.3);
}

/* 반응형 모바일 */
@media (max-width: 900px) {
  .kpi-summary-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
  }

  .analysis-two-col {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 768px) {
  .desktop-only {
    display: none !important;
  }

  .mobile-only {
    display: flex !important;
  }

  .table-card {
    padding: 14px 12px;
  }

  .category-tabs {
    overflow-x: auto;
    flex-wrap: nowrap;
    -webkit-overflow-scrolling: touch;
    padding-bottom: 4px;
    width: 100%;
  }

  .tab-chip {
    flex-shrink: 0;
    white-space: nowrap;
  }

  .search-input-wrap {
    width: 100%;
    min-width: 0;
  }
}

@media (max-width: 640px) {
  /* 📱 모바일 2x2 컴팩트 그리드로 4개 지표를 한 화면에 콤팩트하게 표시 (잘림 없이 가독성 극대화) */
  .kpi-summary-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
  }

  .summary-card {
    padding: 10px 10px;
    border-radius: 13px;
    gap: 6px;
  }

  .card-top {
    gap: 6px;
  }

  .icon-circle {
    width: 24px;
    height: 24px;
    font-size: 0.9rem;
    border-radius: 6px;
  }

  .card-tag {
    font-size: 0.69rem;
    padding: 2px 5px;
    border-radius: 4px;
  }

  .stat-amount {
    font-size: 1.15rem;
    letter-spacing: -0.3px;
    line-height: 1.2;
  }

  .stat-sub {
    font-size: 0.68rem;
    line-height: 1.25;
  }

  /* 헤더 & 컨트롤 카드 모바일 최적화 */
  .header-inner {
    flex-direction: column;
    align-items: flex-start;
    padding: 12px 14px;
    gap: 12px;
  }

  .header-right {
    width: 100%;
    justify-content: space-between;
  }

  .month-control-card {
    padding: 14px 12px;
  }

  .month-nav-row {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }

  .month-top-actions {
    width: 100%;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }

  .month-stepper {
    width: 100%;
    justify-content: space-between;
  }

  .quick-month-chips {
    width: 100%;
    justify-content: flex-start;
    overflow-x: auto;
    padding-bottom: 2px;
  }

  .specific-date-box {
    width: 100%;
    box-sizing: border-box;
    justify-content: space-between;
  }

  .date-picker-input {
    flex: 1;
    min-width: 0;
  }

  .form-grid-2 {
    grid-template-columns: 1fr;
  }
}
</style>
