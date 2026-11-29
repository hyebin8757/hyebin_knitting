<script setup lang="ts">
import { ref, computed } from "vue";

const props = withDefaults(
  defineProps<{
    images?: string[];
    fallbackImage?: string;
    alt?: string;
    badgeText?: string;
    badgeColor?: string;
    aspectRatio?: string; // 예: "1/1", "4/3"
    showArrows?: boolean;
    showDots?: boolean;
    showCounter?: boolean;
    showZoomButton?: boolean;
  }>(),
  {
    images: () => [],
    fallbackImage: "/images/products/apple.jpg",
    alt: "뜨개옷 상품 사진",
    badgeText: "",
    badgeColor: "#ff4d6d",
    aspectRatio: "1/1",
    showArrows: true,
    showDots: true,
    showCounter: true,
    showZoomButton: true,
  }
);

const emit = defineEmits<{
  (e: "click", event: MouseEvent | TouchEvent): void;
  (e: "change", index: number): void;
  (e: "zoom", data: { index: number; images: string[] }): void;
}>();

// 표시할 실제 이미지 목록 (최소 1개)
const displayImages = computed(() => {
  if (props.images && props.images.length > 0) {
    return props.images.filter((img) => !!img && img.trim().length > 0);
  }
  return [props.fallbackImage];
});

const hasMultiple = computed(() => displayImages.value.length > 1);
const currentIndex = ref(0);

// 슬라이드 이동
const goTo = (index: number) => {
  const len = displayImages.value.length;
  if (len === 0) return;
  currentIndex.value = (index + len) % len;
  emit("change", currentIndex.value);
};

const prev = () => goTo(currentIndex.value - 1);
const next = () => goTo(currentIndex.value + 1);

// 터치 스와이프 감지 상태
let touchStartX = 0;
let touchStartY = 0;
let touchEndX = 0;
let touchEndY = 0;
let isSwiping = false;

const onTouchStart = (e: TouchEvent) => {
  if (!hasMultiple.value) return;
  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
  touchEndX = touchStartX;
  touchEndY = touchStartY;
  isSwiping = false;
};

const onTouchMove = (e: TouchEvent) => {
  if (!hasMultiple.value) return;
  touchEndX = e.touches[0].clientX;
  touchEndY = e.touches[0].clientY;
  const deltaX = Math.abs(touchEndX - touchStartX);
  const deltaY = Math.abs(touchEndY - touchStartY);

  // 수평 제스처가 수직 스크롤보다 크면 스와이프로 판단하고 수직 스크롤 방지
  if (deltaX > deltaY && deltaX > 15) {
    isSwiping = true;
    e.preventDefault();
  }
};

const onTouchEnd = (e: TouchEvent) => {
  if (!hasMultiple.value) return;
  const diffX = touchEndX - touchStartX;
  const diffY = Math.abs(touchEndY - touchStartY);

  // 35px 이상 좌우로 밀었을 때 스와이프 전환
  if (Math.abs(diffX) > 35 && diffY < 60) {
    if (diffX < 0) {
      next();
    } else {
      prev();
    }
  }
};

// 🔍 사진 확대보기 트리거
const triggerZoom = (e: Event) => {
  e.preventDefault();
  e.stopPropagation();
  emit("zoom", {
    index: currentIndex.value,
    images: displayImages.value,
  });
};

// 탭/클릭 핸들러: 드래그/스와이프가 아니었을 때만 상위 클릭 이벤트 전파
const handleClick = (e: MouseEvent) => {
  if (isSwiping) {
    isSwiping = false;
    e.stopPropagation();
    return;
  }
  emit("click", e);
};
</script>

<template>
  <div
    class="product-image-swipe"
    :style="{ aspectRatio: aspectRatio }"
    @touchstart="onTouchStart"
    @touchmove="onTouchMove"
    @touchend="onTouchEnd"
    @click="handleClick"
  >
    <!-- 이미지 트랙 (트랜지션 효과) -->
    <div
      class="swipe-track"
      :style="{ transform: `translateX(-${currentIndex * 100}%)` }"
    >
      <div
        v-for="(img, idx) in displayImages"
        :key="idx"
        class="swipe-slide"
      >
        <img
          :src="img"
          :alt="`${alt} ${idx + 1}`"
          class="slide-img"
          loading="lazy"
          decoding="async"
        />
      </div>
    </div>

    <!-- 라벨 뱃지 (BEST, HOT, 추천 등) -->
    <span
      v-if="badgeText"
      class="swipe-badge"
      :style="{ backgroundColor: badgeColor }"
      @click.stop
      @touchstart.stop
      @touchend.stop
    >
      {{ badgeText }}
    </span>

    <!-- 우측 상단 컨트롤 바 (카운터 뱃지 + 🔍 확대보기 버튼) -->
    <div class="swipe-top-controls" @click.stop @touchstart.stop @touchend.stop>
      <!-- 다중 사진 카운터 뱃지 (예: 1 / 3) -->
      <span
        v-if="hasMultiple && showCounter"
        class="swipe-counter font-mono"
      >
        {{ currentIndex + 1 }} / {{ displayImages.length }}
      </span>

      <!-- 🔍 확대보기 버튼 -->
      <button
        v-if="showZoomButton"
        type="button"
        class="swipe-btn-zoom"
        aria-label="사진 확대보기"
        title="사진 크게보기"
        @click.stop.prevent="triggerZoom"
        @touchstart.stop
        @touchend.stop
      >
        <i class="material-icons">zoom_in</i>
      </button>
    </div>

    <!-- 좌우 이동 화살표 (크기 확대 및 상위 클릭 전파 차단) -->
    <template v-if="hasMultiple && showArrows">
      <button
        type="button"
        class="swipe-nav btn-prev"
        aria-label="이전 사진"
        @click.stop.prevent="prev"
        @touchstart.stop
        @touchend.stop
      >
        ‹
      </button>
      <button
        type="button"
        class="swipe-nav btn-next"
        aria-label="다음 사진"
        @click.stop.prevent="next"
        @touchstart.stop
        @touchend.stop
      >
        ›
      </button>
    </template>

    <!-- 하단 도트 인디케이터 (● ○ ○) -->
    <div
      v-if="hasMultiple && showDots"
      class="swipe-dots"
      @click.stop
      @touchstart.stop
      @touchend.stop
    >
      <button
        v-for="(_, dotIdx) in displayImages"
        :key="`dot-${dotIdx}`"
        type="button"
        class="swipe-dot"
        :class="{ active: currentIndex === dotIdx }"
        :aria-label="`${dotIdx + 1}번 사진으로 이동`"
        @click.stop.prevent="goTo(dotIdx)"
        @touchstart.stop
        @touchend.stop
      ></button>
    </div>
  </div>
