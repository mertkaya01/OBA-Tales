/**
 * KVKK AYDINLATMA METNİNİN DEĞİŞEN BİLGİLERİ ( /kvkk sayfası, pages/PrivacyPage.tsx )
 *
 * Veri sorumlusunun adı ve resmî başvuru adresi buraya yazılır; boşken sayfa genel bir ifade kullanır ve geliştirme
 * sunucusunda eksik olduğunu söyler. Metin değişince updatedAt da güncellenir.
 */
export const PRIVACY: {
  /** Metnin son güncellendiği gün (ISO). */
  updatedAt: string;
  /** Veri sorumlusu: gerçek kişinin adı soyadı ya da şirketin unvanı. */
  controller: string | null;
  /** Resmî başvurular için e-posta adresi (KVKK md. 11 ve 13). */
  email: string | null;
} = {
  updatedAt: "2026-12-07",
  controller: null,
  email: "kaya.mert01@yandex.com",
};
