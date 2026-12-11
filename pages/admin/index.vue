<script setup lang="ts">
import { ref, computed, onMounted, watch, nextTick } from "vue";
import { useRouter } from "vue-router";
import { useKnittingStore, type OrderItem, type RefundItem, type InquiryItem, type ProductItem, type BuyerGiftRecord, type GiftItem, type GiftRuleTier } from "~/stores/useKnittingStore";
import AdminOrderEditModal from "~/components/AdminOrderEditModal.vue";
import AdminProductModal from "~/components/AdminProductModal.vue";

const router = useRouter();
const store = useKnittingStore();

// 주문서 & 맞춤 사진 수정 모달 상태
const isOrderEditModalOpen = ref(false);
const editingOrder = ref<OrderItem | null>(null);

const openOrderEditModal = (order: OrderItem) => {
  editingOrder.value = order;
  isOrderEditModalOpen.value = true;
};

// 🗑️ 주문서 삭제 처리
const handleDeleteOrder = (order: OrderItem) => {
  store.showConfirm(
    `주문서 [${order.id}] (${order.buyerName}님)를 정말 삭제하시겠습니까?\n삭제된 주문서는 영구적으로 제거되며 복구할 수 없습니다.`,
    {
      title: "주문서 영구 삭제",
      type: "error",
      confirmText: "삭제하기",
      cancelText: "취소",
      onConfirm: async () => {
        await store.deleteOrder(order.id);
      },
    }
  );
};

// 🛍️ 주문서 상품(카탈로그) 등록 & 수정 모달 상태
const isProductModalOpen = ref(false);
const selectedProductToEdit = ref<ProductItem | null>(null);

const openAddProductModal = () => {
  selectedProductToEdit.value = null;
  isProductModalOpen.value = true;
};

const openEditProductModal = (prod: ProductItem) => {
  selectedProductToEdit.value = prod;
  isProductModalOpen.value = true;
};

const handleToggleProductActive = async (productId: string) => {
  await store.toggleProductActive(productId);
};

const handleDeleteProduct = (productId: string) => {
  const target = store.products.find((p) => p.id === productId);
  const name = target?.name || "해당";
  store.showConfirm(
    `'${name}' 상품을 휴지통으로 이동하시겠습니까?\n휴지통에 24시간(1일) 동안 보관된 후 자동으로 영구 삭제됩니다.`,
    {
      title: "상품 휴지통 이동",
      type: "warning",
      confirmText: "휴지통으로 이동",
      onConfirm: async () => {
        await store.deleteProduct(productId);
      },
    }
  );
};

const isProductTrashOpen = ref(false);

const formatTrashRemaining = (expiresAt: number): string => {
  const diff = Math.max(0, expiresAt - Date.now());
  if (diff <= 0) return "만료됨 (곧 삭제)";
  const hours = Math.floor(diff / (1000 * 60 * 60));
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  if (hours > 0) return `${hours}시간 ${mins}분 후 영구 삭제`;
  return `${Math.max(1, mins)}분 후 영구 삭제`;
};

const handleRestoreTrashedProduct = async (productId: string) => {
  await store.restoreTrashedProduct(productId);
};

const handlePermanentDeleteTrashedProduct = (productId: string, name: string) => {
  store.showConfirm(
    `'${name}' 상품을 휴지통에서 즉시 영구 삭제하시겠습니까?\n영구 삭제 후에는 복구할 수 없습니다.`,
    {
      title: "상품 즉시 영구 삭제",
      type: "error",
      confirmText: "영구 삭제",
      onConfirm: async () => {
        await store.permanentlyDeleteTrashedProduct(productId);
      },
    }
  );
};

// ↕️ 상품 진열 순서 변경 모드
const isProductReorderMode = ref(false);
const reorderProductIds = ref<string[]>([]);
const draggedProductIndex = ref<number | null>(null);
const isSavingProductOrder = ref(false);

const displayedAdminProducts = computed(() => {
  if (!isProductReorderMode.value) return store.products;
  const map = new Map(store.products.map((p) => [p.id, p]));
  const list = reorderProductIds.value
    .map((id) => map.get(id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));
  for (const p of store.products) {
    if (!reorderProductIds.value.includes(p.id)) list.push(p);
  }
  return list;
});

const enterProductReorderMode = () => {
  reorderProductIds.value = store.products.map((p) => p.id);
  isProductReorderMode.value = true;
};

const cancelProductReorderMode = () => {
  isProductReorderMode.value = false;
  reorderProductIds.value = [];
  draggedProductIndex.value = null;
};

const moveProductInOrder = (idx: number, delta: number) => {
  const nextIdx = idx + delta;
  if (nextIdx < 0 || nextIdx >= reorderProductIds.value.length) return;
  const arr = [...reorderProductIds.value];
  const [moved] = arr.splice(idx, 1);
  arr.splice(nextIdx, 0, moved);
  reorderProductIds.value = arr;
};

const moveProductToTop = (idx: number) => {
  if (idx <= 0 || idx >= reorderProductIds.value.length) return;
  const arr = [...reorderProductIds.value];
  const [moved] = arr.splice(idx, 1);
  arr.unshift(moved);
  reorderProductIds.value = arr;
};

const sortDraftByNewest = () => {
  const getTs = (p: any) => {
    if (p.createdAt) {
      const t = Date.parse(p.createdAt);
      if (!Number.isNaN(t)) return t;
    }
    const m = String(p.id || "").match(/(\d{10,13})/);
    return m ? Number(m[1]) : 0;
  };
  const sorted = [...store.products].sort((a, b) => getTs(b) - getTs(a));
  reorderProductIds.value = sorted.map((p) => p.id);
  store.showToast("최신 등록 순으로 미리 정렬했습니다. '순서 저장'을 눌러 반영하세요!");
};

const onProductDragStart = (idx: number) => {
  if (!isProductReorderMode.value) return;
  draggedProductIndex.value = idx;
};

const onProductDrop = (targetIdx: number) => {
  if (!isProductReorderMode.value || draggedProductIndex.value === null) return;
  const fromIdx = draggedProductIndex.value;
  draggedProductIndex.value = null;
  if (fromIdx === targetIdx) return;
  const arr = [...reorderProductIds.value];
  const [moved] = arr.splice(fromIdx, 1);
  arr.splice(targetIdx, 0, moved);
  reorderProductIds.value = arr;
};

const saveProductOrder = async () => {
  if (isSavingProductOrder.value) return;
  isSavingProductOrder.value = true;
  try {
    const ok = await store.updateProductsOrder(reorderProductIds.value);
    if (ok) {
      isProductReorderMode.value = false;
      reorderProductIds.value = [];
    }
  } finally {
    isSavingProductOrder.value = false;
  }
};

const handleResetProducts = () => {
  store.showConfirm(
    "운영 DB(Supabase)에 저장된 최신 상품 목록을 다시 불러와 복원할까요?",
    {
      title: "운영 DB 상품 복원",
      type: "info",
      confirmText: "불러오기",
      onConfirm: async () => {
        await store.forceRefreshProductsFromSupabase();
      },
    }
  );
};

// 탭: 'orders' | 'products' | 'notices' | 'refunds' | 'inquiries' | 'reviews' | 'buyers' | 'settings' (스토어와 양방향 연동)
const currentTab = computed({
  get: () => store.adminActiveTab,
  set: (val: "orders" | "products" | "notices" | "refunds" | "inquiries" | "reviews" | "buyers" | "settings") => {
    store.switchAdminTab(val);
  },
});

// ==============================================================================
// 🎁 구매자 통계 & 단골 사은품 관리 상태
// ==============================================================================
const buyerMinPurchaseCount = ref<number>(2);
const buyerGiftFilter = ref<"all" | "pending" | "given">("all");
const buyerSearchQuery = ref<string>("");
const expandedBuyerKey = ref<string | null>(null);

if (typeof window !== "undefined") {
  const savedMin = localStorage.getItem("knitting_buyer_min_count");
  if (savedMin && !isNaN(Number(savedMin)) && Number(savedMin) >= 1) {
    buyerMinPurchaseCount.value = Number(savedMin);
  }
}

watch(buyerMinPurchaseCount, (val) => {
  const safeVal = Math.max(1, Number(val) || 1);
  if (safeVal !== val) buyerMinPurchaseCount.value = safeVal;
  if (typeof window !== "undefined") {
    localStorage.setItem("knitting_buyer_min_count", String(safeVal));
  }
});

interface BuyerStatItem {
  buyerKey: string;
  buyerName: string;
  phone: string;
  instagramId: string;
  orderCount: number;
  totalSpent: number;
  totalQuantity: number;
  lastOrderDate: string;
  lastOrderTs: number;
  itemSummary: string;
  orders: OrderItem[];
}

const buyerStats = computed<BuyerStatItem[]>(() => {
  if (currentTab.value !== "buyers") return [];
  const map = new Map<string, {
    buyerKey: string;
    buyerName: string;
    phone: string;
    instagramId: string;
    orderCount: number;
    totalSpent: number;
    totalQuantity: number;
    lastOrderDate: string;
    lastOrderTs: number;
    productCounts: Record<string, number>;
    orders: OrderItem[];
  }>();

  for (const ord of store.orders) {
    if (ord.status === "cancelled") continue;

    const cleanPhone = (ord.phone || "").replace(/[^0-9]/g, "");
    const key = cleanPhone.length >= 4 ? cleanPhone : (ord.buyerName || ord.id).trim();
    const ts = ord.createdAtTimestamp || 0;

    if (!map.has(key)) {
      map.set(key, {
        buyerKey: key,
        buyerName: ord.buyerName || "알 수 없음",
        phone: ord.phone || "",
        instagramId: ord.instagramId || "",
        orderCount: 0,
        totalSpent: 0,
        totalQuantity: 0,
        lastOrderDate: ord.createdAt || "",
        lastOrderTs: ts,
        productCounts: {},
        orders: [],
      });
    }

    const entry = map.get(key)!;
    entry.orderCount += 1;
    entry.totalSpent += Number(ord.totalAmount) || 0;
    entry.orders.push(ord);

    if (ts >= entry.lastOrderTs) {
      entry.lastOrderTs = ts;
      entry.lastOrderDate = ord.createdAt || entry.lastOrderDate;
      if (ord.buyerName) entry.buyerName = ord.buyerName;
      if (ord.instagramId) entry.instagramId = ord.instagramId;
      if (ord.phone) entry.phone = ord.phone;
    }

    for (const item of ord.items || []) {
      const q = Number(item.quantity) || 1;
      entry.totalQuantity += q;
      const pName = item.productName || "상품";
      entry.productCounts[pName] = (entry.productCounts[pName] || 0) + q;
    }
  }

  return Array.from(map.values())
    .map((b) => {
      const topProducts = Object.entries(b.productCounts)
        .sort((a, z) => z[1] - a[1])
        .map(([name, qty]) => `${name} ${qty}개`)
        .join(", ");
      const sortedOrders = [...b.orders].sort((a, z) => (z.createdAtTimestamp || 0) - (a.createdAtTimestamp || 0));
      return {
        buyerKey: b.buyerKey,
        buyerName: b.buyerName,
        phone: b.phone,
        instagramId: b.instagramId,
        orderCount: b.orderCount,
        totalSpent: b.totalSpent,
        totalQuantity: b.totalQuantity,
        lastOrderDate: b.lastOrderDate,
        lastOrderTs: b.lastOrderTs,
        itemSummary: topProducts || "상품 정보 없음",
        orders: sortedOrders,
      };
    })
    .sort((a, b) => {
      if (b.orderCount !== a.orderCount) return b.orderCount - a.orderCount;
      return b.totalSpent - a.totalSpent;
    });
});

const eligibleBuyers = computed(() => {
  const minCount = Math.max(1, Number(buyerMinPurchaseCount.value) || 1);
  return buyerStats.value.filter((b) => b.orderCount >= minCount);
});

const eligibleBuyersCount = computed(() => eligibleBuyers.value.length);
const givenGiftBuyersCount = computed(() =>
  eligibleBuyers.value.filter((b) => !!store.buyerGifts[b.buyerKey]?.giftGiven).length
);
const pendingGiftBuyersCount = computed(() =>
  eligibleBuyers.value.filter((b) => !store.buyerGifts[b.buyerKey]?.giftGiven).length
);

const filteredBuyers = computed(() => {
  let list = eligibleBuyers.value;
  if (buyerGiftFilter.value === "pending") {
    list = list.filter((b) => !store.buyerGifts[b.buyerKey]?.giftGiven);
  } else if (buyerGiftFilter.value === "given") {
    list = list.filter((b) => !!store.buyerGifts[b.buyerKey]?.giftGiven);
  }

  if (buyerSearchQuery.value.trim()) {
    const q = buyerSearchQuery.value.trim().toLowerCase();
    list = list.filter(
      (b) =>
        b.buyerName.toLowerCase().includes(q) ||
        b.phone.toLowerCase().includes(q) ||
        b.instagramId.toLowerCase().includes(q) ||
        b.itemSummary.toLowerCase().includes(q)
    );
  }
  return list;
});

const toggleBuyerExpand = (key: string) => {
  expandedBuyerKey.value = expandedBuyerKey.value === key ? null : key;
};

const quickToggleGift = async (buyer: BuyerStatItem) => {
  const existing = store.buyerGifts[buyer.buyerKey];
  const nextGiven = !existing?.giftGiven;
  const todayStr = new Date().toISOString().slice(0, 10);

  await store.saveBuyerGift({
    buyerKey: buyer.buyerKey,
    buyerName: buyer.buyerName,
    phone: buyer.phone,
    instagramId: buyer.instagramId,
    giftGiven: nextGiven,
    giftName: existing?.giftName || "단골 감사 사은품",
    giftGivenAt: nextGiven ? (existing?.giftGivenAt || todayStr) : "",
    memo: existing?.memo || "",
  });
};

// 사은품 상세 설정 모달 상태
const isGiftModalOpen = ref(false);
const editingGiftForm = ref<BuyerGiftRecord>({
  buyerKey: "",
  buyerName: "",
  phone: "",
  instagramId: "",
  giftGiven: true,
  giftName: "단골 감사 사은품",
  giftGivenAt: "",
  memo: "",
});

const openGiftModal = (buyer: BuyerStatItem) => {
  const existing = store.buyerGifts[buyer.buyerKey];
  const todayStr = new Date().toISOString().slice(0, 10);
  editingGiftForm.value = {
    buyerKey: buyer.buyerKey,
    buyerName: buyer.buyerName,
    phone: buyer.phone,
    instagramId: buyer.instagramId,
    giftGiven: existing ? existing.giftGiven : true,
    giftName: existing?.giftName || "단골 감사 사은품",
    giftGivenAt: existing?.giftGivenAt || todayStr,
    memo: existing?.memo || "",
  };
  isGiftModalOpen.value = true;
};

const saveGiftModal = async () => {
  if (!editingGiftForm.value.buyerKey) return;
  await store.saveBuyerGift({ ...editingGiftForm.value });
  isGiftModalOpen.value = false;
};

// ==============================================================================
// 🎁 주문서 사은품 카탈로그 & 구매 수량별 증정 조건 관리 (등록/수정/삭제)
// ==============================================================================
const giftCatalogList = ref<GiftItem[]>([]);
const giftRulesList = ref<GiftRuleTier[]>([]);

watch(
  () => store.giftConfig,
  (newCfg) => {
    if (newCfg) {
      giftCatalogList.value = JSON.parse(JSON.stringify(newCfg.gifts || []));
      giftRulesList.value = JSON.parse(JSON.stringify(newCfg.rules || []));
    }
  },
  { immediate: true }
);

const isGiftCatalogModalOpen = ref(false);
const isGiftCatalogEditMode = ref(false);
const editingGiftItem = ref<GiftItem>({
  id: "",
  name: "",
  description: "",
  image: "",
  isActive: true,
});

const openAddGiftItemModal = () => {
  isGiftCatalogEditMode.value = false;
  editingGiftItem.value = {
    id: `gift-${Date.now()}`,
    name: "",
    description: "",
    image: "",
    isActive: true,
  };
  isGiftCatalogModalOpen.value = true;
};

const openEditGiftItemModal = (gift: GiftItem) => {
  isGiftCatalogEditMode.value = true;
  editingGiftItem.value = { ...gift };
  isGiftCatalogModalOpen.value = true;
};

const handleGiftImageUpload = (e: Event) => {
  const input = e.target as HTMLInputElement;
  if (!input.files || !input.files[0]) return;
  const file = input.files[0];
  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const maxSize = 360;
      let w = img.width;
      let h = img.height;
      if (w > h && w > maxSize) {
        h = (h * maxSize) / w;
        w = maxSize;
      } else if (h >= w && h > maxSize) {
        w = (w * maxSize) / h;
        h = maxSize;
      }
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, w, h);
        editingGiftItem.value.image = canvas.toDataURL("image/jpeg", 0.8);
      }
    };
    img.src = ev.target?.result as string;
  };
  reader.readAsDataURL(file);
};

const saveGiftItemModal = async () => {
  if (!editingGiftItem.value.name.trim()) {
    store.showAlert("사은품 이름을 입력해주세요.", { type: "warning", title: "입력 확인" });
    return;
  }
  const updatedGifts = [...giftCatalogList.value];
  if (isGiftCatalogEditMode.value) {
    const idx = updatedGifts.findIndex((g) => g.id === editingGiftItem.value.id);
    if (idx !== -1) {
      updatedGifts[idx] = { ...editingGiftItem.value, name: editingGiftItem.value.name.trim() };
    }
  } else {
    updatedGifts.push({ ...editingGiftItem.value, name: editingGiftItem.value.name.trim() });
  }
  await store.updateGiftConfig({ gifts: updatedGifts, rules: giftRulesList.value });
  isGiftCatalogModalOpen.value = false;
};

const toggleGiftItemActive = async (giftId: string) => {
  const updatedGifts = giftCatalogList.value.map((g) =>
    g.id === giftId ? { ...g, isActive: !g.isActive } : g
  );
  await store.updateGiftConfig({ gifts: updatedGifts, rules: giftRulesList.value });
};

const deleteGiftItem = (gift: GiftItem) => {
  store.showConfirm(`'${gift.name}' 사은품을 삭제하시겠습니까?`, {
    title: "사은품 삭제",
    type: "error",
    confirmText: "삭제",
    onConfirm: async () => {
      const updatedGifts = giftCatalogList.value.filter((g) => g.id !== gift.id);
      await store.updateGiftConfig({ gifts: updatedGifts, rules: giftRulesList.value });
    },
  });
};

const addGiftRuleRow = () => {
  const maxMin = giftRulesList.value.reduce((m, r) => Math.max(m, Number(r.minQty) || 0), 0);
  giftRulesList.value.push({
    id: `rule-${Date.now()}`,
    minQty: maxMin > 0 ? maxMin + 2 : 3,
    minAmount: 0,
    giftCount: 1,
    shippingDiscount: 0,
    choiceMode: "and",
  });
};

const applyRecommendedGiftRules = async () => {
  giftRulesList.value = [
    {
      id: "rule-3",
      minQty: 3,
      minAmount: 30000,
      giftCount: 1,
      shippingDiscount: 2000,
      choiceMode: "or",
    },
    {
      id: "rule-5",
      minQty: 5,
      minAmount: 50000,
      giftCount: 1,
      shippingDiscount: 4000,
      choiceMode: "and",
    },
  ];
  await store.updateGiftConfig({ gifts: giftCatalogList.value, rules: giftRulesList.value });
};

const removeGiftRuleRow = (idx: number) => {
  giftRulesList.value.splice(idx, 1);
};

const saveGiftRules = async () => {
  for (const r of giftRulesList.value) {
    const hasCond = (Number(r.minQty) || 0) >= 1 || (Number(r.minAmount) || 0) >= 1000;
    const hasBenefit = (Number(r.giftCount) || 0) >= 1 || (Number(r.shippingDiscount) || 0) >= 100;
    if (!hasCond || !hasBenefit) {
      store.showAlert("구매 조건(수량 또는 금액)과 혜택(사은품 또는 배송비 할인)을 올바르게 입력해 주세요.", { type: "warning", title: "조건 확인" });
      return;
    }
  }
  await store.updateGiftConfig({ gifts: giftCatalogList.value, rules: giftRulesList.value });
};

// 📢 공지 & 주문안내 관리 폼 상태 (이미지 2~5번)
const noticesForm = ref({
  noticeContent: "",
  shippingContent: "",
  cautionContent: "",
  washingContent: "",
  shopIntro: "",
  instagramId: "",
  makingPeriod: "",
  courierInfo: "",
});

// 🚚 주문서 배송 방식 목록 관리 상태
const shippingList = ref<ShippingOptionItem[]>([]);
const isSavingShipping = ref(false);

const syncShippingList = () => {
  shippingList.value = JSON.parse(JSON.stringify(store.shippingOptions));
};

const syncNoticesForm = () => {
  noticesForm.value = {
    noticeContent: store.siteNotices.noticeContent,
    shippingContent: store.siteNotices.shippingContent,
    cautionContent: store.siteNotices.cautionContent,
    washingContent: store.siteNotices.washingContent,
    shopIntro: store.siteNotices.shopIntro,
    instagramId: store.siteNotices.instagramId,
    makingPeriod: store.siteNotices.makingPeriod,
    courierInfo: store.siteNotices.courierInfo,
  };
};

watch(
  () => store.siteNotices,
  () => {
    syncNoticesForm();
  },
  { deep: true }
);

// 🔔 사용자 홈페이지 공지 팝업 알림창 관리 상태
const popupForm = ref({
  enabled: false,
  badge: "📢 공지사항",
  title: "",
  content: "",
  buttonText: "",
  buttonLink: "/order",
});
const isSavingPopup = ref(false);
const isPopupEditorOpen = ref(false);

const syncPopupForm = () => {
  const p = store.homepagePopup;
  popupForm.value = {
    enabled: Boolean(p?.enabled),
    badge: p?.badge || "📢 공지사항",
    title: p?.title || "",
    content: p?.content || "",
    buttonText: p?.buttonText || "",
    buttonLink: p?.buttonLink || "/order",
  };
};

watch(
  () => store.homepagePopup,
  () => {
    syncPopupForm();
  },
  { deep: true, immediate: true }
);

const handleTogglePopup = async () => {
  await store.updateHomepagePopup({
    enabled: popupForm.value.enabled,
    badge: popupForm.value.badge.trim() || "📢 공지사항",
    title: popupForm.value.title.trim(),
    content: popupForm.value.content.trim(),
    buttonText: popupForm.value.buttonText.trim(),
    buttonLink: popupForm.value.buttonLink.trim() || "/order",
  });
};

const handleSavePopup = async () => {
  if (isSavingPopup.value) return;
  isSavingPopup.value = true;
  try {
    await store.updateHomepagePopup({
      enabled: popupForm.value.enabled,
      badge: popupForm.value.badge.trim() || "📢 공지사항",
      title: popupForm.value.title.trim(),
      content: popupForm.value.content.trim(),
      buttonText: popupForm.value.buttonText.trim(),
      buttonLink: popupForm.value.buttonLink.trim() || "/order",
    });
  } finally {
    isSavingPopup.value = false;
  }
};

// 마운트 시 최초 배송 목록 동기화
onMounted(() => {
  syncShippingList();
});

// 새 배송 방식 추가
const addShippingOptionItem = () => {
  shippingList.value.push({
    id: `ship_${Date.now()}`,
    name: "새 배송방식",
    cost: 3000,
    desc: "배송 방식 상세 설명",
  });
  store.showToast("새 배송 방식 슬롯이 추가되었습니다. 내용을 입력 후 저장해주세요! 🚚");
};

// 배송 방식 항목 삭제
const removeShippingOptionItem = (idx: number) => {
  if (shippingList.value.length <= 1) {
    store.showAlert("주문서에는 최소 1개 이상의 배송 방식이 필요합니다.", {
      type: "warning",
      title: "삭제 불가",
    });
    return;
  }
  const removed = shippingList.value.splice(idx, 1);
  store.showToast(`'${removed[0]?.name || "배송방식"}' 항목이 삭제되었습니다.`);
};

// 기본 배송 방식 복원
const handleResetShipping = async () => {
  await store.resetShippingOptionsToDefault();
  syncShippingList();
};

// 🚚 배송 방식 단독 즉시 저장
const handleSaveShipping = async () => {
  if (shippingList.value.length === 0) {
    store.showAlert("최소 1개 이상의 배송 방식이 필요합니다.", { type: "warning" });
    return;
  }
  isSavingShipping.value = true;
  await store.updateShippingOptions(shippingList.value);
  isSavingShipping.value = false;
  store.showAlert("🚚 배송 방식 및 배송비 설정이 성공적으로 저장되었습니다!\n모든 방문자의 주문서에 실시간 반영됩니다.", {
    title: "배송 설정 저장 완료",
    type: "success",
  });
};

// 공지 & 주문안내 및 배송 방식 저장 핸들러
const saveSiteNotices = async () => {
  await store.updateSiteNotices({
    noticeContent: noticesForm.value.noticeContent.trim(),
    shippingContent: noticesForm.value.shippingContent.trim(),
    cautionContent: noticesForm.value.cautionContent.trim(),
    washingContent: noticesForm.value.washingContent.trim(),
    shopIntro: noticesForm.value.shopIntro.trim(),
    instagramId: noticesForm.value.instagramId.trim(),
    makingPeriod: noticesForm.value.makingPeriod.trim(),
    courierInfo: noticesForm.value.courierInfo.trim(),
  });

  if (shippingList.value.length > 0) {
    await store.updateShippingOptions(shippingList.value);
  }

  store.showAlert("📢 공지사항 및 주문 배송 방식 설정이 안전하게 저장되었습니다!\n클라우드 데이터베이스 및 주문서 페이지에 즉시 실시간 반영되었습니다. ✨", {
    title: "공지 & 배송방식 저장 완료",
    type: "success",
  });
};

// 기본 공지 문구 복원
const handleResetNotices = async () => {
  await store.resetSiteNoticesToDefault();
  syncNoticesForm();
};

