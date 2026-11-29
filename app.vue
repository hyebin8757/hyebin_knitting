<script setup lang="ts">
import { onMounted } from 'vue';
import { useKnittingStore } from '~/stores/useKnittingStore';
import LoadingBattleOverlay from '~/components/LoadingBattleOverlay.vue';

const knittingStore = useKnittingStore();

// Netlify "Powered by Netlify" 뱃지 및 툴바 완전 숨김 전역 주입
useHead({
  style: [
    {
      children: `
        iframe#nl-badge-frame,
        iframe[title*="Powered by Netlify" i],
        iframe[title*="Netlify" i],
        iframe[src*="netlify" i],
        iframe[src*="/.netlify/scripts/hud" i],
        [id*="netlify-badge" i],
        [id*="nl-badge" i],
        [class*="netlify-badge" i],
        [data-netlify-badge],
        #netlify-hud,
        .netlify-hud,
        netlify-hud,
        netlify-cdp,
        netlify-drawer {
          display: none !important;
          visibility: hidden !important;
          opacity: 0 !important;
          pointer-events: none !important;
          width: 0 !important;
          height: 0 !important;
          position: absolute !important;
          clip: rect(0, 0, 0, 0) !important;
          z-index: -9999 !important;
        }
      `,
    },
  ],
});

onMounted(() => {
  knittingStore.loadFromLocalStorage();

  // 클라이언트 사이드에서 동적으로 DOM에 삽입되는 Netlify 뱃지 즉시 제거 감시자
  if (typeof window !== 'undefined') {
    const removeBadge = () => {
      const badge = document.querySelector('iframe#nl-badge-frame, iframe[title*="Powered by Netlify" i], iframe[title*="Netlify" i], #netlify-hud, [data-netlify-badge]');
      if (badge) {
        badge.remove();
      }
    };
    removeBadge();
    const observer = new MutationObserver(() => {
      removeBadge();
    });
    observer.observe(document.body, { childList: true, subtree: false });
    // 초기 주입 감시 후 5초 뒤 옵저버 자동 해제로 DOM 감시 부하 제거
    setTimeout(() => observer.disconnect(), 5000);
  }
});
</script>

<template>
  <div>
    <LoadingBattleOverlay />
    <nuxt-layout>
      <nuxt-page />
    </nuxt-layout>
  </div>
</template>

<style>
/* 🔒 모달 오픈 시 배경 화면 스크롤 방지 & 위치 보존 */
body.modal-open {
  overscroll-behavior: none !important;
}

/* 단, 모달 내부 자체는 자유롭게 스크롤 가능하도록 overscroll 설정 */
.modal-backdrop,
.modal-overlay,
.confirm-modal-backdrop,
.admin-modal-backdrop,
.modal-wrapper,
.modal-container,
.modal-card,
.modal-sheet,
.modal-body {
  overscroll-behavior: contain;
}

/* 전역 스크롤바 및 기본 스타일 */
* {
  box-sizing: border-box;
}

/* 🍎 iOS Safari (WebKit) 전역 UX/UI 최적화 */
html {
  -webkit-text-size-adjust: 100%;
  text-size-adjust: 100%;
  -webkit-tap-highlight-color: transparent;
}

body {
  margin: 0;
  padding: 0;
  background-color: #faf7f2;
  color: #2b1f1d;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* iOS 기본 버튼 및 인풋 둥근 그림자 방지 */
input[type="text"],
input[type="tel"],
input[type="password"],
input[type="number"],
input[type="search"],
textarea {
  -webkit-appearance: none;
}

/* 숫자 폰트 고정 */
.font-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}

/* 🚫 Netlify "Powered by Netlify" 뱃지 및 HUD 오버레이 CSS 숨김 */
iframe#nl-badge-frame,
iframe[title*="Powered by Netlify" i],
iframe[title*="Netlify" i],
iframe[src*="netlify" i],
iframe[src*="/.netlify/scripts/hud" i],
[id*="netlify-badge" i],
[id*="nl-badge" i],
[class*="netlify-badge" i],
[data-netlify-badge],
#netlify-hud,
.netlify-hud,
netlify-hud,
netlify-cdp,
netlify-drawer {
  display: none !important;
  visibility: hidden !important;
  opacity: 0 !important;
  pointer-events: none !important;
  width: 0 !important;
  height: 0 !important;
  position: absolute !important;
  clip: rect(0, 0, 0, 0) !important;
  z-index: -9999 !important;
}
</style>
