import { watch, onUnmounted, type Ref } from "vue";

let lockCount = 0;
let previousHtmlOverflow = "";
let previousBodyOverflow = "";
let previousHtmlOverscroll = "";
let previousBodyOverscroll = "";

export const lockBody = () => {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  lockCount++;
  if (lockCount === 1) {
    previousHtmlOverflow = document.documentElement.style.overflow;
    previousBodyOverflow = document.body.style.overflow;
    previousHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    previousBodyOverscroll = document.body.style.overscrollBehavior;

    // 🔒 iOS Safari에서 position:fixed + 음수 top 사용 시 모달이 화면 밖으로 날아가는 버그 방지
    // html/body의 overflow와 overscrollBehavior를 잠그면 스크롤 위치가 1px도 움직이지 않고 배경 스크롤만 차단됨
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.documentElement.style.overscrollBehavior = "none";
    document.body.style.overscrollBehavior = "none";

    document.body.classList.add("modal-open");
  }
};

export const unlockBody = () => {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) {
    document.documentElement.style.overflow = previousHtmlOverflow;
    document.body.style.overflow = previousBodyOverflow;
    document.documentElement.style.overscrollBehavior = previousHtmlOverscroll;
    document.body.style.overscrollBehavior = previousBodyOverscroll;

    document.body.classList.remove("modal-open");
  }
};

/**
 * 🔒 모달 오픈 시 배경(body) 스크롤 방지 & 스크롤 위치 보존 Composable
 * 모달의 open 상태 Ref를 전달하면 열릴 때 스크롤을 잠그고 닫힐 때 원래 위치로 안전하게 복원합니다.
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