// 관리자 메뉴/탭 선택 시 해당 콘텐츠 영역으로 부드럽게 자동 스크롤 이동
const scrollToContent = () => {
  if (typeof window === "undefined") return;
  nextTick(() => {
    const el = document.getElementById("admin-content-panel");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
};

watch(
  () => store.adminActiveTab,
  () => {
    scrollToContent();
  }
);

watch(
  () => store.adminScrollTrigger,
  () => {
    scrollToContent();
  }
);

// 주문 필터
const orderStatusFilter = ref<string>("all");
const orderSearchQuery = ref<string>("");

// 환불 필터
const refundStatusFilter = ref<string>("all");

// 문의 필터
const inquiryStatusFilter = ref<string>("all");

// 운송장 번호 입력 임시 상태
const trackingInputs = ref<Record<string, string>>({});

// 관리자 답변/메모 임시 상태
const replyInputs = ref<Record<string, string>>({});

// 계좌 & 알림 설정 폼
const settingsForm = ref({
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
  // 시즌 테마
  christmasSnowEnabled: true,
  // 공식 계좌
  bankName: "카카오뱅크",
  accountNumber: "",
  accountHolder: "",
});

// 🔐 관리자 비밀번호 변경 폼
const pwForm = ref({
  currentPassword: "",
  newPassword: "",
  newPasswordConfirm: "",
  showPassword: false,
});

onMounted(async () => {
  store.loadFromLocalStorage();
  if (!store.isAdminLoggedIn) {
    router.push("/admin/login");
    return;
  }

  // 관리자 전용 최신 데이터(주문서, 환불, 문의 등) 동기화
  await store.fetchAdminDataFromSupabase();

  // 기존 설정값 폼에 주입
  settingsForm.value = {
    soundAlertEnabled: store.settings.soundAlertEnabled ?? true,
    browserNotificationEnabled: store.settings.browserNotificationEnabled ?? true,
    kakaoAlertEnabled: store.settings.kakaoAlertEnabled ?? true,
    kakaoAccessToken: store.settings.kakaoAccessToken || "",
    kakaoJsKey: store.settings.kakaoJsKey || "",
    kakaoNotifyOrder: store.settings.kakaoNotifyOrder ?? true,
    kakaoNotifyRefund: store.settings.kakaoNotifyRefund ?? true,
    kakaoNotifyReview: store.settings.kakaoNotifyReview ?? true,
    kakaoNotifyInquiry: store.settings.kakaoNotifyInquiry ?? true,
    christmasSnowEnabled: store.settings.christmasSnowEnabled ?? true,
    bankName: store.settings.bankName || "카카오뱅크",
    accountNumber: store.settings.accountNumber || "3333-12-8924018",
    accountHolder: store.settings.accountHolder || "전혜빈",
  };

  // 운송장 번호 초깃값 세팅
  store.orders.forEach((o) => {
    if (o.trackingNumber) {
      trackingInputs.value[o.id] = o.trackingNumber;
    }
  });

  // 문의 메모 초깃값 세팅
  store.inquiries.forEach((inq) => {
    if (inq.adminReply) {
      replyInputs.value[inq.id] = inq.adminReply;
    }
  });

  // 📢 공지 & 주문안내 문구 폼 주입
  syncNoticesForm();
});

watch(
  () => store.settings,
  () => {
    settingsForm.value = {
      soundAlertEnabled: store.settings.soundAlertEnabled ?? true,
      browserNotificationEnabled: store.settings.browserNotificationEnabled ?? true,
      kakaoAlertEnabled: store.settings.kakaoAlertEnabled ?? true,
      kakaoAccessToken: store.settings.kakaoAccessToken || "",
      kakaoJsKey: store.settings.kakaoJsKey || "",
      kakaoNotifyOrder: store.settings.kakaoNotifyOrder ?? true,
      kakaoNotifyRefund: store.settings.kakaoNotifyRefund ?? true,
      kakaoNotifyReview: store.settings.kakaoNotifyReview ?? true,
      kakaoNotifyInquiry: store.settings.kakaoNotifyInquiry ?? true,
      christmasSnowEnabled: store.settings.christmasSnowEnabled ?? true,
      bankName: store.settings.bankName || "카카오뱅크",
      accountNumber: store.settings.accountNumber || "3333-12-8924018",
      accountHolder: store.settings.accountHolder || "전혜빈",
    };
  },
  { deep: true }
);

// 주문 필터링
const filteredOrders = computed(() => {
  return store.orders.filter((order) => {
    if (orderStatusFilter.value !== "all" && order.status !== orderStatusFilter.value) {
      return false;
    }
    const q = orderSearchQuery.value.trim().toLowerCase();
    if (!q) return true;
    return (
      order.id.toLowerCase().includes(q) ||
      order.buyerName.toLowerCase().includes(q) ||
      order.instagramId.toLowerCase().includes(q) ||
      order.phone.includes(q) ||
      order.address.toLowerCase().includes(q)
    );
  });
});

// 📄 주문서 페이지네이션 & 카드 접기/펼치기 상태
const orderPageSize = ref<number>(10);
const orderCurrentPage = ref<number>(1);
const expandedOrderIds = ref<Record<string, boolean>>({});

const orderTotalPages = computed(() => {
  return Math.max(1, Math.ceil(filteredOrders.value.length / orderPageSize.value));
});

const paginatedOrders = computed(() => {
  const safePage = Math.min(orderCurrentPage.value, orderTotalPages.value);
  const start = (safePage - 1) * orderPageSize.value;
  return filteredOrders.value.slice(start, start + orderPageSize.value);
});

const orderRangeLabel = computed(() => {
  const total = filteredOrders.value.length;
  if (total === 0) return "0건";
  const safePage = Math.min(orderCurrentPage.value, orderTotalPages.value);
  const start = (safePage - 1) * orderPageSize.value + 1;
  const end = Math.min(total, safePage * orderPageSize.value);
  return `총 ${total}건 (${start}~${end}번)`;
});

const orderVisiblePages = computed(() => {
  const total = orderTotalPages.value;
  const cur = Math.min(orderCurrentPage.value, total);
  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: (number | "...")[] = [1];
  if (cur > 3) pages.push("...");
  const start = Math.max(2, cur - 1);
  const end = Math.min(total - 1, cur + 1);
  for (let p = start; p <= end; p++) pages.push(p);
  if (cur < total - 2) pages.push("...");
  pages.push(total);
  return pages;
});

watch([orderStatusFilter, orderSearchQuery, orderPageSize], () => {
  orderCurrentPage.value = 1;
});

watch(orderTotalPages, (total) => {
  if (orderCurrentPage.value > total) {
    orderCurrentPage.value = total;
  }
});

const isOrderExpanded = (orderId: string): boolean => {
  return Boolean(expandedOrderIds.value[orderId]);
};

const toggleOrderExpand = (orderId: string) => {
  expandedOrderIds.value = {
    ...expandedOrderIds.value,
    [orderId]: !expandedOrderIds.value[orderId],
  };
};

const isAllCurrentPageExpanded = computed(() => {
  if (paginatedOrders.value.length === 0) return false;
  return paginatedOrders.value.every((o) => Boolean(expandedOrderIds.value[o.id]));
});

const toggleAllCurrentPageOrders = () => {
  const nextState = !isAllCurrentPageExpanded.value;
  const nextMap = { ...expandedOrderIds.value };
  for (const o of paginatedOrders.value) {
    nextMap[o.id] = nextState;
  }
  expandedOrderIds.value = nextMap;
};

const goToOrderPage = (page: number) => {
  if (page < 1 || page > orderTotalPages.value) return;
  orderCurrentPage.value = page;
  if (typeof document !== "undefined") {
    const el = document.getElementById("orders-list-anchor");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
};

const getOrderItemsSummaryText = (order: Order): string => {
  if (!order.items || order.items.length === 0) return "상품 없음";
  const first = `${order.items[0].productName} ×${order.items[0].quantity}`;
  if (order.items.length === 1) return first;
  const totalQty = order.items.reduce((acc, it) => acc + (Number(it.quantity) || 1), 0);
  return `${first} 외 ${order.items.length - 1}종 (총 ${totalQty}개)`;
};

// 🧶 제작 중인 주문 및 상품별 수량 집계
const isMakingSummaryExpanded = ref(true);

watch(orderStatusFilter, (newVal) => {
  if (newVal === "making") {
    isMakingSummaryExpanded.value = true;
  }
});

const makingOrders = computed(() => {
  return store.orders.filter((order) => order.status === "making");
});

const parseProductAndOption = (item: { productName: string; selectedOption?: string; productId?: string }) => {
  let baseName = item.productName || "";
  let optionName = item.selectedOption || "";

  if (!optionName && baseName.includes("(") && baseName.endsWith(")")) {
    const match = baseName.match(/^(.*?)\s*\((.*?)\)$/);
    if (match) {
      baseName = match[1].trim();
      optionName = match[2].trim();
    }
  } else if (optionName && baseName.includes(`(${optionName})`)) {
    baseName = baseName.replace(`(${optionName})`, "").trim();
  }

  const matchedProd = store.products.find((p) => p.id === item.productId || p.name === baseName);
  if (matchedProd) {
    baseName = matchedProd.name;
  }

  const fullName = optionName ? `${baseName} (${optionName})` : baseName;
  return { baseName, optionName, fullName, matchedProd };
};

const makingProductsSummary = computed(() => {
  const groups: Record<
    string,
    {
      baseName: string;
      image: string;
      totalQuantity: number;
      variants: Record<
        string,
        {
          fullName: string;
          optionName: string;
          quantity: number;
          orders: { orderId: string; buyerName: string; quantity: number }[];
        }
      >;
    }
  > = {};

  let grandTotalQuantity = 0;

  for (const order of makingOrders.value) {
    if (!order.items || !Array.isArray(order.items)) continue;
    for (const item of order.items) {
      const qty = Number(item.quantity) || 1;
      grandTotalQuantity += qty;

      const { baseName, optionName, fullName, matchedProd } = parseProductAndOption(item);
      const img = item.image || matchedProd?.image || (matchedProd?.images && matchedProd.images[0]) || "";

      if (!groups[baseName]) {
        groups[baseName] = {
          baseName,
          image: img,
          totalQuantity: 0,
          variants: {},
        };
      }

      groups[baseName].totalQuantity += qty;
      if (!groups[baseName].image && img) {
        groups[baseName].image = img;
      }

      const varKey = optionName || "__default__";
      if (!groups[baseName].variants[varKey]) {
        groups[baseName].variants[varKey] = {
          fullName,
          optionName,
          quantity: 0,
          orders: [],
        };
      }

      groups[baseName].variants[varKey].quantity += qty;
      groups[baseName].variants[varKey].orders.push({
        orderId: order.id,
        buyerName: order.buyerName,
        quantity: qty,
      });
    }
  }

  const groupList = Object.values(groups)
    .map((g) => ({
      ...g,
      variantsList: Object.values(g.variants).sort((a, b) => b.quantity - a.quantity),
    }))
    .sort((a, b) => b.totalQuantity - a.totalQuantity);

  return {
    totalQuantity: grandTotalQuantity,
    orderCount: makingOrders.value.length,
    groups: groupList,
  };
});

const getUniqueOrders = (variantsList: any[]) => {
  const map: Record<string, { orderId: string; buyerName: string; quantity: number }> = {};
  for (const v of variantsList) {
    for (const ord of v.orders) {
      if (!map[ord.orderId]) {
        map[ord.orderId] = { orderId: ord.orderId, buyerName: ord.buyerName, quantity: 0 };
      }
      map[ord.orderId].quantity += ord.quantity;
    }
  }
  return Object.values(map);
};

const copyMakingList = () => {
  if (makingProductsSummary.value.totalQuantity === 0) {
    store.showToast("제작 중인 상품이 없습니다.", "info");
    return;
  }
  let text = `🧶 [먼작콩 뜨개공방 - 제작 대기 현황]\n총 ${makingProductsSummary.value.totalQuantity}개 (주문 ${makingProductsSummary.value.orderCount}건)\n\n`;
  for (const group of makingProductsSummary.value.groups) {
    text += `📦 ${group.baseName} (총 ${group.totalQuantity}개)\n`;
    for (const v of group.variantsList) {
      if (v.optionName) {
        text += `  └ ${v.optionName}: ${v.quantity}개\n`;
      } else {
        text += `  └ 기본: ${v.quantity}개\n`;
      }
    }
  }
  if (typeof navigator !== "undefined" && navigator.clipboard) {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        store.showToast("📋 제작할 상품 목록이 클립보드에 복사되었습니다!", "success");
      })
      .catch(() => {
        store.showToast("복사에 실패했습니다.", "error");
      });
  }
};

const jumpToOrder = (orderId: string) => {
  orderSearchQuery.value = orderId;
  orderCurrentPage.value = 1;
  expandedOrderIds.value = {
    ...expandedOrderIds.value,
    [orderId]: true,
  };
  if (typeof document !== "undefined") {
    const el = document.getElementById(`order-card-${orderId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }
};

// 환불 필터링
const filteredRefunds = computed(() => {
  return store.refunds.filter((ref) => {
    if (refundStatusFilter.value !== "all" && ref.status !== refundStatusFilter.value) {
      return false;
    }
    return true;
  });
});

// 문의 필터링
const filteredInquiries = computed(() => {
  return store.inquiries.filter((inq) => {
    if (inquiryStatusFilter.value !== "all" && inq.status !== inquiryStatusFilter.value) {
      return false;
    }
    return true;
  });
});

// 주문 상태 변경
const changeOrderStatus = (orderId: string, newStatus: OrderItem["status"]) => {
  const tracking = trackingInputs.value[orderId] || undefined;
  store.updateOrderStatus(orderId, newStatus, tracking);
  store.showToast(`주문 상태가 '${store.getStatusLabel(newStatus)}'(으)로 변경되었습니다.`, "success");
};

// 운송장 번호 저장
const saveTrackingNumber = (orderId: string) => {
  const tracking = trackingInputs.value[orderId]?.trim() || "";
  store.updateOrderStatus(orderId, "shipping", tracking, `운송장 등록 완료: ${tracking}`);
  store.showToast(`운송장번호(${tracking})가 저장되고 배송 중으로 전환되었습니다.`, "success");
};

// 주소 복사
const copyText = (text: string, label: string) => {
  if (typeof navigator !== "undefined" && navigator.clipboard) {
    navigator.clipboard.writeText(text);
    store.showToast(`${label}이(가) 복사되었습니다: ${text}`, "success");
  }
};

// 환불 처리
const handleRefundAction = (refundId: string, status: RefundItem["status"]) => {
  store.updateRefundStatus(refundId, status);
  store.showToast(`환불 요청이 '${status === "completed" ? "환불 완료" : "반려"}' 처리되었습니다.`, "success");
};

// 문의 상태 토글 & 메모 저장
const saveInquiryReply = (inquiryId: string) => {
  const reply = replyInputs.value[inquiryId] || "";
  store.updateInquiryStatus(inquiryId, reply ? "answered" : "read", reply);
  store.showToast("답변 및 처리 메모가 저장되었습니다. ✨", "success");
};

// 카카오톡 테스트 알림 전송
const isTestingKakao = ref(false);
const testKakaoTalk = async () => {
  if (!settingsForm.value.kakaoAccessToken.trim()) {
    store.showAlert("카카오 액세스 토큰을 먼저 입력하거나 '카카오 로그인으로 연동'을 진행해 주세요!", {
      title: "카카오 연동 필요",
      type: "warning",
    });
    return;
  }
  isTestingKakao.value = true;
  store.updateAdminSettings({
    kakaoAlertEnabled: true,
    kakaoAccessToken: settingsForm.value.kakaoAccessToken.trim(),
  });

  const res = await store.sendKakaoTalkMessage(
    "🔔 [뜨개공방 카카오톡 테스트 알림]\n\n관리자 카카오톡 실시간 연동이 정상 작동합니다! 💛\n새 주문, 환불 요청, 새 리뷰, 고객 문의가 접수되면 이 채팅방으로 즉시 카톡 알림이 도착합니다."
  );

  isTestingKakao.value = false;
  if (res.success) {
    store.showAlert("🎉 관리자 카카오톡('나와의 채팅')으로 테스트 알림이 발송되었습니다! 카카오톡 앱을 확인해보세요.", {
      title: "카톡 알림 발송 성공",
      type: "success",
    });
  } else {
    store.showAlert(`카카오톡 발송 실패:\n${res.reason}\n\n* 토큰 유효기간 또는 '카카오톡 메시지 전송(talk_message)' 권한 설정을 확인해주세요.`, {
      title: "카톡 발송 실패",
      type: "error",
    });
  }
};

// 카카오 SDK 로그인 연동
const loginWithKakaoSdk = () => {
  const kakao = typeof window !== "undefined" ? (window as any).Kakao : null;
  if (!kakao) {
    store.showAlert("카카오 SDK 로딩 중입니다. 잠시 후 다시 시도해 주세요.", { type: "warning" });
    return;
  }

  // 사용자가 입력한 JavaScript 키 확인
  let appKey = settingsForm.value.kakaoJsKey?.trim();

  // 토큰 칸에 32자리 앱 키(예: 767966...)를 넣으셨다면 자동으로 JavaScript 키로 활용
  if (!appKey && settingsForm.value.kakaoAccessToken?.trim().length === 32) {
    appKey = settingsForm.value.kakaoAccessToken.trim();
    settingsForm.value.kakaoJsKey = appKey;
  }

  if (!appKey) {
    store.showAlert("카카오 개발자센터의 'JavaScript 키'를 먼저 입력해주세요!\n\n확인 경로: 카카오 개발자센터(developers.kakao.com) ➔ 내 애플리케이션 ➔ 앱 키 ➔ JavaScript 키 (32자리)", {
      title: "JavaScript 키 입력 필요",
      type: "warning",
    });
    return;
  }

  try {
    if (kakao.isInitialized && kakao.isInitialized()) {
      if (typeof kakao.cleanup === "function") {
        kakao.cleanup();
      }
      kakao.init(appKey);
    } else {
      kakao.init(appKey);
    }
  } catch (e) {
    console.warn("Kakao init warning:", e);
  }

  if (typeof kakao.Auth?.login === "function") {
    kakao.Auth.login({
      scope: "talk_message",
      throughTalk: false, // 💡 중요: PC/Mac 모바일 시뮬레이터에서 카카오톡 앱 intent 호출 방지 및 웹 팝업 강제
      success: function (authObj: any) {
        if (authObj.access_token) {
          settingsForm.value.kakaoAccessToken = authObj.access_token;
          store.updateAdminSettings({
            kakaoJsKey: appKey,
            kakaoAccessToken: authObj.access_token,
            kakaoAlertEnabled: true,
          });
          store.showAlert("💛 카카오톡 로그인이 성공적으로 완료되었습니다!\n이제 '내 카톡으로 테스트 알림 보내기'를 눌러 확인해보세요.", {
            title: "카카오 로그인 완료",
            type: "success",
          });
        }
      },
      fail: function (err: any) {
        let errorMsg = err?.error_description || JSON.stringify(err);
        const currentOrigin = typeof window !== "undefined" ? window.location.origin : "https://meonjakong.netlify.app";
        if (
          errorMsg.includes("client_id") ||
          errorMsg.includes("KOE001") ||
          errorMsg.includes("KOE101") ||
          errorMsg.includes("KOE006") ||
          errorMsg.includes("Javascript env validation failed") ||
          errorMsg.includes("misconfigured")
        ) {
          errorMsg = `카카오 개발자센터에 현재 사이트 주소가 등록되지 않았거나 키가 다릅니다.\n\n카카오 개발자센터(developers.kakao.com)에서 아래 3가지를 확인해주세요:\n\n1. [플랫폼] ➔ [Web] ➔ 사이트 도메인에 아래 주소 추가:\n   ${currentOrigin}\n   http://localhost:3000\n\n2. [카카오 로그인] 메뉴 ➔ 활성화 설정이 'ON'인지 확인\n\n3. [앱 키]에서 'REST API 키'가 아닌 'JavaScript 키(32자리)'를 복사했는지 확인`;
        }
        store.showAlert(errorMsg, {
          title: "카카오 로그인 오류",
          type: "error",
        });
      },
    });
  } else if (typeof kakao.Auth?.authorize === "function") {
    kakao.Auth.authorize({
      redirectUri: window.location.href.split("#")[0].split("?")[0],
      scope: "talk_message",
    });
  } else {
    store.showAlert("카카오 인증 모듈이 준비 중입니다. 잠시 후 다시 시도해 주세요.", {
      type: "warning",
      title: "알림",
    });
  }
};

// 알림음 및 진동 테스트
const testNotificationSound = () => {
  store.playChimeSound();
  store.triggerVibration();
  store.showToast("🔔 띵동! 크리스탈 차임벨과 진동이 울렸습니다.", "info");
};

// ❄️ 크리스마스 눈 효과 즉시 토글
const handleToggleChristmasSnow = async () => {
  const nextVal = settingsForm.value.christmasSnowEnabled;
  await store.updateAdminSettings({ christmasSnowEnabled: nextVal });
  store.showToast(
    nextVal
      ? "❄️ 사용자 화면에 크리스마스 눈 내리는 효과가 켜졌습니다!"
      : "크리스마스 눈 내리는 효과가 꺼졌습니다."
  );
};

// 계좌 및 알림 설정 저장
const saveSettings = async () => {
  const payload: any = {
    soundAlertEnabled: settingsForm.value.soundAlertEnabled,
    browserNotificationEnabled: settingsForm.value.browserNotificationEnabled,
    kakaoAlertEnabled: settingsForm.value.kakaoAlertEnabled,
    kakaoAccessToken: settingsForm.value.kakaoAccessToken.trim(),
    kakaoJsKey: settingsForm.value.kakaoJsKey.trim(),
    kakaoNotifyOrder: settingsForm.value.kakaoNotifyOrder,
    kakaoNotifyRefund: settingsForm.value.kakaoNotifyRefund,
    kakaoNotifyReview: settingsForm.value.kakaoNotifyReview,
    kakaoNotifyInquiry: settingsForm.value.kakaoNotifyInquiry,
    christmasSnowEnabled: settingsForm.value.christmasSnowEnabled,
    bankName: settingsForm.value.bankName.trim(),
    accountNumber: settingsForm.value.accountNumber.trim(),
    accountHolder: settingsForm.value.accountHolder.trim(),
  };

  await store.updateAdminSettings(payload);
  store.showAlert("카카오톡 알림 및 계좌 설정이 안전하게 저장되었습니다! 💾\n클라우드에 안전하게 동기화되었습니다.", {
    title: "설정 저장 완료",
    type: "success",
  });
};

// 🔐 관리자 비밀번호 변경
const handleChangePassword = async () => {
  if (!pwForm.value.currentPassword) {
    store.showAlert("현재 관리자 비밀번호를 입력해주세요.", {
      title: "비밀번호 변경 안내",
      type: "warning",
    });
    return;
  }

  if (!store.verifyAdminPassword(pwForm.value.currentPassword)) {
    store.showAlert("현재 비밀번호가 일치하지 않습니다. 다시 확인해주세요.", {
      title: "비밀번호 불일치",
      type: "warning",
    });
    return;
  }

  if (!pwForm.value.newPassword || pwForm.value.newPassword.trim().length < 4) {
    store.showAlert("새 비밀번호는 최소 4자 이상 입력해주세요.", {
      title: "비밀번호 자릿수 오류",
      type: "warning",
    });
    return;
  }

  if (pwForm.value.newPassword !== pwForm.value.newPasswordConfirm) {
    store.showAlert("새 비밀번호와 확인 입력이 일치하지 않습니다. 다시 확인해주세요.", {
      title: "비밀번호 확인 불일치",
      type: "warning",
    });
    return;
  }

  if (pwForm.value.newPassword === pwForm.value.currentPassword) {
    store.showAlert("기존 비밀번호와 동일합니다. 다른 새로운 비밀번호를 입력해주세요.", {
      title: "비밀번호 변경 안내",
      type: "warning",
    });
    return;
  }

  const success = await store.changeAdminPassword(pwForm.value.newPassword);
  if (success) {
    pwForm.value.currentPassword = "";
    pwForm.value.newPassword = "";
    pwForm.value.newPasswordConfirm = "";

    store.showAlert("관리자 비밀번호가 성공적으로 변경되었습니다! 🔐\n다음 로그인 시 변경된 새 비밀번호로 접속해주세요.", {
      title: "비밀번호 변경 완료",
      type: "success",
    });
  }
};

// 로그아웃
const handleLogout = () => {
  store.logoutAdmin();
  router.push("/admin/login");
};
</script>

