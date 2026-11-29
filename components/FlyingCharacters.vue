<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue";

interface FlyerState {
  id: string;
  src: string;
  alt: string;
  widthClass: string;
  sfx?: string;
  visible: boolean;
  topPx: number;
  direction: "ltr" | "rtl";
  durationSec: number;
  bobDelaySec: number;
  flightKey: number;
}

const flyers = ref<FlyerState[]>([
  {
    id: "usagi",
    src: "/images/characters/usagi.png",
    alt: "우사기",
    widthClass: "sprite-usagi",
    visible: false,
    topPx: 4,
    direction: "ltr",
    durationSec: 13,
    bobDelaySec: 0,
    flightKey: 0,
  },
  {
    id: "hachiware",
    src: "/images/characters/hachiware.png",
    alt: "하치와레",
    widthClass: "sprite-hachi",
    sfx: "피이—잉",
    visible: false,
    topPx: 14,
    direction: "rtl",
    durationSec: 15,
    bobDelaySec: -0.6,
    flightKey: 0,
  },
  {
    id: "chiikawa",
    src: "/images/characters/chiikawa.png",
    alt: "치이카와",
    widthClass: "sprite-chii",
    visible: false,
    topPx: 8,
    direction: "ltr",
    durationSec: 17,
    bobDelaySec: -1.1,
    flightKey: 0,
  },
]);

const timers: ReturnType<typeof setTimeout>[] = [];

const scheduleNextFlight = (index: number, initialDelayMs?: number) => {
  const waitMs =
    initialDelayMs !== undefined
      ? initialDelayMs
      : 1200 + Math.floor(Math.random() * 4200); // 1.2초 ~ 5.4초 불규칙 대기

  const t = setTimeout(() => {
    const f = flyers.value[index];
    if (!f) return;

    // 🎲 매 비행마다 화면 전체(상/중/하단 12vh ~ 78vh), 방향(좌->우 / 우->좌), 속도 랜덤 결정
    f.topPx = 12 + Math.floor(Math.random() * 66); // vh 단위로 사용
    f.direction = Math.random() > 0.45 ? "ltr" : "rtl";
    f.durationSec = 10 + Math.floor(Math.random() * 8); // 10초 ~ 17초
    f.flightKey += 1;
    f.visible = true;

    // 비행 완료 후 잠시 숨겼다가 다음 불규칙 비행 예약
    const endTimer = setTimeout(() => {
      f.visible = false;
      scheduleNextFlight(index);
    }, f.durationSec * 1000 + 150);
    timers.push(endTimer);
  }, waitMs);

  timers.push(t);
};

onMounted(() => {
  // 초기 등장 타이밍도 각 캐릭터별로 다르게 (0.2초, 2.4초, 4.8초 등 불규칙)
  scheduleNextFlight(0, 200);
  scheduleNextFlight(1, 2200 + Math.floor(Math.random() * 1500));
  scheduleNextFlight(2, 4500 + Math.floor(Math.random() * 2000));
});

onBeforeUnmount(() => {
  timers.forEach((t) => clearTimeout(t));
});
</script>

<template>
  <div class="flying-characters-layer" aria-hidden="true">
    <template v-for="f in flyers" :key="f.id">
      <div
        v-if="f.visible"
        :key="`${f.id}-${f.flightKey}`"
        class="single-flyer"
        :class="f.direction === 'ltr' ? 'fly-ltr' : 'fly-rtl'"
        :style="{
          top: `${f.topPx}vh`,
          animationDuration: `${f.durationSec}s`,
        }"
      >
        <div class="char-bob" :style="{ animationDelay: `${f.bobDelaySec}s` }">
          <img
            :src="f.src"
            :alt="f.alt"
            class="dot-sprite"
            :class="[f.widthClass, { 'flip-x': f.direction === 'rtl' }]"
            decoding="async"
          />
          <span v-if="f.sfx" class="sfx-txt">{{ f.sfx }}</span>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
/* 사용자가 보고 있는 전체 화면(뷰포트)을 가로질러 날아다니되 클릭은 100% 통과 */
.flying-characters-layer {
  position: fixed;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
  z-index: 35;
}

.single-flyer {
  position: absolute;
  left: 0;
  will-change: transform;
  opacity: 0.85;
}

.fly-ltr {
  animation-name: flightLTR;
  animation-timing-function: linear;
  animation-fill-mode: forwards;
}

.fly-rtl {
  animation-name: flightRTL;
  animation-timing-function: linear;
  animation-fill-mode: forwards;
}

.char-bob {
  display: flex;
  flex-direction: column;
  align-items: center;
  animation: bobbing 1.7s ease-in-out infinite;
}

.dot-sprite {
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  height: auto;
  filter: drop-shadow(0 2px 4px rgba(43, 31, 29, 0.12));
}

.dot-sprite.flip-x {
  transform: scaleX(-1);
}

.sprite-usagi {
  width: 50px;
}

.sprite-hachi {
  width: 42px;
}

.sprite-chii {
  width: 36px;
}

.sfx-txt {
  font-size: 8px;
  font-weight: 800;
  color: #8c7a76;
  margin-top: -1px;
  letter-spacing: 0.5px;
  opacity: 0.8;
}

@keyframes bobbing {
  0%, 100% {
    transform: translateY(0px) rotate(-2deg);
  }
  50% {
    transform: translateY(-7px) rotate(2deg);
  }
}

@keyframes flightLTR {
  0% {
    transform: translate3d(-90px, 0px, 0);
  }
  30% {
    transform: translate3d(30vw, 18px, 0);
  }
  65% {
    transform: translate3d(68vw, -16px, 0);
  }
  100% {
    transform: translate3d(calc(100vw + 90px), 6px, 0);
  }
}

@keyframes flightRTL {
  0% {
    transform: translate3d(calc(100vw + 90px), 6px, 0);
  }
  35% {
    transform: translate3d(65vw, -18px, 0);
  }
  70% {
    transform: translate3d(28vw, 16px, 0);
  }
  100% {
    transform: translate3d(-90px, 0px, 0);
  }
}

@media (max-width: 480px) {
  .sprite-usagi {
    width: 44px;
  }
  .sprite-hachi {
    width: 36px;
  }
  .sprite-chii {
    width: 32px;
  }
}
</style>
