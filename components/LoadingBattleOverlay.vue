<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue";
import { useRoute } from "vue-router";

const route = useRoute();

const isVisible = ref(false);
const isFadingOut = ref(false);
const phase = ref<"encounter" | "attack" | "victory">("encounter");
const progress = ref(0);
const dotCount = ref(3);

let progressTimer: ReturnType<typeof setInterval> | null = null;
let dotTimer: ReturnType<typeof setInterval> | null = null;
const stepTimers: ReturnType<typeof setTimeout>[] = [];

const dismiss = () => {
  if (isFadingOut.value) return;
  isFadingOut.value = true;
  if (progressTimer) clearInterval(progressTimer);
  if (dotTimer) clearInterval(dotTimer);
  stepTimers.forEach((t) => clearTimeout(t));
  const hideT = setTimeout(() => {
    isVisible.value = false;
  }, 320);
  stepTimers.push(hideT);
};

onMounted(() => {
  const path = route.path || "";
  if (path.startsWith("/admin") || path.startsWith("/manage") || path.startsWith("/owner")) {
    return;
  }

  isVisible.value = true;
  phase.value = "encounter";
  progress.value = 0;

  const totalMs = 3000;
  const startTime = Date.now();

  progressTimer = setInterval(() => {
    const elapsed = Date.now() - startTime;
    progress.value = Math.min(100, Math.round((elapsed / totalMs) * 100));
    if (elapsed >= totalMs && progressTimer) {
      clearInterval(progressTimer);
    }
  }, 45);

  dotTimer = setInterval(() => {
    dotCount.value = (dotCount.value % 3) + 1;
  }, 280);

  // 0.9초: 돌격 & 타격!
  stepTimers.push(
    setTimeout(() => {
      phase.value = "attack";
    }, 900)
  );

  // 2.1초: 토벌 완료!
  stepTimers.push(
    setTimeout(() => {
      phase.value = "victory";
    }, 2100)
  );

  // 3.0초: 페이드아웃 종료
  stepTimers.push(
    setTimeout(() => {
      progress.value = 100;
      dismiss();
    }, 3000)
  );
});

onBeforeUnmount(() => {
  if (progressTimer) clearInterval(progressTimer);
  if (dotTimer) clearInterval(dotTimer);
  stepTimers.forEach((t) => clearTimeout(t));
});
</script>

