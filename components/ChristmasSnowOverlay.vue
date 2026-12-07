<script setup lang="ts">
import { computed } from "vue";
import { useKnittingStore } from "~/stores/useKnittingStore";

interface Snowflake {
  id: number;
  leftPct: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  swayPx: number;
  opacity: number;
  isCrystal: boolean;
}

const store = useKnittingStore();

const isSnowEnabled = computed(() => store.settings.christmasSnowEnabled !== false);

// 결정론적 시드 기반 눈송이 28개 (SSR/CSR 하이드레이션 불일치 방지 & 가벼운 GPU 애니메이션)
const snowflakes: Snowflake[] = Array.from({ length: 28 }, (_, i) => {
  const seed = (i * 37 + 13) % 100;
  const seed2 = (i * 53 + 29) % 100;
  return {
    id: i,
    leftPct: (i * 3.6 + (seed % 5)) % 98,
    sizePx: i % 4 === 0 ? 13 + (seed % 4) : 6 + (seed % 5),
    durationSec: 9 + (seed2 % 7),
    delaySec: -((seed / 100) * 14),
    swayPx: (i % 2 === 0 ? 1 : -1) * (14 + (seed % 20)),
    opacity: 0.55 + (seed2 % 35) / 100,
    isCrystal: i % 4 === 0,
  };
});
</script>

<template>
  <div v-if="isSnowEnabled" class="christmas-snow-layer" aria-hidden="true">
    <div
      v-for="flake in snowflakes"
      :key="flake.id"
      class="snowflake-wrap"
      :style="{
        left: `${flake.leftPct}%`,
        animationDuration: `${flake.durationSec}s`,
        animationDelay: `${flake.delaySec}s`,
        '--sway-x': `${flake.swayPx}px`,
      }"
    >
      <span
        v-if="flake.isCrystal"
        class="snow-crystal"
        :style="{
          fontSize: `${flake.sizePx}px`,
          opacity: flake.opacity,
        }"
      >
        ❄
      </span>
      <span
        v-else
        class="snow-dot"
        :style="{
          width: `${flake.sizePx}px`,
          height: `${flake.sizePx}px`,
          opacity: flake.opacity,
        }"
      />
    </div>
  </div>
</template>

<style scoped>
.christmas-snow-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  contain: layout style paint;
  z-index: 34;
}

@media (prefers-reduced-motion: reduce) {
  .christmas-snow-layer {
    display: none;
  }
}

.snowflake-wrap {
  position: absolute;
  top: -28px;
  will-change: transform;
  animation-name: snowFallSway;
  animation-timing-function: linear;
  animation-iteration-count: infinite;
}

/* 밝은 크림색 배경에서도 은은하고 선명하게 보이도록 아이스 블루/화이트 그라데이션과 그림자 적용 */
.snow-dot {
  display: block;
  border-radius: 9999px;
  background: radial-gradient(circle at 35% 35%, #ffffff 0%, #dbeafe 65%, #bfdbfe 100%);
  box-shadow: 0 1px 4px rgba(100, 149, 237, 0.38);
}

.snow-crystal {
  display: block;
  line-height: 1;
  color: #93c5fd;
  text-shadow: 0 0 4px rgba(255, 255, 255, 0.95), 0 1px 3px rgba(59, 130, 246, 0.35);
  user-select: none;
}

@keyframes snowFallSway {
  0% {
    transform: translate3d(0, -30px, 0) rotate(0deg);
  }
  25% {
    transform: translate3d(var(--sway-x, 18px), 26vh, 0) rotate(90deg);
  }
  50% {
    transform: translate3d(calc(var(--sway-x, 18px) * -0.5), 54vh, 0) rotate(180deg);
  }
  75% {
    transform: translate3d(calc(var(--sway-x, 18px) * 0.8), 82vh, 0) rotate(270deg);
  }
  100% {
    transform: translate3d(0, 108vh, 0) rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .christmas-snow-layer {
    display: none;
  }
}
</style>
