import { watch, onUnmounted, type Ref } from "vue";

let lockCount = 0;

const preventBackgroundScroll = (e: Event) => {
  const target = e.target as HTMLElement | null;
  // 모달 내부의 자체 스크롤 가능 영역은 터치/휠 스크롤 허용
  if (
    target &&
    target.closest(".modal-card, .modal-body, .confirm-body, .modal-dialog, .gift-modal-card")
  ) {
    return;
  }
  if (e.cancelable) {
    e.preventDefault();
  }
};

export const lockBody = () => {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  lockCount++;
  if (lockCount === 1) {
    // 🔒 html/body의 overflow나 position을 건드리지 않고 배경 터치/휠 스크롤만 차단
    // -> 어떤 브라우저(iOS Safari, Chrome)에서도 모달 오픈 시 스크롤 탑 점프가 절대 발생하지 않음!
    document.addEventListener("touchmove", preventBackgroundScroll, { passive: false });
    document.addEventListener("wheel", preventBackgroundScroll, { passive: false });
    document.body.classList.add("modal-open");
  }
};

export const unlockBody = () => {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    document.removeEventListener("touchmove", preventBackgroundScroll);
    document.removeEventListener("wheel", preventBackgroundScroll);
    document.body.classList.remove("modal-open");
  }
};

/**
 * 🔒 모달 오픈 시 배경(body) 스크롤 방지 & 스크롤 위치 100% 보존 Composable
 */
export const useBodyScrollLock = (isOpenRef: Ref<boolean>) => {
  watch(
    isOpenRef,
    (isOpen, wasOpen) => {
      if (isOpen && !wasOpen) {
        lockBody();
      } else if (!isOpen && wasOpen) {
        unlockBody();
      }
    },
    { immediate: true }
  );

  onUnmounted(() => {
    if (isOpenRef.value) {
      unlockBody();
    }
  });
};