<template>
  <Teleport to="body">
    <div
      v-if="isVisible"
      class="retro-loading-screen"
      :class="{ 'is-fading': isFadingOut }"
      role="status"
      aria-label="먼작콩 뜨개상점 로딩 중"
    >
      <!-- 우측 상단 미니 SKIP 버튼 -->
      <button type="button" class="btn-retro-skip" @click="dismiss">
        SKIP ›
      </button>

      <!-- 중앙 8비트 도트 배틀 스테이지 -->
      <div class="retro-stage">
        <!-- 하늘 영역 (구름 + 대사) -->
        <div class="retro-sky">
          <!-- 픽셀 구름 -->
          <svg viewBox="0 0 24 10" class="pixel-cloud" shape-rendering="crispEdges">
            <rect x="8" y="1" width="6" height="2" fill="#ffffff" />
            <rect x="6" y="3" width="10" height="2" fill="#ffffff" />
            <rect x="3" y="5" width="16" height="2" fill="#ffffff" />
            <rect x="1" y="7" width="22" height="2" fill="#ffffff" />
          </svg>

          <!-- 픽셀 말풍선 -->
          <div
            v-if="phase !== 'victory'"
            class="pixel-bubble"
            :class="phase === 'attack' ? 'center shout' : 'left'"
          >
            어떻게든 되어라!!
          </div>
          <div v-else class="pixel-bubble center win">
            토벌 완료
          </div>
        </div>

        <!-- 캐릭터 & 몬스터가 서는 잔디 플랫폼 위 무대 -->
        <div class="actors-row">
          <!-- 아군 3총사 (우사기 · 치이카와 · 하치와레 도트 스프라이트) -->
          <div class="trio-team" :class="`team-${phase}`">
            <img
              src="/images/battle/usagi_dot.png"
              alt="우사기"
              class="pixel-actor actor-usagi"
            />
            <img
              src="/images/battle/chii_dot.png"
              alt="치이카와"
              class="pixel-actor actor-chii"
            />
            <img
              src="/images/battle/hachi_dot.png"
              alt="하치와레"
              class="pixel-actor actor-hachi"
            />
          </div>

          <!-- 타격 픽셀 이펙트 -->
          <div v-if="phase === 'attack'" class="pixel-hit-fx">
            <svg viewBox="0 0 12 12" class="hit-star" shape-rendering="crispEdges">
              <rect x="5" y="0" width="2" height="4" fill="#fde047" />
              <rect x="5" y="8" width="2" height="4" fill="#fde047" />
              <rect x="0" y="5" width="4" height="2" fill="#fde047" />
              <rect x="8" y="5" width="4" height="2" fill="#fde047" />
              <rect x="2" y="2" width="2" height="2" fill="#ff4d6d" />
              <rect x="8" y="2" width="2" height="2" fill="#ff4d6d" />
              <rect x="2" y="8" width="2" height="2" fill="#ff4d6d" />
              <rect x="8" y="8" width="2" height="2" fill="#ff4d6d" />
              <rect x="4" y="4" width="4" height="4" fill="#ffffff" />
            </svg>
          </div>

          <!-- 거대 몬스터 도트 스프라이트 -->
          <div class="enemy-wrap" :class="`enemy-${phase}`">
            <img
              src="/images/battle/monster_dot.png"
              alt="숲속 괴물"
              class="pixel-actor actor-monster"
            />
          </div>
        </div>

        <!-- 8비트 픽셀 잔디 + 흙 땅바닥 플랫폼 (1번 이미지 스타일) -->
        <div class="pixel-ground" aria-hidden="true">
          <div class="grass-top"></div>
          <div class="dirt-bottom"></div>
        </div>

        <!-- 하단 도트 LOADING... 텍스트 -->
        <div class="retro-loading-text">
          <span class="loading-word">LOADING{{ '.'.repeat(dotCount) }}</span>
          <span class="loading-sub">먼작콩 뜨개상점 입장 중 ({{ progress }}%)</span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.retro-loading-screen {
  position: fixed;
  inset: 0;
  z-index: 100000;
  background-color: #08070a;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  transition: opacity 0.32s ease;
}

.retro-loading-screen.is-fading {
  opacity: 0;
  pointer-events: none;
}

.btn-retro-skip {
  position: absolute;
  top: 18px;
  right: 18px;
  background: rgba(255, 255, 255, 0.1);
  border: 1.5px solid rgba(255, 255, 255, 0.3);
  color: #e5e7eb;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.78rem;
  font-weight: 800;
  padding: 6px 12px;
  border-radius: 6px;
  cursor: pointer;
  letter-spacing: 1px;
}

.btn-retro-skip:hover {
  background: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}