<template>
  <div class="admin-dashboard-page">
    <div class="admin-container">
      <!-- 상단 헤더 바 -->
      <div class="admin-topbar">
        <div class="topbar-left">
          <span class="admin-badge">ADMIN CENTER</span>
          <h1 class="admin-title">뜨개옷 공방 관리자 대시보드</h1>
          <div class="live-monitor-pill">
            <span class="live-dot"></span>
            <span class="live-text">실시간 새 주문 감지 중 (자동 소리+진동 대기)</span>
          </div>
        </div>

        <div class="topbar-right">
          <!-- 🔔 실시간 알림 모달 열기 버튼 -->
          <button class="btn-open-notif-modal" @click="store.isNotificationModalOpen = true" title="실시간 알림 모달 열기">
            <i class="material-icons btn-bell-icon">notifications</i>
            <span class="btn-text">실시간 알림</span>
            <span v-if="store.unreadNotificationCount > 0" class="admin-notif-badge">
              {{ store.unreadNotificationCount }}
            </span>
          </button>

          <!-- 알림음 테스트 버튼 -->
          <button class="btn-test-sound" @click="testNotificationSound" title="주문 알림음 및 진동 테스트">
            <i class="material-icons">notifications_active</i>
            <span class="btn-text">소리·진동 테스트</span>
          </button>

          <!-- 공방 가계부 버튼 -->
          <nuxt-link to="/admin/ledger" class="btn-nav-ledger" title="수입, 지출 및 순수익 관리 가계부로 이동">
            <i class="material-icons">account_balance_wallet</i>
            <span class="btn-text">공방 가계부</span>
          </nuxt-link>

          <!-- 상점 이동 버튼 -->
          <nuxt-link to="/" class="btn-nav-site" title="구매자 상점 페이지로 이동">
            <i class="material-icons">storefront</i>
            <span class="btn-text">상점 둘러보기</span>
          </nuxt-link>

          <!-- 로그아웃 버튼 -->
          <button class="btn-logout" @click="handleLogout" title="관리자 로그아웃">
            <i class="material-icons">logout</i>
            <span class="btn-text">로그아웃</span>
          </button>
        </div>
      </div>

      <!-- 상단 KPI 지표 요약 카드 그리드 (클릭 시 해당 탭 & 상태로 즉시 필터 이동) -->
      <div class="kpi-grid">
        <div class="kpi-card" @click="currentTab = 'orders'; orderStatusFilter = 'all'" title="전체 주문 보기">
          <div class="kpi-icon bg-pink">🛍️</div>
          <div class="kpi-content">
            <span class="kpi-label">전체 주문</span>
            <span class="kpi-value font-mono">{{ store.orders.length }}건</span>
          </div>
        </div>

        <div class="kpi-card" @click="currentTab = 'orders'; orderStatusFilter = 'pending'" title="입금 대기 주문 필터">
          <div class="kpi-icon bg-amber">⏳</div>
          <div class="kpi-content">
            <span class="kpi-label">입금 대기</span>
            <span class="kpi-value font-mono text-amber">{{ store.pendingCount }}건</span>
          </div>
        </div>

        <div class="kpi-card" @click="currentTab = 'orders'; orderStatusFilter = 'making'" title="제작/준비 중 주문 필터">
          <div class="kpi-icon bg-blue">🧶</div>
          <div class="kpi-content">
            <span class="kpi-label">제작 / 준비 중</span>
            <span class="kpi-value font-mono text-blue">{{ store.paidCount + store.makingCount }}건</span>
          </div>
        </div>

        <div class="kpi-card" @click="currentTab = 'orders'; orderStatusFilter = 'shipping'" title="배송 중/완료 주문 필터">
          <div class="kpi-icon bg-purple">🚚</div>
          <div class="kpi-content">
            <span class="kpi-label">배송 중 / 완료</span>
            <span class="kpi-value font-mono text-purple">{{ store.shippingCount + store.completedCount }}건</span>
          </div>
        </div>

        <div class="kpi-card" :class="{ alert: store.pendingRefundsCount > 0 }" @click="currentTab = 'refunds'; refundStatusFilter = 'requested'" title="환불 요청 관리">
          <div class="kpi-icon bg-red">💸</div>
          <div class="kpi-content">
            <span class="kpi-label">환불 요청</span>
            <span class="kpi-value font-mono text-red">{{ store.pendingRefundsCount }}건</span>
          </div>
        </div>

        <div class="kpi-card" :class="{ alert: store.unreadInquiriesCount > 0 }" @click="currentTab = 'inquiries'; inquiryStatusFilter = 'unread'" title="고객 의견/문의 관리">
          <div class="kpi-icon bg-green">💌</div>
          <div class="kpi-content">
            <span class="kpi-label">신규 문의/의견</span>
            <span class="kpi-value font-mono text-green">{{ store.unreadInquiriesCount }}건</span>
          </div>
        </div>
      </div>

      <!-- 탭 네비게이션 -->
      <div id="admin-content-panel" class="admin-tabs">
        <button
          class="tab-btn"
          :class="{ active: currentTab === 'orders' }"
          @click="currentTab = 'orders'"
        >
          <i class="material-icons">receipt_long</i>
          <span>주문 관리</span>
          <span class="tab-badge">{{ store.orders.length }}</span>
        </button>

        <button
          class="tab-btn"
          :class="{ active: currentTab === 'products' }"
          @click="currentTab = 'products'"
        >
          <i class="material-icons">checkroom</i>
          <span>주문서 상품 관리</span>
          <span class="tab-badge">{{ store.products.length }}</span>
        </button>

        <!-- 📢 신규 메뉴: 공지 & 주문안내 관리 (2~5번 이미지) -->
        <button
          class="tab-btn"
          :class="{ active: currentTab === 'notices' }"
          @click="currentTab = 'notices'"
        >
          <i class="material-icons">campaign</i>
          <span>공지 & 주문안내</span>
          <span class="tab-badge">4건</span>
        </button>

        <button
          class="tab-btn"
          :class="{ active: currentTab === 'refunds' }"
          @click="currentTab = 'refunds'"
        >
          <i class="material-icons">published_with_changes</i>
          <span>환불 관리</span>
          <span v-if="store.pendingRefundsCount > 0" class="tab-badge bg-red">{{ store.pendingRefundsCount }}</span>
        </button>

        <button
          class="tab-btn"
          :class="{ active: currentTab === 'inquiries' }"
          @click="currentTab = 'inquiries'"
        >
          <i class="material-icons">support_agent</i>
          <span>고객 문의</span>
          <span v-if="store.unreadInquiriesCount > 0" class="tab-badge bg-green">{{ store.unreadInquiriesCount }}</span>
        </button>

        <button
          class="tab-btn"
          :class="{ active: currentTab === 'buyers' }"
          @click="currentTab = 'buyers'"
        >
          <i class="material-icons">card_giftcard</i>
          <span>구매자 통계·사은품</span>
          <span v-if="eligibleBuyersCount > 0" class="tab-badge bg-pink">{{ eligibleBuyersCount }}</span>
        </button>

        <button
          class="tab-btn"
          :class="{ active: currentTab === 'settings' }"
          @click="currentTab = 'settings'"
        >
          <i class="material-icons">tune</i>
          <span>알림 & 상점 설정</span>
        </button>

        <!-- 📊 신규: 공방 가계부 바로가기 탭 -->
        <nuxt-link
          to="/admin/ledger"
          class="tab-btn tab-btn-ledger"
          title="공방 가계부 및 순수익 관리 페이지로 이동"
        >
          <i class="material-icons">account_balance_wallet</i>
          <span>공방 가계부</span>
          <span class="tab-badge bg-green">NEW</span>
        </nuxt-link>
      </div>

      <!-- 탭 1: 구매 (주문) 관리 -->
      <div v-if="currentTab === 'orders'" class="tab-panel">
        <div class="panel-header">
          <!-- 필터 칩들 -->
          <div class="filter-chips">
            <button
              class="chip"
              :class="{ active: orderStatusFilter === 'all' }"
              @click="orderStatusFilter = 'all'"
            >
              전체 ({{ store.orders.length }})
            </button>
            <button
              class="chip"
              :class="{ active: orderStatusFilter === 'pending' }"
              @click="orderStatusFilter = 'pending'"
            >
              입금대기 ({{ store.pendingCount }})
            </button>
            <button
              class="chip"
              :class="{ active: orderStatusFilter === 'paid' }"
              @click="orderStatusFilter = 'paid'"
            >
              입금확인 ({{ store.paidCount }})
            </button>
            <button
              class="chip"
              :class="{ active: orderStatusFilter === 'making' }"
              @click="orderStatusFilter = 'making'"
            >
              제작중 ({{ store.makingCount }})
            </button>
            <button
              class="chip"
              :class="{ active: orderStatusFilter === 'shipping' }"
              @click="orderStatusFilter = 'shipping'"
            >
              배송중 ({{ store.shippingCount }})
            </button>
            <button
              class="chip"
              :class="{ active: orderStatusFilter === 'completed' }"
              @click="orderStatusFilter = 'completed'"
            >
              배송완료 ({{ store.completedCount }})
            </button>
            <button
              class="chip"
              :class="{ active: orderStatusFilter === 'cancelled' }"
              @click="orderStatusFilter = 'cancelled'"
            >
              취소/환불
            </button>
          </div>

          <!-- 검색창 -->
          <div class="search-box">
            <i class="material-icons">search</i>
            <input
              v-model="orderSearchQuery"
              type="text"
              placeholder="주문자명, 인스타ID, 연락처, 주문번호 검색"
              class="search-inp"
            />
          </div>
        </div>

        <!-- 🧶 제작 중 뜨개옷 상품별 수량 집계 위젯 -->
        <div v-if="store.makingCount > 0" class="making-summary-section">
          <div class="making-summary-header" @click="isMakingSummaryExpanded = !isMakingSummaryExpanded">
            <div class="making-header-left">
              <span class="making-summary-icon">🧶</span>
              <div class="making-title-wrap">
                <span class="making-summary-title">제작 중 뜨개옷 수량 집계</span>
                <span class="making-summary-badge font-mono">총 {{ makingProductsSummary.totalQuantity }}개 ({{ store.makingCount }}건)</span>
              </div>
            </div>
            <div class="making-header-actions" @click.stop>
              <button
                type="button"
                class="btn-copy-making-list"
                @click="copyMakingList"
                title="제작 목록 텍스트 복사"
              >
                <i class="material-icons">content_copy</i>
                <span>목록 복사</span>
              </button>
              <button
                type="button"
                class="btn-toggle-making"
                @click="isMakingSummaryExpanded = !isMakingSummaryExpanded"
                :title="isMakingSummaryExpanded ? '접기' : '펼치기'"
              >
                <i class="material-icons">{{ isMakingSummaryExpanded ? 'keyboard_arrow_up' : 'keyboard_arrow_down' }}</i>
              </button>
            </div>
          </div>

          <!-- 펼쳐진 상세 내용 -->
          <div v-if="isMakingSummaryExpanded" class="making-summary-content">
            <div v-if="makingProductsSummary.groups.length === 0" class="making-empty-notice">
              제작할 상품 정보가 없습니다.
            </div>
            <div v-else class="making-cards-grid">
              <div
                v-for="group in makingProductsSummary.groups"
                :key="group.baseName"
                class="making-prod-card"
              >
                <div class="making-card-top">
                  <img v-if="group.image" :src="group.image" :alt="group.baseName" class="making-prod-thumb" loading="lazy" decoding="async" />
                  <div v-else class="making-prod-thumb-placeholder">🧶</div>
                  <div class="making-prod-info">
                    <span class="making-prod-name">{{ group.baseName }}</span>
                    <span class="making-prod-total-badge font-mono">총 <strong>{{ group.totalQuantity }}</strong>개</span>
                  </div>
                </div>

                <!-- 세부 옵션별 수량 리스트 -->
                <div class="making-variants-list">
                  <div
                    v-for="v in group.variantsList"
                    :key="v.fullName"
                    class="making-variant-row"
                  >
                    <span class="variant-name">
                      <span class="variant-bullet">•</span>
                      {{ v.optionName || '기본 옵션' }}
                    </span>
                    <span class="variant-qty font-mono"><strong>{{ v.quantity }}</strong>개</span>
                  </div>
                </div>

                <!-- 포함된 주문 건 태그 -->
                <div class="making-orders-tags">
                  <span
                    v-for="(ord, idx) in getUniqueOrders(group.variantsList)"
                    :key="idx"
                    class="making-order-tag font-mono"
                    @click="jumpToOrder(ord.orderId)"
                    :title="`${ord.buyerName} 고객님 주문으로 이동`"
                  >
                    #{{ ord.orderId.replace('ORD-', '') }} ({{ ord.buyerName }} {{ ord.quantity }}개)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 주문 목록 -->
        <div v-if="filteredOrders.length === 0" class="empty-list-box">
          <span class="empty-icon">📦</span>
          <p class="empty-txt">해당 조건의 주문 내역이 없습니다.</p>
        </div>

        <template v-else>
          <!-- 📄 주문 목록 컨트롤 바 (개수 선택 & 전체 접기/펼치기) -->
          <div id="orders-list-anchor" class="orders-toolbar">
            <div class="orders-toolbar-left">
              <span class="orders-range-pill font-mono">{{ orderRangeLabel }}</span>
              <button
                type="button"
                class="btn-expand-all-orders"
                @click="toggleAllCurrentPageOrders"
              >
                <i class="material-icons">{{ isAllCurrentPageExpanded ? "unfold_less" : "unfold_more" }}</i>
                <span>{{ isAllCurrentPageExpanded ? "전체 접기" : "전체 펼치기" }}</span>
              </button>
            </div>
            <label class="orders-pagesize-wrap">
              <span class="pagesize-label">보기</span>
              <select v-model.number="orderPageSize" class="order-page-size-select">
                <option :value="5">5개</option>
                <option :value="10">10개</option>
                <option :value="15">15개</option>
                <option :value="20">20개</option>
                <option :value="30">30개</option>
                <option :value="50">50개</option>
              </select>
            </label>
          </div>

          <div class="orders-list">
            <div
              v-for="order in paginatedOrders"
              :key="order.id"
              :id="`order-card-${order.id}`"
              class="admin-order-card"
              :class="{ 'is-collapsed': !isOrderExpanded(order.id) }"
            >
              <!-- 상단 바 -->
              <div class="order-top">
                <div class="order-id-group" @click="toggleOrderExpand(order.id)" style="cursor: pointer;">
                  <span class="order-id-txt font-mono">{{ order.id }}</span>
                  <span class="order-time">{{ order.createdAt }}</span>
                </div>
                <div class="order-top-right">
                  <span class="status-pill" :style="{ backgroundColor: store.getStatusColor(order.status) }">
                    {{ store.getStatusLabel(order.status) }}
                  </span>
                  <button
                    type="button"
                    class="btn-order-edit-top"
                    @click="openOrderEditModal(order)"
                    title="주문서 및 맞춤 사진 수정"
                  >
                    <i class="material-icons">edit</i>
                    <span>주문서/사진 수정</span>
                  </button>
                  <button
                    type="button"
                    class="btn-order-del-top"
                    @click="handleDeleteOrder(order)"
                    title="주문서 영구 삭제"
                  >
                    <i class="material-icons">delete_outline</i>
                    <span>삭제</span>
                  </button>
                  <button
                    type="button"
                    class="btn-order-collapse"
                    @click="toggleOrderExpand(order.id)"
                    :title="isOrderExpanded(order.id) ? '주문서 접기' : '주문서 펼치기'"
                    :aria-expanded="isOrderExpanded(order.id)"
                  >
                    <i class="material-icons">{{ isOrderExpanded(order.id) ? "expand_less" : "expand_more" }}</i>
                  </button>
                </div>
              </div>

              <!-- 접혀 있을 때 한눈에 보는 요약 바 -->
              <div
                v-if="!isOrderExpanded(order.id)"
                class="order-compact-summary"
                @click="toggleOrderExpand(order.id)"
              >
                <div class="compact-buyer">
                  <span class="compact-name">👤 {{ order.buyerName }}</span>
                  <span v-if="order.instagramId" class="compact-insta">@{{ order.instagramId }}</span>
                </div>
                <div class="compact-items-row">
                  <span class="compact-items">{{ getOrderItemsSummaryText(order) }}</span>
                  <span class="compact-price font-mono">{{ (order.totalAmount || 0).toLocaleString() }}원</span>
                </div>
              </div>

              <template v-if="isOrderExpanded(order.id)">

            <!-- 맞춤제작 / 주문 첨부 사진 (등록되어 있을 때) -->
            <div v-if="order.customImage" class="order-attached-photo-banner">
              <div class="photo-banner-head">
                <span class="photo-banner-badge">📸 맞춤제작 / 주문 첨부 사진</span>
                <button
                  type="button"
                  class="btn-photo-quick-edit"
                  @click="openOrderEditModal(order)"
                  title="사진 수정하기"
                >
                  사진 변경
                </button>
              </div>
              <div class="photo-banner-body" @click="store.previewImageUrl = order.customImage">
                <img :src="order.customImage" alt="주문 첨부 사진" class="order-photo-img" loading="lazy" decoding="async" />
                <span class="photo-zoom-tag">🔍 클릭 시 원본 확대</span>
              </div>
            </div>

            <!-- 주문자 정보 그리드 -->
            <div class="order-grid">
              <!-- 고객 정보 -->
              <div class="info-sec">
                <h4 class="sec-title">👤 주문자 정보</h4>
                <div class="info-row">
                  <span class="lbl">성함</span>
                  <span class="val font-bold">{{ order.buyerName }}</span>
                </div>
                <div class="info-row">
                  <span class="lbl">인스타그램</span>
                  <a
                    :href="'https://instagram.com/' + order.instagramId"
                    target="_blank"
                    rel="noopener"
                    class="val text-pink font-bold insta-link"
                    title="인스타그램 방문"
                  >
                    @{{ order.instagramId }} ↗
                  </a>
                </div>
                <div class="info-row">
                  <span class="lbl">연락처</span>
                  <span class="val font-mono contact-val">
                    {{ order.phone }}
                    <a :href="'tel:' + order.phone" class="btn-mini-call" title="전화 걸기">📞 통화</a>
                  </span>
                </div>
                <div class="info-row">
                  <span class="lbl">입금자명</span>
                  <span class="val">{{ order.depositorName || order.buyerName }}</span>
                </div>
              </div>

              <!-- 배송 정보 -->
              <div class="info-sec">
                <h4 class="sec-title">🚚 배송 정보</h4>
                <div class="info-row">
                  <span class="lbl">배송방식</span>
                  <span class="val font-bold">{{ order.shippingType }} ({{ order.shippingCost.toLocaleString() }}원)</span>
                </div>
                <div class="info-row">
                  <span class="lbl">배송지</span>
                  <span class="val">
                    {{ order.address }}
                    <button class="btn-mini-copy" @click="copyText(order.address, '배송지 주소')">주소 복사</button>
                  </span>
                </div>
                <div class="info-row" v-if="order.selectedGifts && order.selectedGifts.length > 0">
                  <span class="lbl">선택 사은품</span>
                  <span class="val" style="color: #e11d48; font-weight: 800;">
                    🎁 {{ order.selectedGifts.map(g => `${g.giftName} × ${g.quantity}개`).join(', ') }}
                  </span>
                </div>
                <div class="info-row" v-if="order.memo">
                  <span class="lbl">요청메모</span>
                  <span class="val memo-val">{{ order.memo }}</span>
                </div>
                <div class="info-row admin-note-row" v-if="order.adminNotes">
                  <span class="lbl">관리자메모</span>
                  <span class="val admin-note-val">{{ order.adminNotes }}</span>
                </div>
              </div>

              <!-- 주문 상품 목록 -->
              <div class="info-sec items-sec">
                <h4 class="sec-title">🧶 주문 상품 구성</h4>
                <div class="items-grid">
                  <div v-for="item in order.items" :key="item.productId" class="order-item-badge">
                    <img :src="item.image" :alt="item.productName" class="item-img-mini" loading="lazy" decoding="async" />
                    <div class="item-meta">
                      <span class="item-title">{{ item.productName }}</span>
                      <span class="item-price-qty">{{ item.price.toLocaleString() }}원 × {{ item.quantity }}개</span>
                    </div>
                  </div>
                </div>
                <div class="total-bar">
                  <span>총 결제금액</span>
                  <span class="total-amt font-mono">{{ order.totalAmount.toLocaleString() }}원</span>
                </div>
              </div>
            </div>

            <!-- 운송장 번호 입력 & 하단 액션 버튼 -->
            <div class="order-bottom-bar">
              <div class="tracking-input-group">
                <label class="tracking-lbl">운송장 번호:</label>
                <input
                  v-model="trackingInputs[order.id]"
                  type="text"
                  placeholder="운송장 번호 입력"
                  class="tracking-inp font-mono"
                />
                <button class="btn-save-track" @click="saveTrackingNumber(order.id)">
                  저장 & 배송중 전환
                </button>
              </div>

              <!-- 빠른 상태 변경 버튼 그룹 -->
              <div class="status-btn-group">
                <button
                  v-if="order.status === 'pending'"
                  class="btn-status bg-blue"
                  @click="changeOrderStatus(order.id, 'paid')"
                >
                  ✓ 입금 확인
                </button>
                <button
                  v-if="['pending', 'paid'].includes(order.status)"
                  class="btn-status bg-pink"
                  @click="changeOrderStatus(order.id, 'making')"
                >
                  🧶 제작 시작
                </button>
                <button
                  v-if="['paid', 'making'].includes(order.status)"
                  class="btn-status bg-purple"
                  @click="changeOrderStatus(order.id, 'shipping')"
                >
                  🚚 배송 출발
                </button>
                <button
                  v-if="order.status === 'shipping'"
                  class="btn-status bg-green"
                  @click="changeOrderStatus(order.id, 'completed')"
                >
                  ✨ 배송 완료
                </button>
                <button
                  v-if="order.status !== 'cancelled'"
                  class="btn-status bg-gray"
                  @click="changeOrderStatus(order.id, 'cancelled')"
                >
                  주문 취소
                </button>
                <button
                  type="button"
                  class="btn-status bg-pink-light btn-order-edit"
                  @click="openOrderEditModal(order)"
                  title="주문서 상세 정보 및 맞춤 사진 수정"
                >
                  ✏️ 주문서/사진 수정
                </button>
                <button
                  type="button"
                  class="btn-status bg-red-light btn-order-del"
                  @click="handleDeleteOrder(order)"
                  title="주문서 영구 삭제"
                >
                  🗑️ 주문서 삭제
                </button>
              </div>
            </div>
              </template>
          </div>
        </div>

          <!-- 📄 주문서 페이지네이션 -->
          <div v-if="orderTotalPages > 1" class="orders-pagination">
            <button
              type="button"
              class="page-nav-btn"
              :disabled="orderCurrentPage <= 1"
              @click="goToOrderPage(orderCurrentPage - 1)"
            >
              ‹ 이전
            </button>

            <div class="page-numbers">
              <template v-for="(p, idx) in orderVisiblePages" :key="`${p}-${idx}`">
                <span v-if="p === '...'" class="page-ellipsis">…</span>
                <button
                  v-else
                  type="button"
                  class="page-num-btn font-mono"
                  :class="{ active: p === orderCurrentPage }"
                  @click="goToOrderPage(p)"
                >
                  {{ p }}
                </button>
              </template>
            </div>

            <button
              type="button"
              class="page-nav-btn"
              :disabled="orderCurrentPage >= orderTotalPages"
              @click="goToOrderPage(orderCurrentPage + 1)"
            >
              다음 ›
            </button>
          </div>
        </template>
      </div>

      <!-- 탭: 주문서 상품 (카탈로그) 관리 -->
      <div v-if="currentTab === 'products'" class="tab-panel">
        <div class="panel-header products-panel-header">
          <div class="panel-header-titles">
            <div class="prod-panel-title-wrap">
              <h3 class="panel-title">🧶 주문서 상품 (카탈로그) 목록 관리</h3>
              <span class="prod-summary-pill">
                노출 {{ store.activeProducts.length }}개 · 숨김 {{ store.products.length - store.activeProducts.length }}개
              </span>
            </div>
            <p class="panel-desc">
              홈페이지 카탈로그 및 주문서 페이지에 노출되는 뜨개옷 상품의 사진, 이름, 가격, 태그를 수정하거나 잠깐 숨김(비활성화) 처리할 수 있습니다.
            </p>
          </div>

          <div class="panel-header-actions">
            <button
              v-if="store.trashedProducts.length > 0"
              type="button"
              class="btn-trash-toggle"
              @click="isProductTrashOpen = !isProductTrashOpen"
              title="삭제 후 24시간 보관되는 휴지통 열기/닫기"
            >
              <i class="material-icons">delete_sweep</i>
              <span>휴지통 ({{ store.trashedProducts.length }})</span>
            </button>
            <button
              type="button"
              class="btn-reorder-toggle"
              :class="{ active: isProductReorderMode }"
              @click="isProductReorderMode ? cancelProductReorderMode() : enterProductReorderMode()"
              title="상품 진열 순서 변경"
            >
              <i class="material-icons">swap_vert</i>
              <span>{{ isProductReorderMode ? "순서 변경 중" : "순서 변경" }}</span>
            </button>
            <button
              type="button"
              class="btn-reset-prods"
              @click="handleResetProducts"
              title="운영 DB(Supabase)에 저장된 상품 목록 다시 불러오기"
            >
              <i class="material-icons">restart_alt</i>
              <span>DB 상품 복원</span>
            </button>
            <button
              type="button"
              class="btn-add-new-prod"
              @click="openAddProductModal"
              title="새 주문서 상품 추가"
            >
              <i class="material-icons">add</i>
              <span>새 상품 등록</span>
            </button>
          </div>
        </div>

        <!-- 🗑️ 삭제된 상품 휴지통 (24시간 보관 후 자동 영구 삭제) -->
        <div v-if="store.trashedProducts.length > 0 && isProductTrashOpen" class="product-trash-panel">
          <div class="trash-panel-head">
            <div class="trash-panel-title">
              <span>🗑️ 상품 휴지통 ({{ store.trashedProducts.length }}개)</span>
              <span class="trash-panel-sub">삭제 후 24시간(1일) 동안 보관되며, 시간이 지나면 자동으로 영구 삭제됩니다.</span>
            </div>
            <button type="button" class="btn-trash-close" @click="isProductTrashOpen = false">닫기</button>
          </div>
          <div class="trash-list">
            <div v-for="item in store.trashedProducts" :key="item.product.id" class="trash-item-card">
              <img
                :src="item.product.image"
                :alt="item.product.name"
                class="trash-item-thumb"
                loading="lazy"
                decoding="async"
              />
              <div class="trash-item-info">
                <div class="trash-item-name">{{ item.product.name }}</div>
                <div class="trash-item-meta">
                  <span class="font-mono">{{ (item.product.price || 0).toLocaleString() }}원</span>
                  <span class="trash-ttl">⏳ {{ formatTrashRemaining(item.expiresAt) }}</span>
                </div>
              </div>
              <div class="trash-item-actions">
                <button
                  type="button"
                  class="btn-trash-restore"
                  @click="handleRestoreTrashedProduct(item.product.id)"
                >
                  복원
                </button>
                <button
                  type="button"
                  class="btn-trash-perm-del"
                  @click="handlePermanentDeleteTrashedProduct(item.product.id, item.product.name)"
                >
                  영구 삭제
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- ↕️ 상품 진열 순서 변경 컨트롤 바 -->
        <div v-if="isProductReorderMode" class="reorder-mode-bar">
          <div class="reorder-bar-info">
            <span class="reorder-bar-title">↕️ 상품 진열 순서 변경</span>
            <span class="reorder-bar-desc">카드를 드래그하거나 ◀ / ▶ 버튼으로 순서를 정한 뒤 저장해 주세요.</span>
          </div>
          <div class="reorder-bar-actions">
            <button type="button" class="btn-reorder-newest" @click="sortDraftByNewest">
              🕒 최신순 정렬
            </button>
            <button type="button" class="btn-reorder-cancel" @click="cancelProductReorderMode">
              취소
            </button>
            <button
              type="button"
              class="btn-reorder-save"
              :disabled="isSavingProductOrder"
              @click="saveProductOrder"
            >
              {{ isSavingProductOrder ? "저장 중..." : "💾 순서 저장" }}
            </button>
          </div>
        </div>

        <!-- 상품 목록 그리드 (2번 이미지와 100% 일치하는 카드 레이아웃) -->
        <div class="admin-products-grid">
          <div
            v-for="(prod, prodIdx) in displayedAdminProducts"
            :key="prod.id"
            class="admin-prod-card"
            :class="{ 'is-hidden-prod': prod.isActive === false, 'is-reorder-card': isProductReorderMode }"
            :draggable="isProductReorderMode"
            @dragstart="onProductDragStart(prodIdx)"
            @dragover.prevent
            @drop="onProductDrop(prodIdx)"
          >
            <!-- 상품 썸네일 & 뱃지 -->
            <div class="prod-card-thumb-wrap" @click="!isProductReorderMode && openEditProductModal(prod)">
              <img :src="prod.image" :alt="prod.name" class="prod-card-thumb" loading="lazy" decoding="async" />
              <span v-if="isProductReorderMode" class="prod-order-badge font-mono">
                #{{ prodIdx + 1 }}
              </span>
              <span
                v-else
                class="prod-badge-tag"
                :style="{ backgroundColor: prod.badgeColor || '#ff4d6d' }"
              >
                {{ prod.tag }}
              </span>
              <span class="prod-photo-count-badge font-mono" title="등록된 사진 수">
                📸 {{ (prod.images && prod.images.length) || 1 }}장
              </span>
              <div v-if="prod.isActive === false" class="prod-hidden-overlay">
                <span>🙈 일시 숨김 (비활성)</span>
              </div>
              <span class="thumb-hover-hint">클릭 시 수정</span>
            </div>

            <!-- 상품 텍스트 정보 -->
            <div class="prod-card-content">
              <div class="prod-card-title-row">
                <div class="prod-name-status-row">
                  <h4 class="prod-card-name" @click="openEditProductModal(prod)">{{ prod.name }}</h4>
                  <span class="prod-vis-pill" :class="prod.isActive === false ? 'off' : 'on'">
                    {{ prod.isActive === false ? '숨김' : '노출 중' }}
                  </span>
                </div>
                <span class="prod-card-price font-mono font-bold">{{ prod.price.toLocaleString() }}원</span>
              </div>

              <p class="prod-card-desc">{{ prod.description }}</p>

              <!-- ↕️ 순서 변경 모드일 때 이동 버튼 표시 -->
              <div v-if="isProductReorderMode" class="prod-reorder-controls">
                <button
                  type="button"
                  class="btn-order-step"
                  :disabled="prodIdx === 0"
                  @click="moveProductInOrder(prodIdx, -1)"
                  title="앞으로 이동"
                >◀</button>
                <button
                  type="button"
                  class="btn-order-top"
                  :disabled="prodIdx === 0"
                  @click="moveProductToTop(prodIdx)"
                  title="맨 앞으로 이동"
                >맨앞</button>
                <button
                  type="button"
                  class="btn-order-step"
                  :disabled="prodIdx === displayedAdminProducts.length - 1"
                  @click="moveProductInOrder(prodIdx, 1)"
                  title="뒤로 이동"
                >▶</button>
              </div>

              <!-- 카드 액션 버튼들 -->
              <div class="prod-card-actions">
                <button
                  type="button"
                  class="btn-toggle-prod"
                  :class="prod.isActive === false ? 'is-off' : 'is-on'"
                  @click="handleToggleProductActive(prod.id)"
                  :title="prod.isActive === false ? '고객 화면에 다시 노출(활성화)하기' : '고객 화면에서 잠깐 숨김(비활성화) 처리하기'"
                >
                  <i class="material-icons">{{ prod.isActive === false ? 'visibility' : 'visibility_off' }}</i>
                  <span>{{ prod.isActive === false ? '활성화' : '숨김' }}</span>
                </button>
                <button
                  type="button"
                  class="btn-edit-prod"
                  @click="openEditProductModal(prod)"
                  title="상품 정보 및 사진 수정"
                >
                  <i class="material-icons">edit</i>
                  <span>수정</span>
                </button>
                <button
                  type="button"
                  class="btn-del-prod"
                  @click="handleDeleteProduct(prod.id)"
                  title="상품 삭제"
                >
                  <i class="material-icons">delete_outline</i>
                  <span>삭제</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 📢 탭: 공지 & 주문안내 문구 관리 (사용자 주문 2~5번 이미지 내용 수정) -->
      <div v-if="currentTab === 'notices'" class="tab-panel">
        <div class="panel-header notices-panel-header">
          <div class="panel-header-titles">
            <h3 class="panel-title">📢 공지 & 주문안내 문구 관리</h3>
            <p class="panel-desc">
              메인 홈페이지 공지사항, 주문서 상단 안내문(공지/배송/유의/세탁주의), 공식 입금 계좌, 공방 소개글을 관리자가 직접 수정하고 실시간으로 반영합니다.
            </p>
          </div>
        </div>

        <!-- 🔔 홈페이지 공지 팝업 알림창 설정 카드 (접기/펼치기 토글) -->
        <div
          class="notice-editor-card card-notice-pink popup-admin-card"
          :class="{ 'is-collapsed': !isPopupEditorOpen }"
        >
          <div class="popup-admin-header">
            <div
              class="popup-admin-title-wrap clickable"
              @click="isPopupEditorOpen = !isPopupEditorOpen"
            >
              <span class="editor-badge bg-badge-pink">팝업 알림</span>
              <div class="editor-header-meta">
                <h4 class="editor-title">🔔 홈페이지 공지 팝업 알림창 설정</h4>
                <span class="editor-hint">
                  {{
                    popupForm.enabled
                      ? `노출 중 · ${popupForm.title || "제목 없음"}`
                      : "꺼짐 · 홈페이지 첫 화면 공지 팝업 ('일주일 안보이기' 지원)"
                  }}
                </span>
              </div>
            </div>
            <div class="popup-header-controls">
              <div class="popup-toggle-wrap">
                <span class="popup-toggle-label" :class="{ on: popupForm.enabled }">
                  {{ popupForm.enabled ? "ON" : "OFF" }}
                </span>
                <label class="switch" title="공지 팝업 사용 ON/OFF">
                  <input
                    type="checkbox"
                    v-model="popupForm.enabled"
                    @change="handleTogglePopup"
                  />
                  <span class="slider"></span>
                </label>
              </div>
              <button
                type="button"
                class="btn-popup-collapse"
                @click="isPopupEditorOpen = !isPopupEditorOpen"
              >
                {{ isPopupEditorOpen ? "접기 ▲" : "설정 열기 ▼" }}
              </button>
            </div>
          </div>

          <div v-if="isPopupEditorOpen" class="popup-collapsible-body">
            <div class="popup-workspace">
            <!-- 왼쪽: 입력 폼 -->
            <div class="popup-form-col">
              <div class="popup-admin-grid">
                <div class="popup-field">
                  <div class="input-label-row">
                    <label class="popup-label">상단 뱃지</label>
                    <span class="edit-hint-pill">짧은 라벨</span>
                  </div>
                  <input
                    v-model="popupForm.badge"
                    type="text"
                    class="notice-input"
                    placeholder="예: 📢 공지사항"
                  />
                </div>
                <div class="popup-field">
                  <div class="input-label-row">
                    <label class="popup-label">팝업 제목</label>
                  </div>
                  <input
                    v-model="popupForm.title"
                    type="text"
                    class="notice-input"
                    placeholder="예: 12월 제작 및 배송 안내"
                  />
                </div>
              </div>

              <div class="popup-field">
                <div class="input-label-row">
                  <label class="popup-label">팝업 본문 내용 (줄바꿈 지원)</label>
                </div>
                <textarea
                  v-model="popupForm.content"
                  rows="4"
                  class="notice-textarea"
                  placeholder="홈페이지 방문 고객에게 띄울 공지 내용을 입력하세요."
                ></textarea>
              </div>

              <div class="popup-admin-grid">
                <div class="popup-field">
                  <div class="input-label-row">
                    <label class="popup-label">바로가기 버튼 문구</label>
                    <span class="edit-hint-pill">선택 · 비우면 미노출</span>
                  </div>
                  <input
                    v-model="popupForm.buttonText"
                    type="text"
                    class="notice-input"
                    placeholder="예: 주문하러 가기"
                  />
                </div>
                <div class="popup-field">
                  <div class="input-label-row">
                    <label class="popup-label">이동 경로</label>
                    <span class="edit-hint-pill">선택</span>
                  </div>
                  <input
                    v-model="popupForm.buttonLink"
                    type="text"
                    class="notice-input"
                    placeholder="예: /order"
                  />
                </div>
              </div>
            </div>

            <!-- 오른쪽: 고객 화면 실시간 미리보기 -->
            <div class="popup-preview-col">
              <div class="preview-caption">👀 고객 화면 미리보기</div>
              <div class="popup-mini-stage" :class="{ dimmed: !popupForm.enabled }">
                <div class="popup-mini-card">
                  <span class="popup-mini-x">✕</span>
                  <div class="popup-mini-badge">{{ popupForm.badge || "📢 공지사항" }}</div>
                  <div class="popup-mini-title">
                    {{ popupForm.title || "먼작콩 뜨개상점 안내" }}
                  </div>
                  <div class="popup-mini-body">
                    {{ popupForm.content || "공지 내용을 입력하면 여기에 미리보기가 표시됩니다." }}
                  </div>
                  <div
                    v-if="popupForm.buttonText && popupForm.buttonText.trim()"
                    class="popup-mini-cta"
                  >
                    {{ popupForm.buttonText }}
                  </div>
                  <div class="popup-mini-footer">
                    <span>일주일 동안 보지 않기</span>
                    <span class="mini-close-txt">닫기</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="popup-admin-actions">
            <span class="popup-status-pill" :class="{ active: popupForm.enabled }">
              {{ popupForm.enabled ? "✅ 현재 홈페이지에 팝업 노출 중" : "⏸️ 현재 팝업 꺼짐 (저장만 가능)" }}
            </span>
            <button
              type="button"
              class="btn-save-popup"
              :disabled="isSavingPopup"
              @click="handleSavePopup"
            >
              {{ isSavingPopup ? "저장 중..." : "💾 공지 팝업 설정 저장" }}
            </button>
          </div>
          </div>
        </div>

        <div class="notices-form-grid">
          <!-- 1. 📢 공지사항 (2번 & 5번 이미지 Notice) -->
          <div class="notice-editor-card card-notice-pink">
            <div class="editor-card-header">
              <span class="editor-badge bg-badge-pink">공지사항</span>
              <div class="editor-header-meta">
                <h4 class="editor-title">📢 공지사항 (Notice)</h4>
                <span class="editor-hint">홈페이지 및 주문서 최상단에 노출되는 제작기간 및 환불 정책</span>
              </div>
            </div>
            <div class="editor-body">
              <textarea
                v-model="noticesForm.noticeContent"
                rows="4"
                class="form-textarea notice-textarea"
                placeholder="공지사항 내용을 입력하세요 (줄바꿈 지원)"
              ></textarea>
            </div>
          </div>

          <!-- 2. 📦 배송 안내 문구 (2번 & 5번 이미지 Shipping) -->
          <div class="notice-editor-card card-notice-blue">
            <div class="editor-card-header">
              <span class="editor-badge bg-badge-blue">배송안내</span>
              <div class="editor-header-meta">
                <h4 class="editor-title">📦 배송 안내 문구 (Shipping Guide)</h4>
                <span class="editor-hint">일반 택배, GS반택/CU알뜰택배 금액 및 편의점 지점명 입력 안내</span>
              </div>
            </div>
            <div class="editor-body">
              <textarea
                v-model="noticesForm.shippingContent"
                rows="4"
                class="form-textarea notice-textarea"
                placeholder="배송 안내 문구를 입력하세요"
              ></textarea>
            </div>
          </div>

          <!-- 3. ⚠️ 주문 유의사항 문구 (5번 이미지 Caution) -->
          <div class="notice-editor-card card-notice-amber">
            <div class="editor-card-header">
              <span class="editor-badge bg-badge-amber">유의사항</span>
              <div class="editor-header-meta">
                <h4 class="editor-title">⚠️ 주문 유의사항 (Caution)</h4>
                <span class="editor-hint">주문서 페이지 상단에 노출 (24시간 미입금 자동 취소, 입금자명 메모 등)</span>
              </div>
            </div>
            <div class="editor-body">
              <textarea
                v-model="noticesForm.cautionContent"
                rows="4"
                class="form-textarea notice-textarea"
                placeholder="주문 유의사항을 입력하세요"
              ></textarea>
            </div>
          </div>

          <!-- 4. 🫧 세탁 시 주의사항 문구 (2번 & 5번 이미지 Washing Care) -->
          <div class="notice-editor-card card-notice-purple">
            <div class="editor-card-header">
              <span class="editor-badge bg-badge-purple">세탁주의</span>
              <div class="editor-header-meta">
                <h4 class="editor-title">🫧 세탁 시 주의사항 (Washing Care)</h4>
                <span class="editor-hint">뜨개옷 관리법, 미온수 중성세제 울샴푸 손세탁, 타월 드라이 안내</span>
              </div>
            </div>
            <div class="editor-body">
              <textarea
                v-model="noticesForm.washingContent"
                rows="4"
                class="form-textarea notice-textarea"
                placeholder="세탁 주의사항을 입력하세요"
              ></textarea>
            </div>
          </div>

          <!-- 5. 🧶 공방 소개 & 인스타그램 상담 안내 (3번 이미지) -->
          <div class="notice-editor-card card-notice-brand">
            <div class="editor-card-header">
              <span class="editor-badge bg-badge-brand">공방소개</span>
              <div class="editor-header-meta">
                <h4 class="editor-title">🧶 공방 브랜드 소개 & 상담 안내</h4>
                <span class="editor-hint">푸터 및 인스타그램 계정(@hyebin_knit), 제작 소요 기간, 이용 택배사</span>
              </div>
            </div>
            <div class="editor-body">
              <div class="form-group mb-3">
                <label class="input-label">공방 슬로건 & 소개 문구</label>
                <textarea
                  v-model="noticesForm.shopIntro"
                  rows="2"
                  class="notice-textarea"
                  placeholder="공방 소개글을 입력하세요"
                ></textarea>
              </div>

              <div class="editor-grid-3">
                <div class="form-group">
                  <label class="input-label">인스타그램 계정 ID</label>
                  <input
                    v-model="noticesForm.instagramId"
                    type="text"
                    class="notice-input font-mono"
                    placeholder="@hyebin_knit"
                  />
                </div>
                <div class="form-group">
                  <label class="input-label">제작 소요 기간 안내</label>
                  <input
                    v-model="noticesForm.makingPeriod"
                    type="text"
                    class="notice-input"
                    placeholder="입금 확인 후 약 3~7 영업일 소요"
                  />
                </div>
                <div class="form-group">
                  <label class="input-label">이용 택배사 목록</label>
                  <input
                    v-model="noticesForm.courierInfo"
                    type="text"
                    class="notice-input"
                    placeholder="CJ대한통운 / 우체국 / GS25·CU 편의점 택배"
                  />
                </div>
              </div>
            </div>
          </div>

          <!-- 6. 🚚 주문서 배송 방식 및 배송비 설정 (실시간 추가·수정·삭제) -->
          <div class="notice-editor-card card-notice-shipping">
            <div class="editor-card-header">
              <span class="editor-badge bg-badge-teal">배송설정</span>
              <div class="editor-header-meta">
                <h4 class="editor-title">🚚 주문서 배송 방식 및 배송비 설정</h4>
                <span class="editor-hint">고객 주문서의 '배송 방식' 선택지에 실시간 반영됩니다 (금액 자동 계산)</span>
              </div>
              <div class="shipping-ctrl-actions">
                <button
                  type="button"
                  class="btn-shipping-save"
                  :disabled="isSavingShipping"
                  @click="handleSaveShipping"
                >
                  <i class="material-icons">save</i>
                  <span>{{ isSavingShipping ? '저장 중...' : '배송 방식 즉시 저장' }}</span>
                </button>
                <button
                  type="button"
                  class="btn-shipping-add"
                  @click="addShippingOptionItem"
                >
                  <i class="material-icons">add</i>
                  <span>새 배송방식 추가</span>
                </button>
                <button
                  type="button"
                  class="btn-shipping-reset"
                  @click="handleResetShipping"
                  title="기본 배송 방식으로 복원"
                >
                  <i class="material-icons">restart_alt</i>
                  <span>기본값 복원</span>
                </button>
              </div>
            </div>
            <div class="editor-body">
              <div class="shipping-list-editor">
                <div
                  v-for="(shipItem, sIdx) in shippingList"
                  :key="shipItem.id"
                  class="shipping-item-card"
                >
                  <div class="ship-item-top">
                    <span class="ship-item-num font-mono">배송 옵션 #{{ sIdx + 1 }}</span>
                    <button
                      type="button"
                      class="btn-ship-del"
                      title="해당 배송 방식 삭제"
                      @click="removeShippingOptionItem(sIdx)"
                    >
                      <i class="material-icons">delete_outline</i>
                      <span>삭제</span>
                    </button>
                  </div>
                  <div class="ship-inputs-grid">
                    <div class="form-group">
                      <label class="input-label">배송 방식 명칭 <span class="req">*</span></label>
                      <input
                        v-model="shipItem.name"
                        type="text"
                        class="notice-input"
                        placeholder="예: 일반택배, GS반값택배, 방문수령 등"
                      />
                    </div>
                    <div class="form-group">
                      <label class="input-label">배송비 (원) <span class="req">*</span></label>
                      <div class="price-input-wrap">
                        <input
                          v-model.number="shipItem.cost"
                          type="number"
                          step="100"
                          min="0"
                          class="notice-input font-mono"
                          placeholder="4000"
                        />
                        <span class="price-won-tag">원</span>
                      </div>
                    </div>
                  </div>
                  <div class="form-group mt-2">
                    <label class="input-label">배송 안내 및 설명</label>
                    <input
                      v-model="shipItem.desc"
                      type="text"
                      class="notice-input"
                      placeholder="예: 편의점 수령 (주소란에 편의점 점포명과 주소를 반드시 기재)"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 하단 전폭 저장 바 -->
        <div class="notices-bottom-actions">
          <button
            type="button"
            class="btn-reset-prods"
            @click="handleResetNotices"
          >
            <i class="material-icons">restart_alt</i>
            <span>기본 문구 복원</span>
          </button>
          <button
            type="button"
            class="btn-save-notices-bottom"
            @click="saveSiteNotices"
          >
            <i class="material-icons">check_circle</i>
            <span>공지 & 주문안내 전체 저장하기</span>
          </button>
        </div>
      </div>

      <!-- 탭 2: 환불 / 취소 관리 -->
      <div v-if="currentTab === 'refunds'" class="tab-panel">
        <div class="panel-header">
          <div class="filter-chips">
            <button
              class="chip"
              :class="{ active: refundStatusFilter === 'all' }"
              @click="refundStatusFilter = 'all'"
            >
              전체 ({{ store.refunds.length }})
            </button>
            <button
              class="chip"
              :class="{ active: refundStatusFilter === 'requested' }"
              @click="refundStatusFilter = 'requested'"
            >
              요청 대기 ({{ store.pendingRefundsCount }})
            </button>
            <button
              class="chip"
              :class="{ active: refundStatusFilter === 'completed' }"
              @click="refundStatusFilter = 'completed'"
            >
              환불 완료
            </button>
            <button
              class="chip"
              :class="{ active: refundStatusFilter === 'rejected' }"
              @click="refundStatusFilter = 'rejected'"
            >
              반려
            </button>
          </div>
        </div>

        <div v-if="filteredRefunds.length === 0" class="empty-list-box">
          <span class="empty-icon">💸</span>
          <p class="empty-txt">환불 요청 내역이 없습니다.</p>
        </div>

        <div v-else class="refunds-list">
          <div v-for="refItem in filteredRefunds" :key="refItem.id" class="refund-card">
            <div class="ref-top">
              <div>
                <span class="ref-id font-mono">{{ refItem.id }}</span>
                <span class="ref-order">원주문: <b>{{ refItem.orderId }}</b></span>
                <span class="ref-date">{{ refItem.createdAt }}</span>
              </div>
              <span class="status-pill" :class="refItem.status">
                {{ refItem.status === 'requested' ? '환불 요청' : refItem.status === 'completed' ? '환불 완료' : '반려됨' }}
              </span>
            </div>

            <div class="ref-body">
              <div class="ref-info-row">
                <span class="lbl">신청자</span>
                <span class="val font-bold">{{ refItem.buyerName }} ({{ refItem.phone }})</span>
              </div>
              <div class="ref-info-row">
                <span class="lbl">환불 금액</span>
                <span class="val font-bold text-red">{{ refItem.amount.toLocaleString() }}원</span>
              </div>
              <div class="ref-info-row">
                <span class="lbl">환불 사유</span>
                <span class="val">{{ refItem.reason }}</span>
              </div>
              <div class="ref-info-row bank-row">
                <span class="lbl">환불 계좌</span>
                <span class="val font-mono">
                  {{ refItem.refundBank }} {{ refItem.refundAccount }} (예금주: {{ refItem.refundHolder }})
                  <button class="btn-mini-copy" @click="copyText(`${refItem.refundBank} ${refItem.refundAccount}`, '환불 계좌')">
                    계좌 복사
                  </button>
                </span>
              </div>
            </div>

            <div class="ref-actions" v-if="refItem.status === 'requested'">
              <button class="btn-ref-complete" @click="handleRefundAction(refItem.id, 'completed')">
                ✓ 환불 입금 완료 처리
              </button>
              <button class="btn-ref-reject" @click="handleRefundAction(refItem.id, 'rejected')">
                반려 처리
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- 탭 3: 고객 의견 / 문의 관리 -->
      <div v-if="currentTab === 'inquiries'" class="tab-panel">
        <div class="panel-header">
          <div class="filter-chips">
            <button
              class="chip"
              :class="{ active: inquiryStatusFilter === 'all' }"
              @click="inquiryStatusFilter = 'all'"
            >
              전체 ({{ store.inquiries.length }})
            </button>
            <button
              class="chip"
              :class="{ active: inquiryStatusFilter === 'unread' }"
              @click="inquiryStatusFilter = 'unread'"
            >
              미확인 ({{ store.unreadInquiriesCount }})
            </button>
            <button
              class="chip"
              :class="{ active: inquiryStatusFilter === 'answered' }"
              @click="inquiryStatusFilter = 'answered'"
            >
              답변/완료됨
            </button>
          </div>
        </div>

        <div v-if="filteredInquiries.length === 0" class="empty-list-box">
          <span class="empty-icon">💌</span>
          <p class="empty-txt">등록된 고객 의견이나 문의가 없습니다.</p>
        </div>

        <div v-else class="inquiries-list">
          <div v-for="inq in filteredInquiries" :key="inq.id" class="inquiry-card">
            <div class="inq-top">
              <div class="inq-badge-line">
                <span class="inq-type-badge">{{ inq.type }}</span>
                <span class="inq-author font-bold">{{ inq.name }}</span>
                <span class="inq-contact">({{ inq.contact }})</span>
                <span class="inq-date">{{ inq.createdAt }}</span>
              </div>
              <span class="status-pill" :class="inq.status">
                {{ inq.status === 'unread' ? '미확인 신규' : inq.status === 'answered' ? '답변/처리완료' : '확인됨' }}
              </span>
            </div>

            <div class="inq-content-box">
              <p class="inq-content">{{ inq.content }}</p>
            </div>

            <!-- 관리자 메모 / 답변 영역 -->
            <div class="inq-reply-box">
              <label class="reply-lbl">관리자 메모 / 답변 내용</label>
              <div class="reply-input-row">
                <input
                  v-model="replyInputs[inq.id]"
                  type="text"
                  placeholder="예: 인스타 DM으로 사이즈 상담 완료함"
                  class="reply-inp"
                />
                <button class="btn-save-reply" @click="saveInquiryReply(inq.id)">
                  저장 & 처리완료
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 탭 4-2: 구매자 통계 & 단골 사은품 관리 -->
      <div v-if="currentTab === 'buyers'" class="tab-panel">
        <!-- 🎁 1. 주문서 사은품 카탈로그 & 수량별 증정 조건 관리 -->
        <div class="gift-config-master-grid">
          <!-- 좌측: 사은품 목록 관리 (등록/수정/삭제) -->
          <div class="gift-config-card">
            <div class="gc-head">
              <div>
                <h3 class="gc-title">🎁 사은품 목록 관리</h3>
                <p class="gc-sub">고객 주문서에서 선택할 수 있는 사은품을 등록·수정·삭제하세요.</p>
              </div>
              <button type="button" class="btn-gc-add" @click="openAddGiftItemModal">
                <i class="material-icons">add</i>
                <span>새 사은품 등록</span>
              </button>
            </div>

            <div v-if="giftCatalogList.length === 0" class="gc-empty">
              등록된 사은품이 없습니다. 오른쪽 위 '+ 새 사은품 등록'을 눌러 추가해주세요!
            </div>

            <div v-else class="gc-items-list">
              <div
                v-for="gift in giftCatalogList"
                :key="gift.id"
                class="gc-item-row"
                :class="{ inactive: !gift.isActive }"
              >
                <div class="gc-thumb">
                  <img v-if="gift.image" :src="gift.image" :alt="gift.name" loading="lazy" decoding="async" />
                  <span v-else>🎀</span>
                </div>
                <div class="gc-info">
                  <div class="gc-name-row">
                    <span class="gc-name">{{ gift.name }}</span>
                    <span class="gc-status-tag" :class="gift.isActive ? 'on' : 'off'">
                      {{ gift.isActive ? '노출 중' : '숨김' }}
                    </span>
                  </div>
                  <span v-if="gift.description" class="gc-desc">{{ gift.description }}</span>
                </div>
                <div class="gc-actions">
                  <button
                    type="button"
                    class="btn-gc-mini"
                    @click="toggleGiftItemActive(gift.id)"
                    :title="gift.isActive ? '주문서에서 숨기기' : '주문서에 노출하기'"
                  >
                    {{ gift.isActive ? '숨김' : '노출' }}
                  </button>
                  <button type="button" class="btn-gc-mini" @click="openEditGiftItemModal(gift)">수정</button>
                  <button type="button" class="btn-gc-mini del" @click="deleteGiftItem(gift)">삭제</button>
                </div>
              </div>
            </div>
          </div>

          <!-- 우측: 구매 수량별 증정 개수 조건 설정 -->
          <div class="gift-config-card">
            <div class="gc-head">
              <div>
                <h3 class="gc-title">📏 금액·수량별 혜택 조건</h3>
                <p class="gc-sub">예: 3만원(또는 3개) 이상: 배송비 2,000원 할인 OR 사은품 1개 / 5만원(또는 5개) 이상: 4,000원 할인 + 사은품 1개</p>
              </div>
              <div class="gc-header-actions">
                <button
                  type="button"
                  class="btn-gc-preset"
                  @click="applyRecommendedGiftRules"
                  title="3만원(또는 3개) 택1 / 5만원(또는 5개) 모두 지급 조합 적용"
                >
                  <span>✨ 추천 조합 적용</span>
                </button>
                <button type="button" class="btn-gc-add rule" @click="addGiftRuleRow">
                  <i class="material-icons">add</i>
                  <span>조건 추가</span>
                </button>
              </div>
            </div>

            <div v-if="giftRulesList.length === 0" class="gc-empty">
              설정된 조건이 없습니다. '+ 조건 추가'를 눌러 구매 수량/금액 조건을 만들어보세요!
            </div>

            <div v-else class="gc-rules-list">
              <div v-for="(rule, idx) in giftRulesList" :key="rule.id" class="gc-rule-row">
                <div class="rule-input-group">
                  <input v-model.number="rule.minAmount" type="number" min="0" step="1000" class="rule-amt-input font-mono" placeholder="30000" />
                  <span class="rule-txt">원(또는</span>
                  <input v-model.number="rule.minQty" type="number" min="0" class="rule-num-input font-mono" />
                  <span class="rule-txt">개) 이상 ➔ 배송비</span>
                  <input v-model.number="rule.shippingDiscount" type="number" min="0" step="500" class="rule-amt-input font-mono" placeholder="2000" />
                  <span class="rule-txt">원 할인</span>
                  <select v-model="rule.choiceMode" class="rule-select-mode">
                    <option value="or">OR (택1)</option>
                    <option value="and">+ (모두)</option>
                  </select>
                  <span class="rule-txt">사은품</span>
                  <input v-model.number="rule.giftCount" type="number" min="0" class="rule-num-input font-mono" />
                  <span class="rule-txt">개</span>
                </div>
                <button type="button" class="btn-rule-del" @click="removeGiftRuleRow(idx)" title="조건 삭제">
                  <i class="material-icons">delete_outline</i>
                </button>
              </div>
            </div>

            <div class="gc-rules-footer">
              <button type="button" class="btn-gc-save-rules" @click="saveGiftRules">
                <i class="material-icons">save</i>
                <span>사은품 조건 저장하기</span>
              </button>
            </div>
          </div>
        </div>

        <div class="buyers-stats-header-card">
          <div class="buyers-threshold-box">
            <div class="threshold-title-row">
              <span class="threshold-icon">🏆</span>
              <div>
                <h3 class="threshold-title">단골 구매자 통계 &amp; 사은품 대상 설정</h3>
                <p class="threshold-sub">취소 주문을 제외한 동일 구매자(연락처 기준) 누적 구매 횟수를 자동으로 집계합니다.</p>
              </div>
            </div>

            <div class="threshold-controls">
              <div class="threshold-stepper-wrap">
                <span class="stepper-label">기준 구매 횟수:</span>
                <div class="threshold-stepper">
                  <button
                    type="button"
                    class="step-btn"
                    @click="buyerMinPurchaseCount = Math.max(1, buyerMinPurchaseCount - 1)"
                  >-</button>
                  <input
                    v-model.number="buyerMinPurchaseCount"
                    type="number"
                    min="1"
                    class="step-input font-mono"
                  />
                  <span class="step-unit">회 이상</span>
                  <button
                    type="button"
                    class="step-btn"
                    @click="buyerMinPurchaseCount = buyerMinPurchaseCount + 1"
                  >+</button>
                </div>
              </div>

              <div class="quick-threshold-chips">
                <button
                  v-for="cnt in [1, 2, 3, 5]"
                  :key="cnt"
                  type="button"
                  class="q-chip"
                  :class="{ active: buyerMinPurchaseCount === cnt }"
                  @click="buyerMinPurchaseCount = cnt"
                >
                  {{ cnt === 1 ? '전체 (1회+)' : `${cnt}회 이상` }}
                </button>
              </div>
            </div>
          </div>

          <div class="buyers-kpi-strip">
            <div class="b-kpi-item">
              <span class="b-kpi-lbl">총 누적 구매자</span>
              <span class="b-kpi-val font-mono">{{ buyerStats.length }}명</span>
            </div>
            <div class="b-kpi-item highlight-pink">
              <span class="b-kpi-lbl">{{ buyerMinPurchaseCount }}회 이상 달성</span>
              <span class="b-kpi-val font-mono text-pink">{{ eligibleBuyersCount }}명</span>
            </div>
            <div class="b-kpi-item highlight-amber">
              <span class="b-kpi-lbl">사은품 미지급</span>
              <span class="b-kpi-val font-mono text-amber">{{ pendingGiftBuyersCount }}명</span>
            </div>
            <div class="b-kpi-item highlight-green">
              <span class="b-kpi-lbl">사은품 지급 완료</span>
              <span class="b-kpi-val font-mono text-green">{{ givenGiftBuyersCount }}명</span>
            </div>
          </div>
        </div>

        <!-- 필터 & 검색 바 -->
        <div class="panel-header buyers-filter-bar">
          <div class="filter-chips">
            <button
              class="chip"
              :class="{ active: buyerGiftFilter === 'all' }"
              @click="buyerGiftFilter = 'all'"
            >
              전체 대상 ({{ eligibleBuyersCount }})
            </button>
            <button
              class="chip"
              :class="{ active: buyerGiftFilter === 'pending' }"
              @click="buyerGiftFilter = 'pending'"
            >
              🎁 미지급자만 ({{ pendingGiftBuyersCount }})
            </button>
            <button
              class="chip"
              :class="{ active: buyerGiftFilter === 'given' }"
              @click="buyerGiftFilter = 'given'"
            >
              ✅ 지급 완료 ({{ givenGiftBuyersCount }})
            </button>
          </div>

          <div class="search-box">
            <i class="material-icons">search</i>
            <input
              v-model="buyerSearchQuery"
              type="text"
              placeholder="구매자명, 연락처, 인스타, 상품 검색..."
            />
          </div>
        </div>

        <!-- 빈 상태 -->
        <div v-if="filteredBuyers.length === 0" class="empty-panel">
          <span class="empty-emoji">🎁</span>
          <p>설정하신 조건({{ buyerMinPurchaseCount }}회 이상 구매)에 해당하는 구매자가 없습니다.</p>
        </div>

        <!-- 구매자 통계 카드 목록 -->
        <div v-else class="buyers-list">
          <div
            v-for="buyer in filteredBuyers"
            :key="buyer.buyerKey"
            class="buyer-stat-card"
            :class="{ 'is-gift-given': !!store.buyerGifts[buyer.buyerKey]?.giftGiven }"
          >
            <div class="buyer-card-main">
              <div class="buyer-info-col">
                <div class="buyer-name-row">
                  <span class="buyer-name">{{ buyer.buyerName }}</span>
                  <span class="buyer-count-badge font-mono">총 {{ buyer.orderCount }}회 구매</span>
                  <span class="buyer-spent-badge font-mono">누적 {{ buyer.totalSpent.toLocaleString() }}원</span>
                  <span v-if="store.buyerGifts[buyer.buyerKey]?.giftGiven" class="gift-status-pill given">
                    🎁 사은품 지급완료
                  </span>
                  <span v-else class="gift-status-pill pending">
                    사은품 미지급
                  </span>
                </div>

                <div class="buyer-meta-row">
                  <span v-if="buyer.phone">📞 {{ buyer.phone }}</span>
                  <span v-if="buyer.instagramId">📱 {{ buyer.instagramId }}</span>
                  <span>📦 총 {{ buyer.totalQuantity }}개 상품</span>
                  <span>🕒 최근 구매: {{ buyer.lastOrderDate }}</span>
                </div>

                <div class="buyer-items-summary">
                  <strong>구매 상품:</strong> {{ buyer.itemSummary }}
                </div>

                <!-- 지급된 사은품 정보 표시 -->
                <div v-if="store.buyerGifts[buyer.buyerKey]?.giftGiven" class="gift-detail-box">
                  <span class="gift-detail-name">
                    🎀 <strong>{{ store.buyerGifts[buyer.buyerKey].giftName || '단골 감사 사은품' }}</strong>
                  </span>
                  <span v-if="store.buyerGifts[buyer.buyerKey].giftGivenAt" class="gift-detail-date font-mono">
                    ({{ store.buyerGifts[buyer.buyerKey].giftGivenAt }} 지급)
                  </span>
                  <span v-if="store.buyerGifts[buyer.buyerKey].memo" class="gift-detail-memo">
                    · {{ store.buyerGifts[buyer.buyerKey].memo }}
                  </span>
                </div>
              </div>

              <div class="buyer-actions-col">
                <button
                  type="button"
                  class="btn-gift-toggle"
                  :class="{ given: !!store.buyerGifts[buyer.buyerKey]?.giftGiven }"
                  @click="quickToggleGift(buyer)"
                >
                  <i class="material-icons">{{ store.buyerGifts[buyer.buyerKey]?.giftGiven ? 'check_circle' : 'card_giftcard' }}</i>
                  <span>{{ store.buyerGifts[buyer.buyerKey]?.giftGiven ? '지급 완료 (해제)' : '사은품 지급 처리' }}</span>
                </button>
                <button
                  type="button"
                  class="btn-gift-config"
                  @click="openGiftModal(buyer)"
                >
                  <i class="material-icons">edit_note</i>
                  <span>사은품·메모 설정</span>
                </button>
                <button
                  type="button"
                  class="btn-expand-orders"
                  @click="toggleBuyerExpand(buyer.buyerKey)"
                >
                  <span>주문 내역 ({{ buyer.orders.length }})</span>
                  <i class="material-icons">{{ expandedBuyerKey === buyer.buyerKey ? 'expand_less' : 'expand_more' }}</i>
                </button>
              </div>
            </div>

            <!-- 확장: 해당 구매자의 주문 이력 -->
            <div v-if="expandedBuyerKey === buyer.buyerKey" class="buyer-orders-history">
              <div
                v-for="ord in buyer.orders"
                :key="ord.id"
                class="history-order-row"
              >
                <span class="h-id font-mono">#{{ ord.id }}</span>
                <span class="h-date">{{ ord.createdAt }}</span>
                <span class="h-items">{{ (ord.items || []).map(i => `${i.productName} x${i.quantity}`).join(', ') }}</span>
                <span class="h-amt font-mono">{{ ord.totalAmount.toLocaleString() }}원</span>
                <span class="h-status" :style="{ color: store.getStatusColor(ord.status) }">
                  {{ store.getStatusLabel(ord.status) }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 탭 5: 휴대폰 알림 & 상점 설정 -->
      <div v-if="currentTab === 'settings'" class="tab-panel">
        <div class="settings-grid">
          <!-- 🎄 시즌 테마 효과 설정 카드 -->
          <div class="setting-card">
            <div class="card-title-group">
              <span class="card-icon">🎄</span>
              <div>
                <h3 class="setting-title">시즌 테마 & 화면 효과</h3>
                <p class="setting-sub">사용자 홈페이지와 주문서 화면의 시즌 효과를 켜거나 끌 수 있습니다.</p>
              </div>
            </div>

            <div class="setting-item">
              <div class="item-text">
                <span class="item-name">❄️ 크리스마스 눈 내리는 효과</span>
                <span class="item-desc">켜져 있으면 고객 화면 전체에 부드러운 눈송이가 내립니다. (스위치 클릭 시 즉시 반영)</span>
              </div>
              <div class="item-action">
                <label class="switch">
                  <input
                    type="checkbox"
                    v-model="settingsForm.christmasSnowEnabled"
                    @change="handleToggleChristmasSnow"
                  />
                  <span class="slider"></span>
                </label>
              </div>
            </div>
          </div>

          <!-- 알림 설정 카드 (휴대폰 알림 핵심) -->
          <div class="setting-card highlight-card">
            <div class="card-title-group">
              <span class="card-icon">📱</span>
              <div>
                <h3 class="setting-title">스마트폰 실시간 알림 센터 (카카오톡 연동)</h3>
                <p class="setting-sub">주문, 환불, 리뷰, 고객 문의가 접수될 때마다 카카오톡과 폰으로 알림이 울립니다.</p>
              </div>
            </div>

            <!-- 💛 1. 카카오톡 관리자 실시간 알림 연동 -->
            <div class="kakao-section">
              <div class="kakao-header">
                <div class="kakao-title-row">
                  <span class="kakao-logo">💬</span>
                  <div>
                    <span class="kakao-badge">국내 1위 카톡 메신저 알림</span>
                    <h4 class="kakao-title">관리자 카카오톡 실시간 알림</h4>
                  </div>
                </div>
                <label class="switch">
                  <input type="checkbox" v-model="settingsForm.kakaoAlertEnabled" />
                  <span class="slider"></span>
                </label>
              </div>

              <p class="kakao-desc">
                고객이 <b>주문, 환불 신청, 포토 리뷰 작성, 의견/문의</b>를 보낼 때마다 관리자의 카카오톡('나와의 채팅')으로 띵동! 소리와 함께 상세 내용이 즉시 도착합니다.
              </p>

              <!-- 이벤트별 카톡 수신 선택 체크박스 -->
              <div class="kakao-events-box">
                <span class="events-label">🔔 카카오톡 알림을 받을 이벤트를 선택해주세요:</span>
                <div class="events-grid">
                  <label class="event-check-label">
                    <input type="checkbox" v-model="settingsForm.kakaoNotifyOrder" />
                    <span>🛍️ 신규 주문 접수 시</span>
                  </label>
                  <label class="event-check-label">
                    <input type="checkbox" v-model="settingsForm.kakaoNotifyRefund" />
                    <span>💸 환불 / 취소 신청 시</span>
                  </label>
                  <label class="event-check-label">
                    <input type="checkbox" v-model="settingsForm.kakaoNotifyReview" />
                    <span>⭐ 새 포토 리뷰 등록 시</span>
                  </label>
                  <label class="event-check-label">
                    <input type="checkbox" v-model="settingsForm.kakaoNotifyInquiry" />
                    <span>💌 고객 문의 / 의견 접수 시</span>
                  </label>
                </div>
              </div>

              <!-- 카카오 키 & 토큰 입력 및 원클릭 연동 버튼 -->
              <div class="kakao-token-grid">
                <div class="form-group mb-3">
                  <label class="token-lbl">카카오 JavaScript 앱 키 (내 애플리케이션 ➔ 앱 키)</label>
                  <input
                    v-model="settingsForm.kakaoJsKey"
                    type="text"
                    placeholder="카카오 개발자센터의 JavaScript 키 (32자리) 입력"
                    class="form-control font-mono"
                  />
                  <small class="text-muted" style="font-size: 11px; color: #888; display: block; margin-top: 4px;">
                    * '카카오 로그인으로 1초 연동'을 누를 때 사용되는 앱 키입니다.
                  </small>
                </div>
                <div class="form-group">
                  <label class="token-lbl">카카오톡 Access Token (액세스 토큰)</label>
                  <input
                    v-model="settingsForm.kakaoAccessToken"
                    type="text"
                    placeholder="카카오 로그인 연동 시 자동 입력되거나 토큰 직접 붙여넣기"
                    class="form-control font-mono"
                  />
                </div>
                <div class="kakao-btn-row">
                  <button type="button" class="btn-kakao-login" @click="loginWithKakaoSdk">
                    <span class="kakao-btn-icon">💬</span>
                    <span>카카오 로그인으로 1초 연동</span>
                  </button>
                  <button
                    type="button"
                    class="btn-kakao-test"
                    :disabled="isTestingKakao"
                    @click="testKakaoTalk"
                  >
                    <span v-if="isTestingKakao">발송 중...</span>
                    <span v-else>💛 내 카톡으로 테스트 알림 보내기</span>
                  </button>
                </div>
              </div>

              <!-- 1분 카카오 연동 가이드 -->
              <div class="kakao-guide-box">
                <span class="guide-badge-kakao">💡 1분 초간단 카카오톡 알림 설정 가이드 (100% 무료):</span>
                <ol class="kakao-steps">
                  <li><b>developers.kakao.com</b>(카카오 개발자센터)에 로그인합니다.</li>
                  <li>상단 <b>[내 애플리케이션]</b> → 앱 선택 → <b>[플랫폼]</b> → <b>[Web]</b>에 현재 사이트 주소(<b>https://meonjakong.netlify.app</b>)를 등록합니다.</li>
                  <li>좌측 메뉴 <b>[카카오 로그인]</b> 활성화 → <b>[동의항목]</b>에서 <b>'카카오톡 메시지 전송(talk_message)'</b>을 '이용 중 동의'로 설정합니다.</li>
                  <li>위의 <b>'카카오 로그인으로 1초 연동'</b> 버튼을 누르면 새 토큰이 자동 갱신됩니다! (또는 상단 [도구] → [REST API 테스트]에서 토큰 발급 후 붙여넣기)</li>
                  <li>위 <b>'내 카톡으로 테스트 알림 보내기'</b>를 누르면 관리자 휴대폰 카톡으로 띵동! 테스트 메시지가 도착합니다.</li>
                </ol>
              </div>
            </div>

            <!-- 2. 소리 & 진동 설정 -->
            <div class="setting-item">
              <div class="item-text">
                <span class="item-name">🔊 크리스탈 차임 소리 및 모바일 진동</span>
                <span class="item-desc">새 주문 접수 시 맑은 4단 알림 차임벨과 진동이 울립니다.</span>
              </div>
              <div class="item-action">
                <label class="switch">
                  <input type="checkbox" v-model="settingsForm.soundAlertEnabled" />
                  <span class="slider"></span>
                </label>
              </div>
            </div>

            <!-- 알림음 테스트 버튼 -->
            <div class="sound-test-bar">
              <button type="button" class="btn-test-chime" @click="testNotificationSound">
                <i class="material-icons">notifications_active</i>
                <span>스마트폰 소리 & 진동 테스트 울리기</span>
              </button>
            </div>
          </div>

          <!-- 입금 계좌 설정 카드 -->
          <div class="setting-card">
            <div class="card-title-group">
              <span class="card-icon">🏦</span>
              <div>
                <h3 class="setting-title">공식 입금 계좌 설정</h3>
                <p class="setting-sub">주문서 및 주문 조회 화면에 노출되는 공식 계좌 정보를 관리합니다.</p>
              </div>
            </div>

            <div class="form-grid-3">
              <div class="form-group">
                <label>은행명</label>
                <input v-model="settingsForm.bankName" type="text" class="form-control" />
              </div>
              <div class="form-group">
                <label>계좌번호</label>
                <input v-model="settingsForm.accountNumber" type="text" class="form-control font-mono" />
              </div>
              <div class="form-group">
                <label>예금주</label>
                <input v-model="settingsForm.accountHolder" type="text" class="form-control" />
              </div>
            </div>

            <button type="button" class="btn-save-settings" @click="saveSettings">
              <i class="material-icons">save</i>
              <span>계좌 및 알림 설정 저장하기</span>
            </button>
          </div>

          <!-- 🔐 관리자 비밀번호 변경 전용 카드 -->
          <div class="setting-card card-security">
            <div class="card-title-group">
              <span class="card-icon"><i class="material-icons" style="font-size: 1.5rem; color: #ff4d6d;">lock</i></span>
              <div>
                <h3 class="setting-title">관리자 비밀번호 변경</h3>
                <p class="setting-sub">관리자 페이지 접속에 사용할 비밀번호를 안전하게 변경합니다.</p>
              </div>
            </div>

            <div class="form-grid-3">
              <div class="form-group">
                <label>현재 비밀번호 <span class="req">*</span></label>
                <input
                  v-model="pwForm.currentPassword"
                  :type="pwForm.showPassword ? 'text' : 'password'"
                  placeholder="현재 비밀번호 입력"
                  class="form-control"
                />
              </div>
              <div class="form-group">
                <label>새 비밀번호 (4자 이상) <span class="req">*</span></label>
                <input
                  v-model="pwForm.newPassword"
                  :type="pwForm.showPassword ? 'text' : 'password'"
                  placeholder="새로운 비밀번호 입력"
                  class="form-control"
                />
              </div>
              <div class="form-group">
                <label>새 비밀번호 확인 <span class="req">*</span></label>
                <input
                  v-model="pwForm.newPasswordConfirm"
                  :type="pwForm.showPassword ? 'text' : 'password'"
                  placeholder="새 비밀번호 다시 입력"
                  class="form-control"
                />
              </div>
            </div>

            <div class="pw-action-row">
              <label class="toggle-pw-label">
                <input type="checkbox" v-model="pwForm.showPassword" />
                <span>비밀번호 표시하기</span>
              </label>

              <button type="button" class="btn-change-pw" @click="handleChangePassword">
                <i class="material-icons">vpn_key</i>
                <span>비밀번호 변경하기</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- ✏️ 주문서 및 맞춤 사진 수정 모달 -->
    <AdminOrderEditModal
      v-model="isOrderEditModalOpen"
      :order="editingOrder"
    />

    <!-- 🛍️ 주문서 상품(카탈로그) 등록 및 수정 모달 -->
    <AdminProductModal
      v-model="isProductModalOpen"
      :product="selectedProductToEdit"
    />

    <!-- 🎁 사은품 지급 상세 설정 모달 -->
    <div v-if="isGiftModalOpen" class="gift-modal-overlay" @click.self="isGiftModalOpen = false">
      <div class="gift-modal-card">
        <div class="gift-modal-header">
          <h3>🎁 사은품 지급 설정 — {{ editingGiftForm.buyerName }}님</h3>
          <button type="button" class="gift-modal-close" @click="isGiftModalOpen = false">
            <i class="material-icons">close</i>
          </button>
        </div>

        <div class="gift-modal-body">
          <div class="gift-form-row">
            <label class="gift-checkbox-label">
              <input v-model="editingGiftForm.giftGiven" type="checkbox" />
              <span>사은품 지급 완료 상태로 표시</span>
            </label>
          </div>

          <div class="gift-form-row">
            <label>사은품 이름</label>
            <input
              v-model="editingGiftForm.giftName"
              type="text"
              placeholder="예: 미니 리본 핀, 뜨개 키링, 2회차 감사 사은품"
            />
          </div>

          <div class="gift-form-row">
            <label>지급 일자</label>
            <input
              v-model="editingGiftForm.giftGivenAt"
              type="date"
            />
          </div>

          <div class="gift-form-row">
            <label>관리자 메모</label>
            <textarea
              v-model="editingGiftForm.memo"
              rows="2"
              placeholder="예: 3번째 주문 배송 시 함께 동봉 완료"
            ></textarea>
          </div>
        </div>

        <div class="gift-modal-footer">
          <button type="button" class="btn-gift-cancel" @click="isGiftModalOpen = false">취소</button>
          <button type="button" class="btn-gift-save" @click="saveGiftModal">저장하기</button>
        </div>
      </div>
    </div>

    <!-- 🎁 사은품 카탈로그 등록/수정 모달 -->
    <div v-if="isGiftCatalogModalOpen" class="gift-modal-overlay" @click.self="isGiftCatalogModalOpen = false">
      <div class="gift-modal-card">
        <div class="gift-modal-header">
          <h3>🎁 {{ isGiftCatalogEditMode ? '사은품 수정' : '새 사은품 등록' }}</h3>
          <button type="button" class="gift-modal-close" @click="isGiftCatalogModalOpen = false">
            <i class="material-icons">close</i>
          </button>
        </div>

        <div class="gift-modal-body">
          <div class="gift-form-row">
            <label>사은품 이름 <span style="color:#ff4d6d;">*</span></label>
            <input
              v-model="editingGiftItem.name"
              type="text"
              placeholder="예: 미니 리본 핀, 뜨개 꽃 키링"
            />
          </div>

          <div class="gift-form-row">
            <label>간단한 설명 (선택)</label>
            <input
              v-model="editingGiftItem.description"
              type="text"
              placeholder="예: 가방이나 모자에 달 수 있는 귀여운 포인트 핀"
            />
          </div>

          <div class="gift-form-row">
            <label>사은품 사진 (선택)</label>
            <div class="gc-img-upload-row">
              <div v-if="editingGiftItem.image" class="gc-img-preview">
                <img :src="editingGiftItem.image" alt="미리보기" loading="lazy" decoding="async" />
                <button type="button" class="gc-img-clear" @click="editingGiftItem.image = ''">✕</button>
              </div>
              <label class="gc-upload-btn">
                <i class="material-icons">photo_camera</i>
                <span>{{ editingGiftItem.image ? '사진 변경' : '사진 올리기' }}</span>
                <input type="file" accept="image/*" hidden @change="handleGiftImageUpload" />
              </label>
            </div>
          </div>

          <div class="gift-form-row">
            <label class="gift-checkbox-label">
              <input v-model="editingGiftItem.isActive" type="checkbox" />
              <span>고객 주문서에 사은품 노출하기</span>
            </label>
          </div>
        </div>

        <div class="gift-modal-footer">
          <button type="button" class="btn-gift-cancel" @click="isGiftCatalogModalOpen = false">취소</button>
          <button type="button" class="btn-gift-save" @click="saveGiftItemModal">저장하기</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.admin-dashboard-page {
  padding: 32px 16px calc(96px + env(safe-area-inset-bottom, 0px));
  background-color: #faf7f2;
  min-height: calc(100vh - 80px);
  min-height: calc(100dvh - 80px);
}

.admin-container {
  max-width: 1040px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 24px;
}

/* 상단 탑바 */
.admin-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  background: #ffffff;
  border: 1px solid #ebdcd0;
  border-radius: 20px;
  padding: 20px 24px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.03);
}

