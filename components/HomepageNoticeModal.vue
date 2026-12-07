<script setup lang="ts">
import { ref, computed, watch, onMounted } from "vue";
import { useRouter } from "vue-router";
import { useKnittingStore } from "~/stores/useKnittingStore";

const HIDE_UNTIL_STORAGE_KEY = "knitting_homepage_popup_hide_until";
const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const store = useKnittingStore();
const router = useRouter();

const isOpen = ref(false);
const isDismissedThisSession = ref(false);

const popup = computed(() => store.homepagePopup);

const isHiddenForWeek = (): boolean => {
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(HIDE_UNTIL_STORAGE_KEY);
    if (!raw) return false;
    const hideUntil = Number(raw);
    if (!Number.isFinite(hideUntil)) return false;
    if (Date.now() < hideUntil) return true;
    localStorage.removeItem(HIDE_UNTIL_STORAGE_KEY);
    return false;
  } catch {
    return false;
  }
};

const evaluateVisibility = () => {
  if (typeof window === "undefined") return;
  if (isDismissedThisSession.value) return;

  const cfg = popup.value;
  const hasBody = Boolean(cfg?.title?.trim() || cfg?.content?.trim());
  if (!cfg?.enabled || !hasBody) {
    isOpen.value = false;
    return;
  }

  if (isHiddenForWeek()) {
    isOpen.value = false;
    return;
  }

  isOpen.value = true;
};

onMounted(() => {
  evaluateVisibility();
});

watch(
  () => store.homepagePopup,
  () => {
    evaluateVisibility();
  },
  { deep: true }
);

const closeModal = () => {
  isDismissedThisSession.value = true;
  isOpen.value = false;
};

const hideForOneWeek = () => {
  if (typeof window !== "undefined") {
    try {
      localStorage.setItem(HIDE_UNTIL_STORAGE_KEY, String(Date.now() + ONE_WEEK_MS));
    } catch {
      // ignore storage quota errors
    }
  }
  isDismissedThisSession.value = true;
  isOpen.value = false;
};

const handleActionClick = () => {
  const target = popup.value.buttonLink?.trim() || "/order";
  closeModal();
  if (/^https?:\/\//i.test(target)) {
    window.open(target, "_blank", "noopener,noreferrer");
  } else {
    router.push(target);
  }
};
</script>

<template>
  <Teleport to="body">
    <Transition name="popup-fade">
      <div v-if="isOpen" class="home-notice-overlay" @click.self="closeModal">
        <div class="home-notice-card" role="dialog" aria-modal="true" aria-labelledby="home-notice-title">
          <button
            type="button"
            class="home-notice-close-x"
            aria-label="공지 닫기"
            @click="closeModal"
          >
            ✕
          </button>

          <div class="home-notice-header">
            <span class="home-notice-badge">{{ popup.badge || "📢 공지사항" }}</span>
            <h2 id="home-notice-title" class="home-notice-title">
              {{ popup.title || "먼작콩 뜨개상점 안내" }}
            </h2>
          </div>

          <div class="home-notice-body">
            <p class="home-notice-content">{{ popup.content }}</p>

            <button
              v-if="popup.buttonText && popup.buttonText.trim()"
              type="button"
              class="home-notice-cta"
              @click="handleActionClick"
            >
              {{ popup.buttonText }}
            </button>
          </div>

          <div class="home-notice-footer">
            <button type="button" class="btn-hide-week" @click="hideForOneWeek">
              일주일 동안 보지 않기
            </button>
            <button type="button" class="btn-close-popup" @click="closeModal">
              닫기
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.home-notice-overlay {
  position: fixed;
  inset: 0;
  z-index: 2500;
  background: rgba(34, 24, 28, 0.56);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
}

.home-notice-card {
  position: relative;
  width: 100%;
  max-width: 420px;
  background: linear-gradient(180deg, #fff8fa 0%, #ffffff 32%);
  border: 2px solid #ffd8e4;
  border-radius: 24px;
  box-shadow: 0 22px 54px rgba(68, 30, 44, 0.24);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.home-notice-close-x {
  position: absolute;
  top: 14px;
  right: 14px;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: none;
  background: #ffe8ef;
  color: #b4476b;
  font-size: 14px;
  font-weight: 800;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 0.15s ease, transform 0.15s ease;
}

.home-notice-close-x:hover {
  background: #ffd4e2;
  transform: scale(1.06);
}

.home-notice-header {
  padding: 24px 24px 12px;
  text-align: center;
}

.home-notice-badge {
  display: inline-block;
  padding: 5px 12px;
  border-radius: 999px;
  background: #ffe3ec;
  color: #d6336c;
  font-size: 12px;
  font-weight: 800;
  margin-bottom: 10px;
}

.home-notice-title {
  margin: 0;
  font-size: 1.25rem;
  line-height: 1.35;
  font-weight: 800;
  color: #36252b;
  word-break: keep-all;
}

.home-notice-body {
  padding: 8px 24px 20px;
  max-height: 55vh;
  overflow-y: auto;
}

.home-notice-content {
  margin: 0;
  padding: 14px 16px;
  border-radius: 16px;
  background: #fff9fb;
  border: 1px solid #ffe5ee;
  font-size: 0.94rem;
  line-height: 1.65;
  color: #4f3a41;
  white-space: pre-line;
  word-break: keep-all;
}

.home-notice-cta {
  margin-top: 14px;
  width: 100%;
  padding: 12px 16px;
  border-radius: 14px;
  border: none;
  background: linear-gradient(135deg, #ff7096 0%, #ff477e 100%);
  color: #ffffff;
  font-size: 0.95rem;
  font-weight: 800;
  cursor: pointer;
  box-shadow: 0 6px 16px rgba(255, 71, 126, 0.25);
  transition: transform 0.15s ease, filter 0.15s ease;
}

.home-notice-cta:hover {
  filter: brightness(1.03);
  transform: translateY(-1px);
}

.home-notice-footer {
  display: grid;
  grid-template-columns: 1fr 1fr;
  border-top: 1px solid #f4dde4;
  background: #fffafc;
}

.btn-hide-week,
.btn-close-popup {
  padding: 14px 10px;
  border: none;
  background: transparent;
  font-size: 0.88rem;
  font-weight: 700;
  cursor: pointer;
  transition: background 0.15s ease;
}

.btn-hide-week {
  color: #8a6d76;
  border-right: 1px solid #f4dde4;
}

.btn-hide-week:hover {
  background: #fdf0f4;
  color: #6b4e57;
}

.btn-close-popup {
  color: #e03e73;
  font-weight: 800;
}

.btn-close-popup:hover {
  background: #ffeef3;
}

.popup-fade-enter-active,
.popup-fade-leave-active {
  transition: opacity 0.22s ease;
}

.popup-fade-enter-from,
.popup-fade-leave-to {
  opacity: 0;
}
</style>