.retro-stage {
  width: 100%;
  max-width: 368px;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.retro-sky {
  position: relative;
  width: 100%;
  height: 76px;
}

.pixel-cloud {
  position: absolute;
  top: 8px;
  right: 16%;
  width: 68px;
  height: auto;
  animation: cloudDrift 4s ease-in-out infinite alternate;
}

.pixel-bubble {
  position: absolute;
  bottom: 8px;
  background: #ffffff;
  color: #111827;
  border: 2px solid #ffffff;
  box-shadow: 0 0 0 2px #08070a, 3px 3px 0 #ff4d6d;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.8rem;
  font-weight: 900;
  padding: 4px 10px;
  border-radius: 4px;
  white-space: nowrap;
}

.pixel-bubble.left {
  left: 10px;
  animation: popPixel 0.25s steps(3);
}

.pixel-bubble.center {
  left: 50%;
  transform: translateX(-50%);
}

.pixel-bubble.shout {
  background: #fef08a;
  box-shadow: 0 0 0 2px #08070a, 3px 3px 0 #ef4444;
  animation: shakePixel 0.16s steps(2) infinite;
}

.pixel-bubble.win {
  background: #bbf7d0;
  box-shadow: 0 0 0 2px #08070a, 3px 3px 0 #10b981;
  animation: popPixel 0.25s steps(3);
}

/* 잔디 위 캐릭터 + 몬스터 배치 */
.actors-row {
  position: relative;
  width: 100%;
  height: 98px;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  padding: 0 8px;
  box-sizing: border-box;
}

.trio-team {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  will-change: transform;
  transition: transform 0.45s steps(6);
}

.trio-team.team-encounter {
  transform: translateX(0);
  animation: hopIdle 0.45s steps(2) infinite;
}

.trio-team.team-attack {
  transform: translateX(52px);
  animation: hopCharge 0.22s steps(2) infinite;
}

.trio-team.team-victory {
  transform: translateX(88px);
  animation: hopVictory 0.35s steps(2) infinite;
}

.pixel-actor {
  height: auto;
  display: block;
  image-rendering: auto;
}

.actor-usagi {
  width: 46px;
}

.actor-chii {
  width: 49px;
}

.actor-hachi {
  width: 48px;
}

.enemy-wrap {
  display: flex;
  align-items: flex-end;
  will-change: transform, opacity;
}

.actor-monster {
  width: 74px;
}

.enemy-encounter {
  animation: hopIdle 0.6s steps(2) infinite;
}

.enemy-attack {
  animation: hitFlash 0.18s steps(2) infinite;
}

.enemy-victory {
  animation: enemyDefeat 0.45s steps(4) forwards;
}

.pixel-hit-fx {
  position: absolute;
  right: 78px;
  bottom: 24px;
  z-index: 5;
  animation: starPop 0.2s steps(2) infinite;
}

.hit-star {
  width: 28px;
  height: 28px;
}

/* 8비트 잔디 + 흙 플랫폼 */
.pixel-ground {
  width: 100%;
  border-radius: 2px;
  overflow: hidden;
  image-rendering: pixelated;
}

.grass-top {
  height: 7px;
  background: repeating-linear-gradient(
    90deg,
    #80d943 0px,
    #80d943 8px,
    #5eb82e 8px,
    #5eb82e 16px
  );
  border-top: 2px solid #a7f36b;
}

.dirt-bottom {
  height: 11px;
  background-color: #7c4d2b;
  background-image:
    radial-gradient(#5c361c 2px, transparent 2px),
    radial-gradient(#9c663e 2px, transparent 2px);
  background-size: 16px 12px;
  background-position: 0 0, 8px 5px;
}

/* 하단 LOADING... 도트 텍스트 */
.retro-loading-text {
  margin-top: 18px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}

.loading-word {
  color: #ffffff;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 1.45rem;
  font-weight: 900;
  letter-spacing: 5px;
  text-shadow: 2px 2px 0 #ff4d6d;
}

.loading-sub {
  color: #9ca3af;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.78rem;
  font-weight: 700;
  letter-spacing: 0.5px;
}

@keyframes cloudDrift {
  0% { transform: translateX(0); }
  100% { transform: translateX(-22px); }
}

@keyframes hopIdle {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-4px); }
}

@keyframes hopCharge {
  0%, 100% { transform: translateX(52px) translateY(0); }
  50% { transform: translateX(56px) translateY(-6px); }
}

@keyframes hopVictory {
  0%, 100% { transform: translateX(84px) translateY(0); }
  50% { transform: translateX(84px) translateY(-8px); }
}

@keyframes hitFlash {
  0% { transform: translateX(0); opacity: 1; }
  50% { transform: translateX(6px) rotate(3deg); opacity: 0.72; }
  100% { transform: translateX(-3px); opacity: 1; }
}

@keyframes enemyDefeat {
  0% { transform: translateY(0) scale(1); opacity: 1; }
  50% { transform: translateY(-10px) scale(0.8); opacity: 0.6; }
  100% { transform: translateY(16px) scale(0.2); opacity: 0; }
}

@keyframes starPop {
  0% { transform: scale(0.85) rotate(0deg); }
  100% { transform: scale(1.15) rotate(15deg); }
}

@keyframes popPixel {
  0% { transform: scale(0.8); }
  100% { transform: scale(1); }
}

@keyframes shakePixel {
  0% { transform: translateX(-50%) translateY(0); }
  100% { transform: translateX(-50%) translateY(-2px); }
}

@media (max-width: 380px) {
  .trio-team { gap: 1px; }
  .actor-usagi { width: 41px; }
  .actor-chii { width: 44px; }
  .actor-hachi { width: 43px; }
  .actor-monster { width: 66px; }
  .loading-word { font-size: 1.25rem; letter-spacing: 4px; }
}
</style>