.topbar-left {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.admin-badge {
  font-size: 0.72rem;
  font-weight: 800;
  letter-spacing: 1px;
  color: #ff4d6d;
}

.admin-title {
  font-size: 1.5rem;
  font-weight: 900;
  color: #2b1f1d;
  margin: 0;
}

.live-monitor-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  color: #166534;
  padding: 3px 10px;
  border-radius: 12px;
  font-size: 0.75rem;
  font-weight: 700;
  width: fit-content;
  margin-top: 4px;
}

.live-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #22c55e;
  animation: pulse 1.5s infinite;
}

@keyframes pulse {
  0% {
    transform: scale(0.9);
    opacity: 0.8;
  }
  50% {
    transform: scale(1.3);
    opacity: 1;
  }
  100% {
    transform: scale(0.9);
    opacity: 0.8;
  }
}

.topbar-right {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.btn-open-notif-modal {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  background: #ff4d6d;
  color: #ffffff;
  border: none;
  padding: 8px 14px;
  border-radius: 12px;
  font-size: 0.84rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(255, 77, 109, 0.35);
  transition: all 0.2s;
}

.btn-open-notif-modal:hover {
  background: #e63956;
  transform: translateY(-1px);
}

.btn-bell-icon {
  font-size: 1.15rem;
}

.admin-notif-badge {
  background: #ffffff;
  color: #ff3366;
  font-size: 0.7rem;
  font-weight: 900;
  min-width: 18px;
  height: 18px;
  border-radius: 9px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
}

.btn-test-sound {
  display: flex;
  align-items: center;
  gap: 6px;
  background: #fff0f3;
  border: 1px solid #ffd6de;
  color: #c9184a;
  padding: 8px 14px;
  border-radius: 12px;
  font-size: 0.84rem;
  font-weight: 700;
  cursor: pointer;
}

.btn-nav-ledger {
  display: flex;
  align-items: center;
  gap: 6px;
  background: #f0fdf4;
  border: 1.5px solid #bbf7d0;
  color: #166534;
  padding: 8px 14px;
  border-radius: 12px;
  font-size: 0.84rem;
  font-weight: 800;
  text-decoration: none;
  transition: all 0.2s;
}

.btn-nav-ledger:hover {
  background: #dcfce7;
  border-color: #86efac;
}

.tab-btn-ledger {
  text-decoration: none;
  color: #2b1f1d;
}

.tab-btn-ledger:hover {
  color: #166534;
}

.btn-nav-site {
  display: flex;
  align-items: center;
  gap: 6px;
  background: #f7f3ee;
  border: 1px solid #e8ded4;
  color: #5c4e4b;
  padding: 8px 14px;
  border-radius: 12px;
  font-size: 0.84rem;
  font-weight: 700;
  text-decoration: none;
}

.btn-logout {
  display: flex;
  align-items: center;
  gap: 4px;
  background: #fee2e2;
  border: 1px solid #fecaca;
  color: #ef4444;
  padding: 8px 14px;
  border-radius: 12px;
  font-size: 0.84rem;
  font-weight: 700;
  cursor: pointer;
}

/* KPI 지표 그리드 */
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 14px;
}

