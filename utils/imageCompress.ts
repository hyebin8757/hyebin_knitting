/**
 * 클라이언트 이미지 압축 유틸리티
 * 스마트폰 고화질 사진(5~15MB)을 640px 이하 / WebP(미지원 시 JPEG) 68%로 압축하여
 * LocalStorage 한도 초과 및 Supabase DB Egress 트래픽을 크게 절감합니다.
 */
export const compressImageFile = (
  file: File,
  maxWidth = 640,
  maxHeight = 640,
  quality = 0.68
): Promise<string> => {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined") {
      reject(new Error("Browser environment required"));
      return;
    }

    if (!file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = (e) => reject(e);
      reader.readAsDataURL(file);
      return;
    }

    const reader = new FileReader();
    reader.onload = (readerEvent) => {
      const img = new Image();
      img.onload = () => {
        let width = img.width;
        let height = img.height;

        // 가로/세로 비율 유지하며 리사이즈
        if (width > maxWidth || height > maxHeight) {
          if (width > height) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(readerEvent.target?.result as string);
          return;
        }

        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const webpDataUrl = canvas.toDataURL("image/webp", quality);
        const compressedDataUrl = webpDataUrl.startsWith("data:image/webp")
          ? webpDataUrl
          : canvas.toDataURL("image/jpeg", quality);
        resolve(compressedDataUrl);
      };
      img.onerror = () => {
        resolve(readerEvent.target?.result as string);
      };
      img.src = readerEvent.target?.result as string;
    };
    reader.onerror = (e) => reject(e);
    reader.readAsDataURL(file);
  });
};