</template>

<style scoped>
.product-image-swipe {
  position: relative;
  width: 100%;
  overflow: hidden;
  border-radius: 14px;
  background: #f7f3ee;
  user-select: none;
  touch-action: pan-y;
  cursor: pointer;
}

.swipe-track {
  display: flex;
  width: 100%;
  height: 100%;
  transition: transform 0.28s cubic-bezier(0.25, 1, 0.5, 1);
  will-change: transform;
}

.swipe-slide {
  flex: 0 0 100%;
  width: 100%;
  height: 100%;
  position: relative;
}

.slide-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  pointer-events: none;
}

/* 뱃지 */
.swipe-badge {
  position: absolute;
  top: 8px;
  left: 8px;
  color: #ffffff;
  font-size: 0.68rem;
  font-weight: 800;
  padding: 2.5px 7px;
  border-radius: 6px;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.2);
  z-index: 2;
  pointer-events: none;
}

/* 상단 컨트롤 바 (카운터 뱃지 + 돋보기 버튼) */
.swipe-top-controls {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  align-items: center;
  gap: 5px;
  z-index: 3;
}

/* 카운터 뱃지 (1 / 3) */
.swipe-counter {
  background: rgba(43, 31, 29, 0.7);
  color: #ffffff;
  font-size: 0.64rem;
  font-weight: 700;
  padding: 2px 7px;
  border-radius: 10px;
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  pointer-events: none;
}

/* 🔍 확대보기 버튼 */
.swipe-btn-zoom {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.9);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  border: 1px solid rgba(235, 220, 208, 0.8);
  color: #4a3431;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  box-shadow: 0 2px 6px rgba(43, 31, 29, 0.2);
  transition: all 0.15s;
  padding: 0;
}

.swipe-btn-zoom .material-icons {
  font-size: 17px;
  color: #2b1f1d;
}

.swipe-btn-zoom:hover {
  background: #ff4d6d;
  border-color: #ff4d6d;
}

.swipe-btn-zoom:hover .material-icons {
  color: #ffffff;
}

/* 화살표 네비게이션 (크기 확대 및 손쉬운 터치) */
.swipe-nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  border: 1.5px solid rgba(235, 220, 208, 0.9);
  color: #3f2f2c;
  font-size: 1.35rem;
  font-weight: 800;
  line-height: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 4;
  box-shadow: 0 3px 8px rgba(43, 31, 29, 0.25);
  transition: all 0.15s;
  padding: 0;
  opacity: 0.95;
  touch-action: manipulation;
}

/* 터치 히트박스 확장 (주변 8px 영역까지 터치 감지) */
.swipe-nav::before {
  content: "";
  position: absolute;
  top: -8px;
  bottom: -8px;
  left: -8px;
  right: -8px;
}

.swipe-nav:hover {
  background: #ffffff;
  color: #ff4d6d;
  opacity: 1;
  transform: translateY(-50%) scale(1.12);
  box-shadow: 0 4px 12px rgba(255, 77, 109, 0.3);
}

.btn-prev {
  left: 6px;
  padding-right: 2px;
}

.btn-next {
  right: 6px;
  padding-left: 2px;
}

/* 도트 인디케이터 */
.swipe-dots {
  position: absolute;
  bottom: 6px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 4px;
  z-index: 2;
  padding: 3px 6px;
  background: rgba(43, 31, 29, 0.45);
  border-radius: 10px;
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
}

.swipe-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.6);
  border: none;
  padding: 0;
  cursor: pointer;
  transition: all 0.2s;
}

.swipe-dot.active {
  width: 14px;
  border-radius: 4px;
  background: #ff4d6d;
}

@media (max-width: 480px) {
  .swipe-nav {
    width: 30px;
    height: 30px;
    font-size: 1.25rem;
  }
  .swipe-btn-zoom {
    width: 25px;
    height: 25px;
  }
  .swipe-btn-zoom .material-icons {
    font-size: 16px;
  }
}
</style>