.kpi-card {
  background: #ffffff;
  border: 1px solid #ebdcd0;
  border-radius: 18px;
  padding: 16px;
  display: flex;
  align-items: center;
  gap: 12px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.02);
}

.kpi-card.alert {
  border-color: #ff758f;
  background: #fff8f9;
}

.kpi-icon {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.3rem;
}

.bg-pink {
  background: #fff0f3;
}
.bg-amber {
  background: #fffbeb;
}
.bg-blue {
  background: #eff6ff;
}
.bg-purple {
  background: #f5f3ff;
}
.bg-red {
  background: #fef2f2;
}
.bg-green {
  background: #f0fdf4;
}

.kpi-content {
  display: flex;
  flex-direction: column;
}

.kpi-label {
  font-size: 0.76rem;
  color: #8c7e7b;
  font-weight: 600;
}

.kpi-value {
  font-size: 1.25rem;
  font-weight: 900;
  color: #2b1f1d;
}

.text-amber {
  color: #d97706;
}
.text-blue {
  color: #2563eb;
}
.text-purple {
  color: #7c3aed;
}
.text-red {
  color: #dc2626;
}
.text-green {
  color: #16a34a;
}

/* 탭 네비게이션 */
.admin-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  border-bottom: 2px solid #ebdcd0;
  padding-bottom: 8px;
}

.tab-btn {
  display: flex;
  align-items: center;
  gap: 6px;
  background: #ffffff;
  border: 1px solid #ebdcd0;
  border-radius: 14px;
  padding: 10px 16px;
  font-size: 0.88rem;
  font-weight: 700;
  color: #5c4e4b;
  cursor: pointer;
  transition: all 0.2s;
}

.tab-btn:hover {
  background: #faf4ee;
  color: #ff4d6d;
}

.tab-btn.active {
  background: #ff758f;
  color: #ffffff;
  border-color: #ff758f;
  box-shadow: 0 4px 12px rgba(255, 117, 143, 0.3);
}

.tab-badge {
  background: rgba(0, 0, 0, 0.1);
  color: inherit;
  font-size: 0.72rem;
  padding: 2px 7px;
  border-radius: 10px;
}

.tab-badge.bg-red {
  background: #ef4444;
  color: #fff;
}
.tab-badge.bg-green {
  background: #22c55e;
  color: #fff;
}

/* 패널 공통 */
.tab-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.panel-header {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}

.filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chip {
  background: #ffffff;
  border: 1px solid #ebdcd0;
  border-radius: 18px;
  padding: 6px 14px;
  font-size: 0.8rem;
  font-weight: 600;
  color: #6b5c58;
  cursor: pointer;
  transition: all 0.2s;
}

.chip.active {
  background: #2b1f1d;
  color: #ffffff;
  border-color: #2b1f1d;
}

.search-box {
  display: flex;
  align-items: center;
  gap: 6px;
  background: #ffffff;
  border: 1px solid #ebdcd0;
  border-radius: 12px;
  padding: 6px 12px;
}

.search-inp {
  border: none;
  outline: none;
  font-size: 0.84rem;
  min-width: 220px;
}

.empty-list-box {
  background: #ffffff;
  border: 1px solid #ebdcd0;
  border-radius: 20px;
  padding: 60px 20px;
  text-align: center;
}

.empty-icon {
  font-size: 2.8rem;
}

.empty-txt {
  font-size: 0.95rem;
  color: #8c7e7b;
  margin: 8px 0 0;
}

/* 🧶 제작 중 뜨개옷 수량 집계 위젯 */
.making-summary-section {
  background: #fff8f5;
  border: 1.5px solid #ffd8cf;
  border-radius: 18px;
  overflow: hidden;
  box-shadow: 0 4px 14px rgba(255, 117, 143, 0.08);
  margin-bottom: 12px;
  transition: all 0.2s ease;
}

.making-summary-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  background: linear-gradient(135deg, #fff2ed 0%, #fff7f2 100%);
  border-bottom: 1px solid #ffe3db;
  cursor: pointer;
  user-select: none;
  gap: 10px;
}

.making-header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.making-summary-icon {
  font-size: 1.35rem;
  line-height: 1;
}

.making-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.making-summary-title {
  font-size: 0.95rem;
  font-weight: 800;
  color: #3b2826;
  white-space: nowrap;
}

.making-summary-badge {
  background: #ff4d6d;
  color: #ffffff;
  font-size: 0.76rem;
  font-weight: 800;
  padding: 3px 8px;
  border-radius: 12px;
  white-space: nowrap;
}

.making-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-copy-making-list {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #ffffff;
  border: 1px solid #fecdd3;
  color: #e11d48;
  font-size: 0.78rem;
  font-weight: 800;
  padding: 5px 10px;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-copy-making-list:hover {
  background: #ffe4e6;
  border-color: #fda4af;
}

.btn-copy-making-list .material-icons {
  font-size: 14px;
}

.btn-toggle-making {
  background: #ffffff;
  border: 1px solid #ebdcd0;
  color: #6b5c58;
  width: 28px;
  height: 28px;
  border-radius: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.making-summary-content {
  padding: 14px;
}

.making-empty-notice {
  text-align: center;
  font-size: 0.85rem;
  color: #8c7875;
  padding: 16px;
}

.making-cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
}

.making-prod-card {
  background: #ffffff;
  border: 1.5px solid #ebdcd0;
  border-radius: 14px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.02);
}

.making-card-top {
  display: flex;
  align-items: center;
  gap: 10px;
}

.making-prod-thumb {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  object-fit: cover;
  border: 1px solid #ebdcd0;
  background: #fdfaf6;
  flex-shrink: 0;
}

.making-prod-thumb-placeholder {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  background: #f7ede8;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 1.2rem;
  flex-shrink: 0;
}

.making-prod-info {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.making-prod-name {
  font-size: 0.92rem;
  font-weight: 800;
  color: #2b1f1d;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.making-prod-total-badge {
  font-size: 0.82rem;
  font-weight: 800;
  color: #ff4d6d;
  background: #fff0f3;
  padding: 2px 8px;
  border-radius: 8px;
  white-space: nowrap;
}

.making-variants-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  background: #fdfaf7;
  border: 1px solid #f0e6de;
  border-radius: 10px;
  padding: 8px 10px;
}

.making-variant-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 0.82rem;
}

.variant-name {
  display: flex;
  align-items: center;
  gap: 4px;
  color: #4a3431;
  font-weight: 600;
  min-width: 0;
  word-break: keep-all;
}

.variant-bullet {
  color: #ff758f;
  font-weight: 900;
}

.variant-qty {
  color: #d90429;
  font-weight: 700;
  white-space: nowrap;
}

.making-orders-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 2px;
}

.making-order-tag {
  font-size: 0.72rem;
  background: #f3eae5;
  color: #5c4440;
  padding: 2px 6px;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s;
}

.making-order-tag:hover {
  background: #ffccd5;
  color: #ff4d6d;
}

/* 주문 카드 */
.orders-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.admin-order-card {
  background: #ffffff;
  border: 1.5px solid #ebdcd0;
  border-radius: 20px;
  padding: 20px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.03);
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.admin-order-card.is-collapsed {
  padding: 14px 16px;
  gap: 10px;
}

/* 📄 주문 목록 컨트롤 바 (페이지당 개수 & 전체 접기/펼치기) */
.orders-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 12px;
  padding: 10px 14px;
  background: #ffffff;
  border: 1.5px solid #ebdcd0;
  border-radius: 14px;
}

.orders-toolbar-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.orders-range-pill {
  font-size: 0.78rem;
  font-weight: 800;
  color: #5c4a46;
  background: #faf5ef;
  border: 1px solid #ebdcd0;
  padding: 5px 10px;
  border-radius: 999px;
}

.btn-expand-all-orders {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border-radius: 999px;
  border: 1.5px solid #ffd0df;
  background: #fff5f8;
  color: #d6336c;
  font-size: 0.76rem;
  font-weight: 800;
  cursor: pointer;
  transition: background 0.15s ease;
}

.btn-expand-all-orders:hover {
  background: #ffe6ee;
}

.btn-expand-all-orders .material-icons {
  font-size: 16px;
}

.orders-pagesize-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.pagesize-label {
  font-size: 0.76rem;
  font-weight: 700;
  color: #7c6b67;
}

.order-page-size-select {
  padding: 5px 10px;
  border-radius: 10px;
  border: 1.5px solid #ebdcd0;
  background: #fdfbf7;
  color: #2b1f1d;
  font-size: 0.8rem;
  font-weight: 800;
  cursor: pointer;
  outline: none;
}

.order-page-size-select:focus {
  border-color: #ff4d6d;
}

.btn-order-collapse {
  margin-left: auto;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 1.5px solid #ebdcd0;
  background: #fdfbf7;
  color: #5c4a46;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.btn-order-collapse:hover {
  background: #fff0f3;
  border-color: #ffb3c1;
  color: #ff4d6d;
}

.btn-order-collapse .material-icons {
  font-size: 20px;
}

.order-compact-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 8px 12px;
  border-radius: 12px;
  background: #fdfbf7;
  border: 1px solid #f0eae1;
  cursor: pointer;
  transition: background 0.15s ease;
}

.order-compact-summary:hover {
  background: #fff6f8;
}

.compact-buyer {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.compact-name {
  font-size: 0.84rem;
  font-weight: 800;
  color: #2b1f1d;
}

.compact-insta {
  font-size: 0.76rem;
  font-weight: 700;
  color: #ff4d6d;
}

.compact-items-row {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-left: auto;
}

.compact-items {
  font-size: 0.8rem;
  color: #6b5a56;
  font-weight: 600;
}

.compact-price {
  font-size: 0.86rem;
  font-weight: 800;
  color: #2b1f1d;
}

/* 📄 주문서 페이지네이션 */
.orders-pagination {
  margin-top: 16px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  flex-wrap: wrap;
}

.page-numbers {
  display: flex;
  align-items: center;
  gap: 4px;
}

.page-nav-btn,
.page-num-btn {
  min-width: 34px;
  height: 34px;
  padding: 0 10px;
  border-radius: 10px;
  border: 1.5px solid #ebdcd0;
  background: #ffffff;
  color: #4f3a41;
  font-size: 0.8rem;
  font-weight: 800;
  cursor: pointer;
  transition: all 0.15s ease;
}

.page-nav-btn:hover:not(:disabled),
.page-num-btn:hover:not(.active) {
  border-color: #ff758f;
  color: #ff4d6d;
  background: #fff5f8;
}

.page-num-btn.active {
  background: linear-gradient(135deg, #ff7096 0%, #ff4d6d 100%);
  border-color: #ff4d6d;
  color: #ffffff;
  box-shadow: 0 4px 10px rgba(255, 77, 109, 0.22);
}

.page-nav-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.page-ellipsis {
  padding: 0 4px;
  color: #8c7e7b;
  font-weight: 700;
}

.order-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid #f3ebe1;
  padding-bottom: 12px;
}

.order-id-txt {
  font-size: 1rem;
  font-weight: 800;
  color: #2b1f1d;
}

.order-time {
  font-size: 0.78rem;
  color: #8c7e7b;
  margin-left: 8px;
}

.status-pill {
  color: #ffffff;
  font-size: 0.78rem;
  font-weight: 800;
  padding: 4px 12px;
  border-radius: 12px;
}

.order-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 16px;
}

.info-sec {
  background: #fcfbfa;
  border: 1px solid #f0eae1;
  border-radius: 14px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.sec-title {
  font-size: 0.85rem;
  font-weight: 800;
  color: #4b3e3b;
  margin: 0 0 4px;
}

.info-row {
  display: flex;
  justify-content: space-between;
  font-size: 0.82rem;
}

.info-row .lbl {
  color: #8c7e7b;
}

.info-row .val {
  color: #2b1f1d;
  text-align: right;
}

.btn-mini-copy {
  background: #ede6dd;
  border: none;
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 0.7rem;
  cursor: pointer;
  margin-left: 4px;
}

.items-grid {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.order-item-badge {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #ffffff;
  border: 1px solid #ebdcd0;
  border-radius: 8px;
  padding: 4px 8px;
}

.item-img-mini {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  object-fit: cover;
}

.item-title {
  font-size: 0.8rem;
  font-weight: 700;
  color: #2b1f1d;
}

.item-price-qty {
  font-size: 0.72rem;
  color: #8c7e7b;
  margin-left: 6px;
}

.total-bar {
  display: flex;
  justify-content: space-between;
  border-top: 1px dashed #ebdcd0;
  padding-top: 8px;
  margin-top: 4px;
  font-weight: 800;
}

.total-amt {
  color: #ff4d6d;
  font-size: 1.05rem;
}

.order-bottom-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  border-top: 1px solid #f3ebe1;
  padding-top: 14px;
}

.tracking-input-group {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.tracking-lbl {
  font-size: 0.8rem;
  font-weight: 700;
  color: #5c4e4b;
}

.tracking-inp {
  border: 1px solid #d1c5b8;
  border-radius: 8px;
  padding: 6px 10px;
  font-size: 0.82rem;
}

.btn-save-track {
  background: #3b82f6;
  color: #ffffff;
  border: none;
  border-radius: 8px;
  padding: 6px 12px;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

.status-btn-group {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.btn-status {
  border: none;
  color: #ffffff;
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.15s;
}

.btn-status:hover {
  transform: translateY(-1px);
}

.btn-status.bg-blue {
  background: #2563eb;
}
.btn-status.bg-pink {
  background: #ec4899;
}
.btn-status.bg-purple {
  background: #8b5cf6;
}
.btn-status.bg-green {
  background: #10b981;
}
.btn-status.bg-gray {
  background: #6b7280;
}
.btn-status.bg-pink-light {
  background: #fff0f3;
  color: #ff4d6d;
  border: 1.5px solid #ffccd5;
}
.btn-status.bg-pink-light:hover {
  background: #ffe3e8;
}

.btn-order-edit {
  font-weight: 800;
  box-shadow: 0 2px 6px rgba(255, 77, 109, 0.15);
}

.btn-order-edit-top {
  display: flex;
  align-items: center;
  gap: 4px;
  background: #fff0f3;
  border: 1.5px solid #ffccd5;
  color: #ff4d6d;
  border-radius: 10px;
  padding: 4px 10px;
  font-size: 0.76rem;
  font-weight: 800;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-order-edit-top i {
  font-size: 0.95rem;
}

.btn-order-edit-top:hover {
  background: #ff4d6d;
  color: #ffffff;
}

.btn-status.bg-red-light {
  background: #fef2f2;
  color: #ef4444;
  border: 1.5px solid #fecaca;
}
.btn-status.bg-red-light:hover {
  background: #fee2e2;
}

.btn-order-del {
  font-weight: 800;
  box-shadow: 0 2px 6px rgba(239, 68, 68, 0.15);
}

.btn-order-del-top {
  display: flex;
  align-items: center;
  gap: 4px;
  background: #fef2f2;
  border: 1.5px solid #fecaca;
  color: #ef4444;
  border-radius: 10px;
  padding: 4px 10px;
  font-size: 0.76rem;
  font-weight: 800;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-order-del-top i {
  font-size: 0.95rem;
}

.btn-order-del-top:hover {
  background: #ef4444;
  color: #ffffff;
}

.order-top-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 첨부 맞춤 사진 배너 */
.order-attached-photo-banner {
  background: #fff8f9;
  border: 1.5px solid #ffccd5;
  border-radius: 14px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.photo-banner-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.photo-banner-badge {
  font-size: 0.78rem;
  font-weight: 800;
  color: #ff4d6d;
}

.btn-photo-quick-edit {
  background: #ffffff;
  border: 1px solid #ffccd5;
  color: #ff4d6d;
  border-radius: 6px;
  padding: 2px 8px;
  font-size: 0.72rem;
  font-weight: 700;
  cursor: pointer;
}

.photo-banner-body {
  position: relative;
  width: 100%;
  max-height: 180px;
  border-radius: 10px;
  overflow: hidden;
  background: #000000;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
}

.order-photo-img {
  width: 100%;
  max-height: 180px;
  object-fit: contain;
  transition: transform 0.2s;
}

.photo-banner-body:hover .order-photo-img {
  transform: scale(1.02);
}

.photo-zoom-tag {
  position: absolute;
  bottom: 8px;
  right: 8px;
  background: rgba(0, 0, 0, 0.65);
  color: #ffffff;
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 0.7rem;
  font-weight: 700;
}

.admin-note-row {
  background: #fffbeb;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid #fef08a;
}

.admin-note-val {
  color: #92400e !important;
  font-weight: 700;
}

/* ========================================================
   공지 & 주문안내 관리 스타일 (이미지 2~5번)
   ======================================================== */
.notices-panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.notices-form-grid {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.notice-editor-card {
  background: #ffffff;
  border: 1.5px solid #ebdcd0;
  border-radius: 18px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-shadow: 0 4px 14px rgba(43, 31, 29, 0.03);
}

.card-notice-pink { border-left: 5px solid #ff4d6d; }
.card-notice-blue { border-left: 5px solid #3b82f6; }
.card-notice-amber { border-left: 5px solid #f59e0b; }
.card-notice-purple { border-left: 5px solid #8b5cf6; }
.card-notice-brand { border-left: 5px solid #ff758f; }
.card-notice-bank { border-left: 5px solid #f59e0b; }

.editor-card-header {
  display: flex;
  align-items: center;
  gap: 10px;
}

.editor-badge {
  font-size: 0.68rem;
  font-weight: 800;
  padding: 3px 8px;
  border-radius: 6px;
  color: #ffffff;
  white-space: nowrap;
}

.bg-badge-pink { background: #ff4d6d; }
.bg-badge-blue { background: #3b82f6; }
.bg-badge-amber { background: #f59e0b; }
.bg-badge-purple { background: #8b5cf6; }
.bg-badge-brand { background: #ff758f; }
.bg-badge-bank { background: #eab308; }

.editor-header-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.editor-title {
  font-size: 0.96rem;
  font-weight: 800;
  color: #2b1f1d;
  margin: 0;
}

.editor-hint {
  font-size: 0.74rem;
  color: #8c7875;
}

.editor-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.notice-textarea {
  width: 100%;
  font-size: 0.84rem;
  line-height: 1.6;
  border: 1.5px solid #ebdcd0;
  border-radius: 12px;
  padding: 10px 12px;
  box-sizing: border-box;
  background: #fdfbf7;
  color: #2b1f1d;
  outline: none;
  font-family: inherit;
  transition: border-color 0.2s;
}

.input-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 5px;
}

.edit-hint-pill {
  font-size: 0.68rem;
  font-weight: 700;
  color: #ff4d6d;
  background: #fff0f3;
  border: 1px solid #ffd6de;
  padding: 1.5px 6px;
  border-radius: 6px;
}

/* 입력 영역 명확한 박스/영역 표시 (위의 textarea 스타일과 100% 동일한 고급스러운 인풋 박스) */
.notice-textarea,
.notice-input,
.notice-editor-card .form-input,
.notice-editor-card .form-textarea {
  width: 100%;
  font-size: 0.88rem;
  line-height: 1.5;
  border: 1.5px solid #ebdcd0;
  border-radius: 12px;
  padding: 10px 14px;
  box-sizing: border-box;
  background: #fdfbf7;
  color: #2b1f1d;
  outline: none;
  font-family: inherit;
  transition: all 0.2s ease;
  box-shadow: inset 0 1px 3px rgba(43, 31, 29, 0.04);
}

.notice-input {
  height: 42px;
}

.notice-textarea:hover,
.notice-input:hover,
.notice-editor-card .form-input:hover,
.notice-editor-card .form-textarea:hover {
  border-color: #ff758f;
  background: #ffffff;
  box-shadow: inset 0 1px 3px rgba(43, 31, 29, 0.06), 0 2px 8px rgba(255, 117, 143, 0.1);
}

.notice-textarea:focus,
.notice-input:focus,
.notice-editor-card .form-input:focus,
.notice-editor-card .form-textarea:focus {
  border-color: #ff4d6d;
  background: #ffffff;
  box-shadow: 0 0 0 3.5px rgba(255, 77, 109, 0.18);
}

.notice-editor-card {
  width: 100%;
  box-sizing: border-box;
  overflow: hidden;
}

.notice-editor-card .form-group {
  width: 100%;
  box-sizing: border-box;
}

.editor-grid-3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  width: 100%;
  box-sizing: border-box;
}

/* 태블릿 및 모바일 반응형 (640px 이하 1열 전폭 레이아웃 전환) */
@media (max-width: 768px) {
  .editor-grid-3 {
    grid-template-columns: 1fr !important;
    gap: 10px !important;
  }
}

.notices-bottom-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  padding: 16px 0;
}

.btn-save-notices-bottom {
  display: flex;
  align-items: center;
  gap: 6px;
  background: #ff4d6d;
  color: #ffffff;
  border: none;
  border-radius: 14px;
  padding: 12px 24px;
  font-size: 0.92rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(255, 77, 109, 0.35);
  transition: all 0.2s;
}

.btn-save-notices-bottom:hover {
  background: #e63956;
  transform: translateY(-1px);
}

/* ========================================================
   주문서 상품 (카탈로그) 관리 패널 스타일
   ======================================================== */
.products-panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
}

.panel-header-titles {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.panel-desc {
  font-size: 0.82rem;
  color: #8c7e7b;
  margin: 0;
  line-height: 1.4;
}

.panel-header-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.btn-add-new-prod {
  display: flex;
  align-items: center;
  gap: 6px;
  background: linear-gradient(135deg, #ff4d6d 0%, #ff758f 100%);
  color: #ffffff;
  border: none;
  border-radius: 12px;
  padding: 10px 18px;
  font-size: 0.88rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(255, 77, 109, 0.25);
  transition: transform 0.15s, box-shadow 0.2s;
}

.btn-add-new-prod:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 16px rgba(255, 77, 109, 0.35);
}

.btn-reset-prods {
  display: flex;
  align-items: center;
  gap: 4px;
  background: #ffffff;
  border: 1.5px solid #ebdcd0;
  color: #6b5c58;
  border-radius: 12px;
  padding: 9px 14px;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-reset-prods:hover {
  background: #fdfaf7;
  border-color: #d8c2b5;
}

/* 상품 그리드 (2번 이미지 카드 디자인 100% 반영) */
.admin-products-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 16px;
  margin-top: 14px;
}

.prod-panel-title-wrap {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.prod-summary-pill {
  background: #fff0f3;
  border: 1px solid #ffd6de;
  color: #e11d48;
  font-size: 0.74rem;
  font-weight: 800;
  padding: 3px 9px;
  border-radius: 999px;
}

.admin-prod-card {
  background: #ffffff;
  border: 1.5px solid #ebdcd0;
  border-radius: 18px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.03);
  transition: transform 0.2s, box-shadow 0.2s, border-color 0.2s, opacity 0.2s;
}

.admin-prod-card.is-hidden-prod {
  background: #f9fafb;
  border-color: #e5e7eb;
}

.admin-prod-card.is-hidden-prod .prod-card-thumb {
  opacity: 0.5;
  filter: grayscale(40%);
}

.admin-prod-card:hover {
  transform: translateY(-2px);
  border-color: #ffccd5;
  box-shadow: 0 8px 20px rgba(255, 77, 109, 0.1);
}

.prod-hidden-overlay {
  position: absolute;
  inset: 0;
  background: rgba(17, 24, 39, 0.36);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 3;
  pointer-events: none;
}

.prod-hidden-overlay span {
  background: rgba(17, 24, 39, 0.84);
  color: #ffffff;
  font-size: 0.76rem;
  font-weight: 800;
  padding: 5px 10px;
  border-radius: 999px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
}

.prod-card-thumb-wrap {
  position: relative;
  width: 100%;
  aspect-ratio: 1 / 1;
  background: #fdfbf7;
  overflow: hidden;
  cursor: pointer;
}

.prod-card-thumb {
  width: 100%;
  height: 100%;
  object-fit: contain;
  padding: 10px;
  box-sizing: border-box;
  transition: transform 0.25s ease;
}

.prod-card-thumb-wrap:hover .prod-card-thumb {
  transform: scale(1.05);
}

.prod-badge-tag {
  position: absolute;
  top: 10px;
  left: 10px;
  color: #ffffff;
  font-size: 0.72rem;
  font-weight: 800;
  padding: 3px 8px;
  border-radius: 8px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
  z-index: 2;
}

.prod-photo-count-badge {
  position: absolute;
  top: 10px;
  right: 10px;
  background: rgba(43, 31, 29, 0.75);
  color: #ffffff;
  font-size: 0.68rem;
  font-weight: 700;
  padding: 2.5px 7px;
  border-radius: 10px;
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  z-index: 2;
}

.thumb-hover-hint {
  position: absolute;
  bottom: 8px;
  right: 8px;
  background: rgba(0, 0, 0, 0.65);
  color: #ffffff;
  font-size: 0.7rem;
  padding: 2px 6px;
  border-radius: 6px;
  opacity: 0;
  transition: opacity 0.2s;
}

.prod-card-thumb-wrap:hover .thumb-hover-hint {
  opacity: 1;
}

.prod-card-content {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex: 1;
}

.prod-card-title-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.prod-name-status-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 6px;
}

.prod-vis-pill {
  flex-shrink: 0;
  font-size: 0.68rem;
  font-weight: 800;
  padding: 2px 7px;
  border-radius: 6px;
  white-space: nowrap;
}

.prod-vis-pill.on {
  background: #dcfce7;
  color: #15803d;
}

.prod-vis-pill.off {
  background: #e5e7eb;
  color: #4b5563;
}

.prod-card-name {
  font-size: 0.98rem;
  font-weight: 800;
  color: #2b1f1d;
  margin: 0;
  cursor: pointer;
  line-height: 1.35;
  word-break: keep-all;
}

.prod-card-price {
  font-size: 1.05rem;
  font-weight: 900;
  color: #ff4d6d;
  white-space: nowrap;
}

.prod-card-desc {
  font-size: 0.78rem;
  color: #7a6a67;
  line-height: 1.45;
  margin: 0;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  flex: 1;
}

.prod-card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  border-top: 1px dashed #ebdcd0;
  padding-top: 10px;
  margin-top: 4px;
}

.btn-toggle-prod {
  flex: 1 1 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border-radius: 10px;
  padding: 7px 10px;
  font-size: 0.79rem;
  font-weight: 800;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-toggle-prod .material-icons,
.btn-edit-prod .material-icons,
.btn-del-prod .material-icons {
  font-size: 16px;
}

.btn-toggle-prod.is-on {
  background: #f3f4f6;
  border: 1px solid #d1d5db;
  color: #4b5563;
}

.btn-toggle-prod.is-on:hover {
  background: #e5e7eb;
}

.btn-toggle-prod.is-off {
  background: #ecfdf5;
  border: 1px solid #86efac;
  color: #15803d;
}

.btn-toggle-prod.is-off:hover {
  background: #dcfce7;
}

.btn-edit-prod {
  flex: 1.4;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  background: #fff0f3;
  border: 1px solid #ffd6de;
  color: #ff4d6d;
  border-radius: 10px;
  padding: 8px 10px;
  font-size: 0.8rem;
  font-weight: 800;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-edit-prod:hover {
  background: #ffe3e8;
}

.btn-del-prod {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  background: #fdf2f2;
  border: 1px solid #fecaca;
  color: #ef4444;
  border-radius: 10px;
  padding: 8px 8px;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.15s;
}

.btn-del-prod:hover {
  background: #fee2e2;
}

/* 환불 카드 */
.refunds-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.refund-card {
  background: #ffffff;
  border: 1.5px solid #fed7aa;
  border-radius: 18px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ref-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.ref-id {
  font-weight: 800;
  color: #b45309;
}

.ref-order {
  font-size: 0.82rem;
  margin: 0 8px;
}

.ref-date {
  font-size: 0.76rem;
  color: #8c7e7b;
}

.ref-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 0.85rem;
}

.ref-info-row {
  display: flex;
  justify-content: space-between;
}

.ref-actions {
  display: flex;
  gap: 10px;
  border-top: 1px dashed #fed7aa;
  padding-top: 10px;
}

.btn-ref-complete {
  background: #16a34a;
  color: #fff;
  border: none;
  padding: 8px 16px;
  border-radius: 8px;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
}

.btn-ref-reject {
  background: #ef4444;
  color: #fff;
  border: none;
  padding: 8px 16px;
  border-radius: 8px;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
}

/* 문의 카드 */
.inquiries-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.inquiry-card {
  background: #ffffff;
  border: 1px solid #ebdcd0;
  border-radius: 18px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.inq-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.inq-type-badge {
  background: #fff0f3;
  color: #c9184a;
  font-size: 0.72rem;
  font-weight: 800;
  padding: 3px 8px;
  border-radius: 6px;
}

.inq-content-box {
  background: #fbf9f6;
  border-radius: 12px;
  padding: 12px;
}

.inq-content {
  font-size: 0.88rem;
  color: #3f2f2c;
  line-height: 1.6;
  margin: 0;
}

.inq-reply-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.reply-lbl {
  font-size: 0.78rem;
  font-weight: 700;
  color: #6b5c58;
}

.reply-input-row {
  display: flex;
  gap: 8px;
}

.reply-inp {
  flex: 1;
  border: 1px solid #d1c5b8;
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 0.84rem;
}

.btn-save-reply {
  background: #ff758f;
  color: #fff;
  border: none;
  border-radius: 8px;
  padding: 8px 16px;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
}

/* 리뷰 관리 */
.reviews-admin-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.rev-admin-row {
  background: #ffffff;
  border: 1px solid #ebdcd0;
  border-radius: 16px;
  padding: 16px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
}

.rev-admin-top {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 6px;
}

.rev-stars {
  color: #f59e0b;
  font-weight: 800;
  font-size: 0.85rem;
}

.rev-prod-name {
  color: #ff758f;
  font-size: 0.82rem;
  font-weight: 700;
}

.rev-admin-date {
  font-size: 0.75rem;
  color: #8c7e7b;
}

.rev-admin-text {
  font-size: 0.86rem;
  color: #4b3e3b;
  margin: 0;
}

.rev-admin-actions {
  display: flex;
  gap: 8px;
}

.btn-toggle-vis {
  background: #f0fdf4;
  border: 1px solid #bbf7d0;
  color: #166534;
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

.btn-toggle-vis.hidden {
  background: #fef2f2;
  border-color: #fecaca;
  color: #dc2626;
}

.btn-del-rev {
  background: #fee2e2;
  border: 1px solid #fecaca;
  color: #ef4444;
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
}

/* 설정 탭 */
.settings-grid {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.setting-card {
  background: #ffffff;
  border: 1.5px solid #ebdcd0;
  border-radius: 20px;
  padding: 24px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.03);
  display: flex;
  flex-direction: column;
  gap: 18px;
}

.setting-card.highlight-card {
  border-color: #ff758f;
  background: #fffdfd;
}

.card-title-group {
  display: flex;
  align-items: center;
  gap: 12px;
}

.card-icon {
  font-size: 2rem;
}

.setting-title {
  font-size: 1.25rem;
  font-weight: 800;
  color: #2b1f1d;
  margin: 0;
}

.setting-sub {
  font-size: 0.82rem;
  color: #8c7e7b;
  margin: 2px 0 0;
}

.setting-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: 1px solid #f3ebe1;
  padding-top: 14px;
}

.item-text {
  display: flex;
  flex-direction: column;
}

.item-name {
  font-size: 0.92rem;
  font-weight: 700;
  color: #2b1f1d;
}

.item-desc {
  font-size: 0.8rem;
  color: #8c7e7b;
}



.sound-test-bar {
  background: #fff0f3;
  border: 1px dashed #ffd6de;
  border-radius: 12px;
  padding: 12px;
  display: flex;
  justify-content: center;
}

.btn-test-chime {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: #ff4d6d;
  color: #ffffff;
  border: none;
  border-radius: 10px;
  padding: 10px 20px;
  font-size: 0.88rem;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(255, 77, 109, 0.3);
}

.form-grid-3 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 12px;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.form-group label {
  font-size: 0.82rem;
  font-weight: 700;
  color: #4b3e3b;
}

.form-control {
  border: 1.5px solid #ebdcd0;
  border-radius: 10px;
  padding: 10px 12px;
  font-size: 0.9rem;
  outline: none;
}

.form-control:focus {
  border-color: #ff758f;
}

.btn-save-settings {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: linear-gradient(135deg, #ff758f 0%, #ff4d6d 100%);
  color: #ffffff;
  border: none;
  border-radius: 12px;
  padding: 12px 28px;
  font-size: 0.95rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(255, 77, 109, 0.35);
  margin-top: 8px;
}

/* 🔐 관리자 비밀번호 변경 스타일 */
.card-security {
  background: #fffafa;
  border: 1.5px solid #ffd0da;
}

.card-security .form-group .req {
  color: #ff4d6d;
  font-weight: bold;
}

.pw-action-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px dashed #f2dcdc;
}

.toggle-pw-label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 0.82rem;
  color: #6b5855;
  cursor: pointer;
  user-select: none;
}

.toggle-pw-label input {
  accent-color: #ff4d6d;
  width: 15px;
  height: 15px;
  cursor: pointer;
}

.btn-change-pw {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  background: #2b1f1d;
  color: #ffffff;
  border: none;
  border-radius: 10px;
  padding: 10px 22px;
  font-size: 0.88rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: 0 4px 12px rgba(43, 31, 29, 0.18);
}

.btn-change-pw:hover {
  background: #ff4d6d;
  transform: translateY(-1px);
  box-shadow: 0 4px 14px rgba(255, 77, 109, 0.35);
}

.btn-change-pw .material-icons {
  font-size: 1.1rem;
}

/* Switch toggle */
.switch {
  position: relative;
  display: inline-block;
  width: 44px;
  height: 24px;
  flex-shrink: 0;
}

.switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.slider {
  position: absolute;
  cursor: pointer;
  inset: 0;
  background-color: #cbd5e1;
  transition: 0.3s;
  border-radius: 24px;
}

.slider:before {
  position: absolute;
  content: "";
  height: 18px;
  width: 18px;
  left: 3px;
  bottom: 3px;
  background-color: white;
  transition: 0.3s;
  border-radius: 50%;
}

input:checked + .slider {
  background-color: #ff4d6d;
}

input:checked + .slider:before {
  transform: translateX(20px);
}

/* 카카오톡 연동 스타일 */
.kakao-section {
  background: #fefce8;
  border: 2px solid #fde047;
  border-radius: 18px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.kakao-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.kakao-title-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  flex: 1;
  min-width: 0;
}

.kakao-logo {
  font-size: 1.6rem;
  background: #fee500;
  width: 40px;
  height: 40px;
  border-radius: 12px;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  flex-shrink: 0;
}

.kakao-badge {
  background: #ca8a04;
  color: #fff;
  font-size: 0.7rem;
  font-weight: 800;
  padding: 2px 8px;
  border-radius: 6px;
}

.kakao-title {
  font-size: 1.05rem;
  font-weight: 900;
  color: #713f12;
  margin: 3px 0 0;
  word-break: keep-all;
  overflow-wrap: break-word;
  line-height: 1.35;
}

.kakao-desc {
  font-size: 0.85rem;
  color: #854d0e;
  line-height: 1.6;
  margin: 0;
}

.kakao-events-box {
  background: #ffffff;
  border: 1px solid #fef08a;
  border-radius: 14px;
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.events-label {
  font-size: 0.82rem;
  font-weight: 800;
  color: #713f12;
}

.events-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 10px;
}

.event-check-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 0.84rem;
  font-weight: 700;
  color: #422006;
  cursor: pointer;
}

.event-check-label input {
  accent-color: #ca8a04;
  width: 17px;
  height: 17px;
}

.kakao-token-grid {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.token-lbl {
  font-size: 0.8rem;
  font-weight: 700;
  color: #713f12;
}

.kakao-btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.btn-kakao-login {
  display: flex;
  align-items: center;
  gap: 6px;
  background: #fee500;
  color: #191919;
  border: none;
  border-radius: 10px;
  padding: 10px 18px;
  font-size: 0.85rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.btn-kakao-test {
  background: #ca8a04;
  color: #ffffff;
  border: none;
  border-radius: 10px;
  padding: 10px 20px;
  font-size: 0.85rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(202, 138, 4, 0.3);
}

.btn-kakao-test:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.kakao-guide-box {
  background: #ffffff;
  border: 1px solid #fef08a;
  border-radius: 12px;
  padding: 14px 16px;
}

.guide-badge-kakao {
  font-size: 0.82rem;
  font-weight: 800;
  color: #854d0e;
  display: block;
  margin-bottom: 8px;
}

.kakao-steps {
  margin: 0;
  padding-left: 18px;
  font-size: 0.8rem;
  color: #422006;
  line-height: 1.7;
}

.kakao-steps b {
  color: #713f12;
}

.insta-link {
  text-decoration: none;
  color: #ff4d6d;
  font-weight: 700;
  transition: opacity 0.15s;
}

.insta-link:hover {
  text-decoration: underline;
  opacity: 0.85;
}

.contact-val {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.btn-mini-call {
  background: #e0f2fe;
  color: #0284c7;
  border: 1px solid #bae6fd;
  border-radius: 6px;
  padding: 3px 8px;
  font-size: 0.74rem;
  font-weight: 700;
  text-decoration: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  transition: background 0.15s;
}

.btn-mini-call:active {
  background: #bae6fd;
}

/* ========================================================
   모바일 최적화 (Mobile-First Optimization, 320px~640px 완전 대응)
   ======================================================== */
@media (max-width: 640px) {
  .admin-dashboard-page {
    padding: 10px 0 96px;
    width: 100%;
    box-sizing: border-box;
    overflow-x: hidden;
  }

  .admin-container {
    padding: 0 10px;
    width: 100%;
    max-width: 100%;
    margin: 0 auto;
    box-sizing: border-box;
    gap: 14px;
  }

  .admin-topbar {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
    padding: 14px 12px;
    border-radius: 18px;
    width: 100%;
    box-sizing: border-box;
  }

  /* 4개 버튼: 모바일에서 2x2 격자 레이아웃으로 줄바꿈/잘림 없이 쾌적하게 */
  .topbar-right {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
    margin-top: 4px;
  }

  .topbar-right button,
  .topbar-right a {
    width: 100%;
    height: 42px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 0 8px;
    font-size: 0.78rem;
    font-weight: 700;
    border-radius: 12px;
    box-sizing: border-box;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .topbar-right .btn-text {
    font-size: 0.76rem;
    font-weight: 700;
  }

  .topbar-right .material-icons {
    font-size: 18px;
  }

  /* KPI 지표 카드: 터치 반응 및 2열 격자 */
  .kpi-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
    width: 100%;
    box-sizing: border-box;
  }

  .kpi-card {
    cursor: pointer;
    padding: 12px 10px;
    border-radius: 14px;
    transition: transform 0.12s ease;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    box-sizing: border-box;
  }

  .kpi-card:active {
    transform: scale(0.96);
  }

  .kpi-icon {
    font-size: 1.25rem;
    width: 36px;
    height: 36px;
  }

  .kpi-value {
    font-size: 1.1rem;
  }

  /* 관리자 탭 가로 스크롤 & 가운데 시야 보장 */
  .admin-tabs {
    overflow-x: auto;
    scrollbar-width: none;
    padding: 6px 4px;
    flex-wrap: nowrap;
    -webkit-overflow-scrolling: touch;
    gap: 6px;
    width: 100%;
    box-sizing: border-box;
  }

  .admin-tabs::-webkit-scrollbar {
    display: none;
  }

  .admin-tabs .tab-btn {
    white-space: nowrap;
    flex-shrink: 0;
    padding: 8px 12px;
    font-size: 0.78rem;
    border-radius: 12px;
  }

  /* 필터 칩 */
  .filter-chips {
    overflow-x: auto;
    scrollbar-width: none;
    flex-wrap: nowrap;
    padding-bottom: 4px;
    -webkit-overflow-scrolling: touch;
    gap: 5px;
    width: 100%;
    box-sizing: border-box;
  }

  .filter-chips::-webkit-scrollbar {
    display: none;
  }

  .filter-chips .chip {
    white-space: nowrap;
    flex-shrink: 0;
    padding: 6px 10px;
    font-size: 0.74rem;
  }

  /* ========================================================
     1) 주문 관리 카드 (320px 줄바꿈/깨짐 완전 해결)
     ======================================================== */
  .admin-order-card {
    padding: 14px 12px;
    border-radius: 18px;
    width: 100%;
    box-sizing: border-box;
  }

  .order-top {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    padding-bottom: 10px;
  }

  .order-id-group {
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    gap: 6px;
  }

  .order-id-txt {
    font-size: 0.88rem;
    font-weight: 800;
  }

  .order-time {
    font-size: 0.74rem;
    color: #8c7e7b;
  }

  .order-top-right {
    display: flex;
    justify-content: flex-start;
    width: 100%;
  }

  .status-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    white-space: nowrap;
    padding: 5px 12px;
    font-size: 0.78rem;
    font-weight: 800;
    border-radius: 8px;
  }

  .order-grid {
    grid-template-columns: 1fr;
    gap: 10px;
    width: 100%;
    box-sizing: border-box;
  }

  .info-sec {
    padding: 12px 10px;
    border-radius: 14px;
  }

  .info-row {
    font-size: 0.82rem;
    gap: 6px;
    word-break: break-all;
  }

  .info-row .lbl {
    min-width: 58px;
    font-size: 0.78rem;
  }

  .order-bottom-bar {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    padding-top: 12px;
  }

  .tracking-input-group {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .tracking-lbl {
    font-size: 0.78rem;
  }

  .tracking-inp {
    width: 100%;
    padding: 10px;
    font-size: 0.82rem;
    box-sizing: border-box;
  }

  .btn-save-track {
    width: 100%;
    height: 38px;
    display: flex;
    align-items: center;
    justify-content: center;
    white-space: nowrap;
    padding: 8px;
    font-size: 0.82rem;
    border-radius: 10px;
  }

  .status-btn-group {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 6px;
  }

  .btn-status {
    width: 100%;
    height: 40px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.82rem;
    border-radius: 10px;
    white-space: nowrap;
  }

  /* ========================================================
     2) 고객문의 관리 카드 (답변 버튼 찌그러짐/줄바꿈 해결)
     ======================================================== */
  .inquiry-card {
    padding: 14px 12px;
    border-radius: 16px;
    width: 100%;
    box-sizing: border-box;
  }

  .inq-top {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }

  .inq-badge-line {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    width: 100%;
  }

  .inq-reply-box {
    margin-top: 10px;
    width: 100%;
    box-sizing: border-box;
  }

  .reply-input-row {
    flex-direction: column;
    gap: 8px;
    width: 100%;
  }

  .reply-inp {
    width: 100%;
    box-sizing: border-box;
    font-size: 0.84rem;
    padding: 10px;
  }

  .btn-save-reply {
    width: 100%;
    height: 40px;
    display: flex;
    align-items: center;
    justify-content: center;
    white-space: nowrap;
    font-size: 0.86rem;
    font-weight: 800;
    border-radius: 10px;
  }

  /* ========================================================
     3) 후기 관리 카드 (1글자씩 세로 붕괴되는 현상 완전 해결)
     ======================================================== */
  .reviews-admin-list {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 100%;
  }

  .rev-admin-row {
    flex-direction: column;
    align-items: stretch;
    gap: 12px;
    padding: 14px 12px;
    border-radius: 16px;
    width: 100%;
    box-sizing: border-box;
  }

  .rev-admin-info {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .rev-admin-top {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    width: 100%;
  }

  .rev-stars {
    white-space: nowrap;
  }

  .rev-prod-name {
    white-space: normal;
    word-break: break-all;
    background: #fff0f3;
    padding: 2px 8px;
    border-radius: 6px;
  }

  .rev-admin-date {
    margin-left: auto;
  }

  .rev-admin-text {
    font-size: 0.85rem;
    line-height: 1.5;
    word-break: break-word;
  }

  .rev-admin-actions {
    width: 100%;
    display: flex;
    gap: 8px;
    border-top: 1px dashed #ebdcd0;
    padding-top: 10px;
  }

  .btn-toggle-vis,
  .btn-del-rev {
    flex: 1;
    height: 38px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.82rem;
    border-radius: 10px;
    white-space: nowrap;
  }

  /* ========================================================
     4) 설정 카드
     ======================================================== */
  .settings-grid {
    grid-template-columns: 1fr;
    gap: 14px;
    width: 100%;
    box-sizing: border-box;
  }

  .setting-card {
    padding: 16px 12px;
    border-radius: 18px;
    width: 100%;
    box-sizing: border-box;
  }

  .form-group-item input {
    width: 100%;
    box-sizing: border-box;
  }

  .btn-save-all-settings {
    width: 100%;
    padding: 14px;
    font-size: 0.95rem;
  }

  /* 💛 카카오톡 알림 카드 모바일 최적화 */
  .kakao-section {
    padding: 14px 12px;
  }

  .kakao-header {
    gap: 8px;
    align-items: flex-start;
  }

  .kakao-logo {
    width: 36px;
    height: 36px;
    font-size: 1.4rem;
    border-radius: 10px;
    flex-shrink: 0;
  }

  .kakao-title {
    font-size: 0.94rem;
    line-height: 1.35;
    word-break: keep-all;
    overflow-wrap: break-word;
  }

  /* ✏️ 주문서 수정 & 🗑️ 삭제 버튼 & 사진 배너 모바일 최적화 */
  .btn-order-edit-top span,
  .btn-order-del-top span {
    display: none;
  }

  .btn-order-edit-top,
  .btn-order-del-top {
    padding: 4px 6px;
  }

  .btn-order-edit,
  .btn-order-del {
    width: 100%;
    height: 38px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 0.84rem;
    margin-top: 4px;
  }

  .photo-banner-body {
    max-height: 140px;
  }

  .order-photo-img {
    max-height: 140px;
  }

  /* 🛍️ 주문서 상품 관리 모바일 최적화 */
  .products-panel-header {
    flex-direction: column;
    align-items: stretch;
  }

  .panel-header-actions {
    width: 100%;
  }

  .btn-add-new-prod,
  .btn-reset-prods {
    flex: 1;
    justify-content: center;
    font-size: 0.8rem;
    padding: 8px 10px;
  }

  .admin-products-grid {
    grid-template-columns: repeat(2, 1fr);
    gap: 10px;
  }

  .prod-card-content {
    padding: 10px;
    gap: 6px;
  }

  .prod-card-name {
    font-size: 0.86rem;
  }

  .prod-card-price {
    font-size: 0.92rem;
  }

  .prod-card-desc {
    display: none;
  }

  .prod-card-actions {
    flex-direction: column;
    gap: 4px;
    padding-top: 6px;
  }

  .btn-toggle-prod,
  .btn-edit-prod,
  .btn-del-prod {
    width: 100%;
    flex: none;
    padding: 6px;
    font-size: 0.74rem;
  }

  /* 📢 공지 & 주문안내 관리 모바일 최적화 (320px~640px 깨짐 완전 방지) */
  .notices-panel-header {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }

  .notice-editor-card {
    padding: 14px 10px;
    border-radius: 14px;
    width: 100%;
    box-sizing: border-box;
  }

  .editor-card-header {
    flex-wrap: wrap;
    gap: 6px 10px;
  }

  .editor-grid-3 {
    grid-template-columns: 1fr !important;
    gap: 10px !important;
    width: 100%;
    box-sizing: border-box;
  }

  .editor-grid-3 .form-group {
    width: 100%;
    box-sizing: border-box;
  }

  .editor-grid-3 .notice-input,
  .editor-grid-3 .form-input {
    width: 100%;
    box-sizing: border-box;
    font-size: 0.86rem;
    padding: 10px 12px;
  }

  .notices-bottom-actions {
    flex-direction: column;
    gap: 8px;
    width: 100%;
  }

  .btn-save-notices-bottom {
    width: 100%;
    justify-content: center;
  }
}

/* 🚚 배송 설정 에디터 스타일 */
.card-notice-shipping {
  border-left: 4px solid #0d9488;
}

.bg-badge-teal {
  background: #0d9488;
  color: #ffffff;
}

.shipping-ctrl-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  flex-wrap: wrap;
}

.btn-shipping-save {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #ff4d6d;
  color: #ffffff;
  border: none;
  padding: 6px 14px;
  border-radius: 8px;
  font-size: 0.82rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 2px 8px rgba(255, 77, 109, 0.25);
  transition: all 0.2s;
}

.btn-shipping-save:hover:not(:disabled) {
  background: #e03254;
  transform: translateY(-1px);
}

.btn-shipping-save:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-shipping-add {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #0d9488;
  color: #ffffff;
  border: none;
  padding: 6px 12px;
  border-radius: 8px;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-shipping-add:hover {
  background: #0f766e;
}

.btn-shipping-reset {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #f0fdfa;
  border: 1px solid #99f6e4;
  color: #0f766e;
  padding: 5px 10px;
  border-radius: 8px;
  font-size: 0.8rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-shipping-reset:hover {
  background: #ccfbf1;
}

.shipping-list-editor {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.shipping-item-card {
  background: #ffffff;
  border: 1px solid #e6f4f2;
  border-radius: 12px;
  padding: 14px 16px;
  box-shadow: 0 2px 8px rgba(13, 148, 136, 0.04);
}

.ship-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  padding-bottom: 6px;
  border-bottom: 1px dashed #d1fae5;
}

.ship-item-num {
  font-size: 0.82rem;
  font-weight: 800;
  color: #0d9488;
}

.btn-ship-del {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  background: transparent;
  border: 1px solid #fecdd3;
  color: #e11d48;
  padding: 2px 8px;
  border-radius: 6px;
  font-size: 0.75rem;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s;
}

.btn-ship-del:hover {
  background: #ffe4e6;
}

.btn-ship-del .material-icons {
  font-size: 14px;
}

.ship-inputs-grid {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: 12px;
}

@media (max-width: 640px) {
  .ship-inputs-grid {
    grid-template-columns: 1fr;
    gap: 8px;
  }
  .making-summary-header {
    padding: 10px 12px;
  }
  .making-summary-title {
    font-size: 0.88rem;
  }
  .making-summary-badge {
    font-size: 0.72rem;
    padding: 2px 6px;
  }
  .making-cards-grid {
    grid-template-columns: 1fr;
    gap: 10px;
  }
  .making-prod-card {
    padding: 10px 12px;
  }
}

/* 초소형 모바일 기기 (iPhone SE, 320px~360px) 세밀 조정 */
@media (max-width: 360px) {
  .making-title-wrap {
    gap: 4px;
  }
  .making-summary-title {
    font-size: 0.82rem;
  }
  .btn-copy-making-list span {
    display: none;
  }
  .btn-copy-making-list {
    padding: 5px 6px;
  }
  .kakao-title {
    font-size: 0.88rem;
  }
  .admin-container {
    padding: 0 6px;
  }

  .admin-topbar {
    padding: 12px 8px;
  }

  .topbar-right button,
  .topbar-right a {
    padding: 0 4px;
    font-size: 0.72rem;
  }

  .topbar-right .btn-text {
    font-size: 0.72rem;
  }

  .kpi-card {
    padding: 10px 6px;
  }

  .kpi-label {
    font-size: 0.72rem;
  }

  .kpi-value {
    font-size: 1rem;
  }
}

/* ==========================================================================
 * 🎁 구매자 통계 & 단골 사은품 관리 스타일
 * ========================================================================== */
.buyers-stats-header-card {
  background: #ffffff;
  border: 1px solid #ebdcd0;
  border-radius: 20px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
  margin-bottom: 16px;
}

.buyers-threshold-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.threshold-title-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.threshold-icon {
  font-size: 1.8rem;
  background: #fff1f2;
  width: 46px;
  height: 46px;
  border-radius: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.threshold-title {
  margin: 0;
  font-size: 1.08rem;
  font-weight: 800;
  color: #2b1f1d;
}

.threshold-sub {
  margin: 2px 0 0;
  font-size: 0.82rem;
  color: #7b6b67;
}

.threshold-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.threshold-stepper-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
}

.stepper-label {
  font-size: 0.85rem;
  font-weight: 700;
  color: #4a3e3d;
}

.threshold-stepper {
  display: inline-flex;
  align-items: center;
  background: #faf7f2;
  border: 1.5px solid #e2d2c5;
  border-radius: 12px;
  padding: 3px 6px;
  gap: 4px;
}

.step-btn {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: none;
  background: #ffffff;
  color: #2b1f1d;
  font-weight: 800;
  font-size: 1rem;
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.06);
}

.step-btn:hover {
  background: #ff4d6d;
  color: #ffffff;
}

.step-input {
  width: 44px;
  text-align: center;
  border: none;
  background: transparent;
  font-weight: 800;
  font-size: 0.95rem;
  color: #ff4d6d;
  outline: none;
}

.step-unit {
  font-size: 0.82rem;
  font-weight: 700;
  color: #6d5e5b;
  padding-right: 4px;
}

.quick-threshold-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.q-chip {
  background: #faf7f2;
  border: 1px solid #e2d2c5;
  border-radius: 10px;
  padding: 6px 10px;
  font-size: 0.8rem;
  font-weight: 700;
  color: #6d5e5b;
  cursor: pointer;
}

.q-chip.active {
  background: #fff0f3;
  border-color: #ff4d6d;
  color: #ff4d6d;
}

.buyers-kpi-strip {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}

.b-kpi-item {
  background: #faf7f2;
  border: 1px solid #ebdcd0;
  border-radius: 14px;
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.b-kpi-item.highlight-pink { background: #fff5f7; border-color: #ffd6de; }
.b-kpi-item.highlight-amber { background: #fffbeb; border-color: #fde68a; }
.b-kpi-item.highlight-green { background: #f0fdf4; border-color: #bbf7d0; }

.b-kpi-lbl {
  font-size: 0.78rem;
  font-weight: 700;
  color: #6d5e5b;
}

.b-kpi-val {
  font-size: 1.2rem;
  font-weight: 900;
  color: #2b1f1d;
}

.buyers-filter-bar {
  margin-bottom: 14px;
}

.buyers-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.buyer-stat-card {
  background: #ffffff;
  border: 1.5px solid #ebdcd0;
  border-radius: 18px;
  padding: 16px 18px;
  transition: box-shadow 0.15s ease;
}

.buyer-stat-card.is-gift-given {
  border-color: #bbf7d0;
  background: linear-gradient(135deg, #ffffff 0%, #f6fef9 100%);
}

.buyer-card-main {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 14px;
  align-items: flex-start;
}

.buyer-info-col {
  flex: 1;
  min-width: 240px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.buyer-name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.buyer-name {
  font-size: 1.12rem;
  font-weight: 900;
  color: #2b1f1d;
}

.buyer-count-badge {
  background: #ff4d6d;
  color: #ffffff;
  font-size: 0.78rem;
  font-weight: 800;
  padding: 3px 9px;
  border-radius: 10px;
}

.buyer-spent-badge {
  background: #faf7f2;
  border: 1px solid #e2d2c5;
  color: #4a3e3d;
  font-size: 0.78rem;
  font-weight: 800;
  padding: 3px 9px;
  border-radius: 10px;
}

.gift-status-pill {
  font-size: 0.76rem;
  font-weight: 800;
  padding: 3px 9px;
  border-radius: 10px;
}

.gift-status-pill.given {
  background: #dcfce7;
  color: #15803d;
}

.gift-status-pill.pending {
  background: #fef3c7;
  color: #b45309;
}

.buyer-meta-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 0.82rem;
  color: #6d5e5b;
}

.buyer-items-summary {
  font-size: 0.84rem;
  color: #3f3230;
  background: #faf7f2;
  padding: 6px 10px;
  border-radius: 10px;
  width: fit-content;
  max-width: 100%;
}

.gift-detail-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  font-size: 0.82rem;
  color: #166534;
  background: #dcfce7;
  padding: 6px 10px;
  border-radius: 10px;
  width: fit-content;
}

.buyer-actions-col {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}

.btn-gift-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 8px 14px;
  border-radius: 12px;
  border: none;
  background: #ff4d6d;
  color: #ffffff;
  font-size: 0.82rem;
  font-weight: 800;
  cursor: pointer;
}

.btn-gift-toggle.given {
  background: #dcfce7;
  color: #15803d;
  border: 1px solid #86efac;
}

.btn-gift-toggle i,
.btn-gift-config i,
.btn-expand-orders i {
  font-size: 16px;
}

.btn-gift-config,
.btn-expand-orders {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 8px 12px;
  border-radius: 12px;
  border: 1px solid #e2d2c5;
  background: #ffffff;
  color: #4a3e3d;
  font-size: 0.82rem;
  font-weight: 700;
  cursor: pointer;
}

.btn-gift-config:hover,
.btn-expand-orders:hover {
  background: #faf7f2;
}

.buyer-orders-history {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed #e2d2c5;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.history-order-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  font-size: 0.8rem;
  background: #faf7f2;
  padding: 8px 12px;
  border-radius: 10px;
}

.h-id { font-weight: 700; color: #2b1f1d; }
.h-date { color: #7b6b67; }
.h-items { flex: 1; color: #3f3230; min-width: 140px; }
.h-amt { font-weight: 800; color: #2b1f1d; }
.h-status { font-weight: 800; }

/* 사은품 상세 설정 모달 */
.gift-modal-overlay {
  position: fixed;
  inset: 0;
  background: rgba(20, 15, 14, 0.55);
  backdrop-filter: blur(4px);
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}

.gift-modal-card {
  background: #ffffff;
  border-radius: 22px;
  width: 100%;
  max-width: 440px;
  overflow: hidden;
  box-shadow: 0 18px 45px rgba(0, 0, 0, 0.2);
}

.gift-modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid #f0e6e0;
}

.gift-modal-header h3 {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
  color: #2b1f1d;
}

.gift-modal-close {
  background: none;
  border: none;
  cursor: pointer;
  color: #7b6b67;
  display: flex;
}

.gift-modal-body {
  padding: 18px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.gift-form-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.gift-form-row label {
  font-size: 0.82rem;
  font-weight: 700;
  color: #4a3e3d;
}

.gift-checkbox-label {
  display: flex !important;
  flex-direction: row !important;
  align-items: center;
  gap: 8px;
  font-size: 0.9rem !important;
  cursor: pointer;
}

.gift-form-row input[type="text"],
.gift-form-row input[type="date"],
.gift-form-row textarea {
  border: 1.5px solid #e2d2c5;
  border-radius: 10px;
  padding: 9px 12px;
  font-size: 0.88rem;
  outline: none;
}

.gift-form-row input:focus,
.gift-form-row textarea:focus {
  border-color: #ff4d6d;
}

.gift-modal-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 14px 20px;
  background: #faf7f2;
  border-top: 1px solid #f0e6e0;
}

.btn-gift-cancel {
  padding: 8px 16px;
  border-radius: 10px;
  border: 1px solid #e2d2c5;
  background: #ffffff;
  color: #4a3e3d;
  font-weight: 700;
  cursor: pointer;
}

.btn-gift-save {
  padding: 8px 18px;
  border-radius: 10px;
  border: none;
  background: #ff4d6d;
  color: #ffffff;
  font-weight: 800;
  cursor: pointer;
}

@media (max-width: 640px) {
  .buyers-kpi-strip {
    grid-template-columns: repeat(2, 1fr);
  }
}

/* ==========================================================================
 * 🎁 사은품 카탈로그 & 수량 조건 설정 스타일
 * ========================================================================== */
.gift-config-master-grid {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 16px;
  margin-bottom: 18px;
}

@media (max-width: 820px) {
  .gift-config-master-grid {
    grid-template-columns: 1fr;
  }
}

.gift-config-card {
  background: #ffffff;
  border: 1.5px solid #ebdcd0;
  border-radius: 20px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.gc-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 10px;
}

.gc-title {
  margin: 0;
  font-size: 1.02rem;
  font-weight: 800;
  color: #2b1f1d;
}

.gc-sub {
  margin: 2px 0 0;
  font-size: 0.78rem;
  color: #7b6b67;
}

.btn-gc-add {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  background: #ff4d6d;
  color: #ffffff;
  border: none;
  border-radius: 10px;
  padding: 7px 12px;
  font-size: 0.8rem;
  font-weight: 800;
  cursor: pointer;
}

.btn-gc-add.rule {
  background: #2b1f1d;
}

.btn-gc-add i {
  font-size: 16px;
}

.gc-empty {
  background: #faf7f2;
  border: 1px dashed #d8c6b8;
  border-radius: 12px;
  padding: 20px 14px;
  text-align: center;
  font-size: 0.82rem;
  color: #7b6b67;
}

.gc-items-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gc-item-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: #faf7f2;
  border: 1px solid #ebdcd0;
  border-radius: 12px;
}

.gc-item-row.inactive {
  opacity: 0.55;
}

.gc-thumb {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  background: #fff0f3;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  flex-shrink: 0;
  font-size: 1.3rem;
}

.gc-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.gc-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.gc-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.gc-name {
  font-size: 0.88rem;
  font-weight: 800;
  color: #2b1f1d;
}

.gc-status-tag {
  font-size: 0.7rem;
  font-weight: 800;
  padding: 2px 6px;
  border-radius: 6px;
}

.gc-status-tag.on {
  background: #dcfce7;
  color: #15803d;
}

.gc-status-tag.off {
  background: #f3f4f6;
  color: #6b7280;
}

.gc-desc {
  font-size: 0.76rem;
  color: #6d5e5b;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gc-actions {
  display: flex;
  gap: 4px;
}

.btn-gc-mini {
  background: #ffffff;
  border: 1px solid #d8c6b8;
  border-radius: 8px;
  padding: 4px 8px;
  font-size: 0.75rem;
  font-weight: 700;
  color: #4a3e3d;
  cursor: pointer;
}

.btn-gc-mini.del {
  color: #dc2626;
  border-color: #fecaca;
}

.gc-rules-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gc-rule-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  background: #faf7f2;
  border: 1px solid #ebdcd0;
  border-radius: 12px;
  padding: 8px 10px;
}

.rule-input-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.rule-num-input {
  width: 52px;
  text-align: center;
  border: 1.5px solid #d8c6b8;
  border-radius: 8px;
  padding: 5px 4px;
  font-size: 0.88rem;
  font-weight: 800;
  color: #ff4d6d;
  background: #ffffff;
}

.rule-txt {
  font-size: 0.82rem;
  font-weight: 700;
  color: #4a3e3d;
}

.btn-rule-del {
  background: none;
  border: none;
  color: #dc2626;
  cursor: pointer;
  display: flex;
  padding: 4px;
}

.gc-rules-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: auto;
  padding-top: 6px;
}

.btn-gc-save-rules {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: #10b981;
  color: #ffffff;
  border: none;
  border-radius: 10px;
  padding: 8px 16px;
  font-size: 0.84rem;
  font-weight: 800;
  cursor: pointer;
}

.btn-gc-save-rules i {
  font-size: 16px;
}

.gc-img-upload-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.gc-img-preview {
  position: relative;
  width: 60px;
  height: 60px;
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid #e2d2c5;
}

.gc-img-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.gc-img-clear {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: none;
  background: rgba(0, 0, 0, 0.65);
  color: #ffffff;
  font-size: 10px;
  cursor: pointer;
}

.gc-upload-btn {
  display: inline-flex !important;
  flex-direction: row !important;
  align-items: center;
  gap: 6px;
  padding: 8px 14px;
  background: #faf7f2;
  border: 1.5px dashed #d8c6b8;
  border-radius: 10px;
  cursor: pointer;
  font-size: 0.82rem;
  font-weight: 700;
  color: #4a3e3d;
}

/* 📱 360px ~ 540px 모바일 사은품·구매자 통계 탭 정밀 반응형 최적화 */
@media (max-width: 540px) {
  .gift-config-master-grid {
    gap: 12px;
    margin-bottom: 14px;
  }

  .gift-config-card,
  .buyers-stats-header-card {
    padding: 14px 12px;
    border-radius: 16px;
    min-width: 0;
  }

  .gc-head {
    gap: 8px;
  }

  .gc-title {
    font-size: 0.94rem;
  }

  .gc-sub {
    font-size: 0.74rem;
  }

  .btn-gc-add {
    padding: 6px 10px;
    font-size: 0.76rem;
  }

  .gc-item-row {
    flex-wrap: wrap;
    padding: 10px;
    gap: 8px;
  }

  .gc-desc {
    white-space: normal;
    line-height: 1.35;
  }

  .gc-actions {
    width: 100%;
    justify-content: flex-end;
    padding-top: 6px;
    border-top: 1px dashed #e6d8cd;
    gap: 6px;
  }

  .btn-gc-mini {
    padding: 5px 10px;
    font-size: 0.74rem;
  }

  .gc-rule-row {
    padding: 8px;
    gap: 6px;
  }

  .rule-input-group {
    flex: 1;
    min-width: 0;
    gap: 4px;
  }

  .rule-num-input {
    width: 42px;
    padding: 4px 2px;
    font-size: 0.82rem;
  }

  .rule-txt {
    font-size: 0.76rem;
  }

  .gc-rules-footer {
    width: 100%;
  }

  .btn-gc-save-rules {
    width: 100%;
    justify-content: center;
    padding: 10px 14px;
    font-size: 0.84rem;
  }

  .threshold-title-row {
    align-items: flex-start;
    gap: 10px;
  }

  .threshold-icon {
    width: 38px;
    height: 38px;
    font-size: 1.35rem;
    flex-shrink: 0;
  }

  .threshold-title {
    font-size: 0.94rem;
  }

  .threshold-sub {
    font-size: 0.74rem;
    line-height: 1.35;
  }

  .threshold-controls {
    width: 100%;
    gap: 8px;
  }

  .threshold-stepper-wrap {
    width: 100%;
    justify-content: space-between;
  }

  .buyers-kpi-strip {
    grid-template-columns: repeat(2, 1fr);
    gap: 8px;
  }

  .b-kpi-item {
    padding: 10px;
  }

  .b-kpi-val {
    font-size: 1.05rem;
  }

  .buyers-filter-bar {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }

  .buyers-filter-bar .filter-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .buyers-filter-bar .search-box {
    width: 100%;
    max-width: 100%;
  }

  .buyer-stat-card {
    padding: 12px;
    border-radius: 14px;
  }

  .buyer-info-col {
    min-width: 0;
    width: 100%;
  }

  .buyer-actions-col {
    width: 100%;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }

  .btn-gift-toggle {
    grid-column: 1 / -1;
    justify-content: center;
    padding: 9px 10px;
  }

  .btn-gift-config,
  .btn-expand-orders {
    justify-content: center;
    padding: 7px 8px;
    font-size: 0.76rem;
  }
}

@media (max-width: 380px) {
  .gift-config-card,
  .buyers-stats-header-card {
    padding: 12px 10px;
  }

  .rule-num-input {
    width: 36px;
    font-size: 0.78rem;
  }

  .rule-txt {
    font-size: 0.72rem;
  }

  .q-chip {
    padding: 5px 8px;
    font-size: 0.74rem;
  }
}

/* 🔔 홈페이지 공지 팝업 관리 카드 */
.popup-admin-card {
  margin-bottom: 20px;
  padding: 18px 20px;
  border-color: #ffd6e2;
  box-shadow: 0 8px 24px rgba(255, 77, 109, 0.07);
}

.popup-admin-card.is-collapsed {
  padding: 14px 18px;
}

.popup-admin-card.is-collapsed .popup-admin-header {
  padding-bottom: 0;
  border-bottom: none;
}

.popup-admin-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding-bottom: 14px;
  border-bottom: 1px dashed #f2dfe4;
}

.popup-admin-title-wrap {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  flex: 1;
  min-width: 0;
}

.popup-admin-title-wrap.clickable {
  cursor: pointer;
}

.popup-header-controls {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.btn-popup-collapse {
  padding: 7px 12px;
  border-radius: 999px;
  border: 1.5px solid #ffd0df;
  background: #fff5f8;
  color: #d6336c;
  font-size: 0.78rem;
  font-weight: 800;
  cursor: pointer;
  white-space: nowrap;
  transition: background 0.15s ease, transform 0.15s ease;
}

.btn-popup-collapse:hover {
  background: #ffe6ee;
}

.popup-collapsible-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.popup-toggle-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  background: #fdf6f8;
  border: 1px solid #f7dce5;
  padding: 6px 10px;
  border-radius: 999px;
}

.popup-toggle-label {
  font-size: 0.74rem;
  font-weight: 800;
  color: #9b888e;
  min-width: 24px;
  text-align: center;
}

.popup-toggle-label.on {
  color: #ff4d6d;
}

.popup-workspace {
  display: grid;
  grid-template-columns: 1.35fr 0.95fr;
  gap: 18px;
  align-items: start;
}

.popup-form-col {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.popup-admin-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.popup-field {
  display: flex;
  flex-direction: column;
}

.popup-label {
  font-size: 0.8rem;
  font-weight: 800;
  color: #4f3a41;
}

.popup-preview-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.preview-caption {
  font-size: 0.78rem;
  font-weight: 800;
  color: #8c7875;
}

.popup-mini-stage {
  background: linear-gradient(145deg, #6e5960 0%, #4b3a40 100%);
  border-radius: 16px;
  padding: 18px 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: opacity 0.2s ease;
}

.popup-mini-stage.dimmed {
  opacity: 0.55;
}

.popup-mini-card {
  position: relative;
  width: 100%;
  background: linear-gradient(180deg, #fff8fa 0%, #ffffff 36%);
  border: 1.5px solid #ffd8e4;
  border-radius: 16px;
  padding: 16px 14px 0;
  text-align: center;
  box-shadow: 0 12px 28px rgba(0, 0, 0, 0.22);
  overflow: hidden;
}

.popup-mini-x {
  position: absolute;
  top: 8px;
  right: 10px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #ffe8ef;
  color: #b4476b;
  font-size: 10px;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
}

.popup-mini-badge {
  display: inline-block;
  padding: 3px 9px;
  border-radius: 999px;
  background: #ffe3ec;
  color: #d6336c;
  font-size: 0.68rem;
  font-weight: 800;
  margin-bottom: 6px;
}

.popup-mini-title {
  font-size: 0.92rem;
  font-weight: 800;
  color: #36252b;
  margin-bottom: 8px;
  word-break: keep-all;
}

.popup-mini-body {
  background: #fff9fb;
  border: 1px solid #ffe5ee;
  border-radius: 10px;
  padding: 10px;
  font-size: 0.74rem;
  line-height: 1.5;
  color: #4f3a41;
  text-align: left;
  white-space: pre-line;
  word-break: keep-all;
  max-height: 120px;
  overflow-y: auto;
}

.popup-mini-cta {
  margin-top: 10px;
  padding: 7px 10px;
  border-radius: 10px;
  background: linear-gradient(135deg, #ff7096 0%, #ff477e 100%);
  color: #ffffff;
  font-size: 0.76rem;
  font-weight: 800;
}

.popup-mini-footer {
  margin: 12px -14px 0;
  display: grid;
  grid-template-columns: 1fr 1fr;
  border-top: 1px solid #f4dde4;
  background: #fffafc;
  font-size: 0.7rem;
  font-weight: 700;
  color: #8a6d76;
}

.popup-mini-footer > span {
  padding: 9px 4px;
}

.popup-mini-footer > span:first-child {
  border-right: 1px solid #f4dde4;
}

.popup-mini-footer .mini-close-txt {
  color: #e03e73;
  font-weight: 800;
}

.popup-admin-actions {
  margin-top: 4px;
  padding-top: 12px;
  border-top: 1px dashed #f2dfe4;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.popup-status-pill {
  font-size: 0.8rem;
  font-weight: 700;
  color: #7d6b71;
  background: #f6eff2;
  padding: 6px 12px;
  border-radius: 999px;
}

.popup-status-pill.active {
  color: #16794c;
  background: #e7f8ef;
}

.btn-save-popup {
  padding: 10px 18px;
  border-radius: 12px;
  border: none;
  background: linear-gradient(135deg, #ff7096 0%, #ff477e 100%);
  color: #ffffff;
  font-size: 0.88rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 6px 14px rgba(255, 71, 126, 0.22);
  transition: transform 0.15s ease, filter 0.15s ease;
}

.btn-save-popup:hover:not(:disabled) {
  filter: brightness(1.03);
  transform: translateY(-1px);
}

.btn-save-popup:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

@media (max-width: 900px) {
  .popup-workspace {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .popup-admin-header {
    flex-direction: column;
    align-items: flex-start;
  }

  .popup-header-controls {
    width: 100%;
    justify-content: flex-end;
  }

  .popup-admin-grid {
    grid-template-columns: 1fr;
  }
}

/* 🗑️ 상품 휴지통 패널 */
.btn-trash-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 9px 13px;
  border-radius: 12px;
  border: 1.5px solid #fecdd3;
  background: #fff1f2;
  color: #be123c;
  font-size: 0.82rem;
  font-weight: 800;
  cursor: pointer;
}

.btn-trash-toggle .material-icons {
  font-size: 17px;
}

.product-trash-panel {
  background: #fff8f9;
  border: 1.5px solid #fecdd3;
  border-radius: 18px;
  padding: 14px 16px;
  margin-bottom: 16px;
}

.trash-panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
}

.trash-panel-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 0.88rem;
  font-weight: 800;
  color: #9f1239;
}

.trash-panel-sub {
  font-size: 0.74rem;
  font-weight: 600;
  color: #881337;
}

.btn-trash-close {
  padding: 5px 10px;
  border-radius: 8px;
  border: 1px solid #fecdd3;
  background: #ffffff;
  color: #9f1239;
  font-size: 0.76rem;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
}

.trash-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.trash-item-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 12px;
  background: #ffffff;
  border: 1px solid #ffe4e6;
}

.trash-item-thumb {
  width: 44px;
  height: 44px;
  border-radius: 8px;
  object-fit: cover;
  flex-shrink: 0;
}

.trash-item-info {
  flex: 1;
  min-width: 0;
}

.trash-item-name {
  font-size: 0.84rem;
  font-weight: 800;
  color: #2b1f1d;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.trash-item-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 0.74rem;
  color: #7c6b67;
}

.trash-ttl {
  color: #e11d48;
  font-weight: 700;
}

.trash-item-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.btn-trash-restore {
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid #bbf7d0;
  background: #ecfdf5;
  color: #047857;
  font-size: 0.76rem;
  font-weight: 800;
  cursor: pointer;
}

.btn-trash-perm-del {
  padding: 6px 10px;
  border-radius: 8px;
  border: 1px solid #fecdd3;
  background: #fff1f2;
  color: #be123c;
  font-size: 0.76rem;
  font-weight: 800;
  cursor: pointer;
}

.gc-header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.btn-gc-preset {
  padding: 7px 11px;
  border-radius: 10px;
  border: 1.5px solid #ffd6e2;
  background: #fff5f8;
  color: #d6336c;
  font-size: 0.76rem;
  font-weight: 800;
  cursor: pointer;
}

.rule-amt-input {
  width: 68px;
  padding: 5px 6px;
  border: 1.5px solid #e2d5c8;
  border-radius: 8px;
  font-size: 0.8rem;
  font-weight: 800;
  text-align: right;
  background: #ffffff;
}

.rule-select-mode {
  padding: 5px 6px;
  border: 1.5px solid #e2d5c8;
  border-radius: 8px;
  font-size: 0.76rem;
  font-weight: 800;
  background: #fff8fa;
  color: #be123c;
}

/* ↕️ 상품 순서 변경 모드 */
.btn-reorder-toggle {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 9px 13px;
  border-radius: 12px;
  border: 1.5px solid #ffd6e2;
  background: #fff5f8;
  color: #d6336c;
  font-size: 0.82rem;
  font-weight: 800;
  cursor: pointer;
}

.btn-reorder-toggle.active {
  background: #ff4d6d;
  border-color: #ff4d6d;
  color: #ffffff;
}

.btn-reorder-toggle .material-icons {
  font-size: 17px;
}

.reorder-mode-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px 16px;
  margin-bottom: 16px;
  border-radius: 16px;
  background: #fff5f8;
  border: 1.5px solid #ffb3c6;
}

.reorder-bar-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.reorder-bar-title {
  font-size: 0.88rem;
  font-weight: 800;
  color: #9f1239;
}

.reorder-bar-desc {
  font-size: 0.76rem;
  color: #881337;
  font-weight: 600;
}

.reorder-bar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.btn-reorder-newest,
.btn-reorder-cancel,
.btn-reorder-save {
  padding: 8px 12px;
  border-radius: 10px;
  font-size: 0.8rem;
  font-weight: 800;
  cursor: pointer;
}

.btn-reorder-newest {
  border: 1px solid #fed7aa;
  background: #fff7ed;
  color: #c2410c;
}

.btn-reorder-cancel {
  border: 1px solid #e2d5c8;
  background: #ffffff;
  color: #6b5a56;
}

.btn-reorder-save {
  border: none;
  background: linear-gradient(135deg, #ff7096 0%, #ff4d6d 100%);
  color: #ffffff;
  box-shadow: 0 4px 10px rgba(255, 77, 109, 0.22);
}

.btn-reorder-save:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.admin-prod-card.is-reorder-card {
  cursor: grab;
  border-color: #ffb3c6;
}

.prod-order-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  padding: 4px 9px;
  border-radius: 999px;
  background: rgba(43, 31, 29, 0.84);
  color: #ffffff;
  font-size: 0.78rem;
  font-weight: 800;
}

.prod-reorder-controls {
  display: grid;
  grid-template-columns: 1fr 1.2fr 1fr;
  gap: 6px;
  margin-top: 8px;
}

.btn-order-step,
.btn-order-top {
  padding: 7px 6px;
  border-radius: 10px;
  border: 1.5px solid #ffd6e2;
  background: #fff8fa;
  color: #be123c;
  font-size: 0.78rem;
  font-weight: 800;
  cursor: pointer;
}

.btn-order-step:disabled,
.btn-order-top:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
</style>
