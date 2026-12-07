/**
 * KVKK AYDINLATMA METNİ ( /kvkk )
 *
 * 6698 sayılı Kişisel Verilerin Korunması Kanunu md. 10'a göre: veri sorumlusu, hangi verilerin hangi amaçla ve
 * hangi hukuki sebeple işlendiği, kime aktarıldığı, nasıl toplandığı ve md. 11'deki haklar. Değişen bilgiler (veri
 * sorumlusu, başvuru adresi, güncelleme günü) content/privacy.ts içinde.
 *
 * Sitenin gerçekte yaptığına göre yazıldı: yalnızca kullanıcı adları ve karakter bilgileri yayınlanır; site kendi
 * çerezini kullanmaz; tarayıcının yerel deposundaki birkaç not cihazda kalır.
 */
import type { ReactNode } from "react";
import { Link } from "react-router";
import { PLATFORM_LABELS } from "../content/classes";
import { PRIVACY } from "../content/privacy";
import { useGameData } from "../data/useGameData";
import { formatDate } from "../lib/text";
import { SectionTitle } from "../components/ui/SectionTitle";
import { PLATFORMS } from "../types";

function Part({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="mt-10">
      <h2 id={id} className="text-2xl text-gunozu-300">
        {title}
      </h2>
      <div className="mt-3 space-y-3 text-buz-100 [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  const { world } = useGameData();
  const controller = PRIVACY.controller ?? "OBA-Tales topluluk haritasının yürütücüsü";
  const accounts = PLATFORMS.filter((p) => world.socialLinks[p]);

  return (
    <>
      <title>KVKK Aydınlatma Metni · OBA-Tales</title>
      <meta name="description" content="OBA-Tales topluluk haritasında hangi kişisel verilerin, neden ve nasıl işlendiği; haritadan çıkma ve KVKK'daki hakların." />

      <article className="mx-auto max-w-3xl">
        <SectionTitle
          as="h1"
          title="KVKK Aydınlatma Metni"
          description="OBA-Tales topluluk haritasında kişisel verilerin nasıl işlendiğini 6698 sayılı Kişisel Verilerin Korunması Kanunu'nun (KVKK) 10. maddesine göre anlatıyoruz."
        />
        <p className="mt-3 text-sm text-buz-300">Son güncelleme: {formatDate(PRIVACY.updatedAt)}</p>

        {import.meta.env.DEV && (!PRIVACY.controller || !PRIVACY.email) && (
          <p role="note" className="mt-4 rounded-xl border border-kilim-400/50 bg-kilim-400/10 p-3 text-sm text-buz-50">
            Geliştirme notu (yayında görünmez): veri sorumlusunun adı ya da başvuru e-postası eksik. src/content/privacy.ts
            dosyasına yazılmalı.
          </p>
        )}

        <Part id="kisaca" title="Kısaca">
          <ul>
            <li>Haritada yalnızca platformdaki herkese açık kullanıcı adın ve oyun içindeki karakter bilgilerin görünür.</li>
            <li>E-posta, telefon, doğum tarihi, fotoğraf ya da konumun alınmaz.</li>
            <li>Site kendi çerezini kullanmaz; reklam ya da izleme aracı yoktur.</li>
            <li>Haritadan çıkmak istersen bize yazman yeterli; karakterin silinir.</li>
          </ul>
        </Part>

        <Part id="sorumlu" title="1. Veri sorumlusu">
          <p>
            <strong className="text-buz-50">Veri sorumlusu:</strong> {controller} (bundan sonra "OBA-Tales").
            {PRIVACY.email && (
              <>
                {" "}
                İletişim: <a href={`mailto:${PRIVACY.email}`} className="text-gunozu-300 underline underline-offset-4">{PRIVACY.email}</a>
              </>
            )}
          </p>
        </Part>

        <Part id="veriler" title="2. Hangi verileri işliyoruz?">
          <p>
            <strong className="text-buz-50">Haritadaki yoldaşlar</strong> (OBA-Tales'i Instagram, TikTok ya da YouTube'da takip edenler ve
            yorumla katılanlar):
          </p>
          <ul>
            <li>platformdaki herkese açık kullanıcı adın,</li>
            <li>görünen adın (yorumundaki "ad:" isteğinden ya da kullanıcı adından),</li>
            <li>OBA-Tales'i hangi platform ya da platformlarda takip ettiğin,</li>
            <li>karakterinin oyun bilgileri: sınıfı, nadirliği, unvanı, puanı, rozetleri, haritadaki yeri ve son güncelleme tarihi.</li>
          </ul>
          <p>
            YouTube'daki herkese açık yorumlarda yorumun metni yalnızca "ad:" ve "yer:" isteklerini okumak için kullanılır; yorumun kendisi sitede
            yayınlanmaz. Platformlardan indirilen takipçi dosyalarında e-posta, doğum tarihi gibi başka bilgiler olsa da bunlar okunmaz ve saklanmaz.
          </p>
          <p>
            <strong className="text-buz-50">Siteyi gezenler:</strong> sitede hesap ya da form yoktur. Tarayıcının yerel deposuna yalnızca cihazında
            kalan birkaç not yazılır (tanıtım turunu ve karşılama sinemasını gördün mü, Reel Stüdyosu ayarların); bunlar bize gönderilmez ve
            tarayıcı ayarlarından silinebilir. Siteyi sunan barındırma hizmeti (Cloudflare) güvenlik ve işletim için IP adresi, tarayıcı bilgisi ve
            istek zamanı gibi teknik kayıtlar tutabilir.
          </p>
        </Part>

        <Part id="amac" title="3. Hangi amaçla işliyoruz?">
          <ul>
            <li>Topluluk haritasında karakterini oluşturmak ve göstermek,</li>
            <li>sınıf, nadirlik ve rozet gibi oyun kurallarını uygulamak,</li>
            <li>yorumlarla kahraman adı ve yer adı koyma, oylamaları yürütmek,</li>
            <li>OBA-Tales'in sosyal medya paylaşımlarında haritanın ve karakterlerin görüntülerini göstermek,</li>
            <li>sitenin güvenliğini ve çalışmasını sağlamak.</li>
          </ul>
        </Part>

        <Part id="sebep" title="4. Hukuki sebepler">
          <ul>
            <li>Yorumla katılan ve "ad:" yazanlar için açık rızan (KVKK md. 5/1); yorumunu silmen ya da bize yazman rızanı geri alır.</li>
            <li>Platformlarda herkese açık olan kullanıcı adın ve takibin için verinin ilgili kişi tarafından alenileştirilmiş olması (md. 5/2-d).</li>
            <li>Haritanın işletilmesi, teknik kayıtlar ve güvenlik için temel hak ve özgürlüklerine zarar vermemek kaydıyla meşru menfaatimiz (md. 5/2-f).</li>
          </ul>
        </Part>

        <Part id="aktarim" title="5. Kime aktarıyoruz?">
          <p>Verilerin satılmaz ve reklam amacıyla kimseyle paylaşılmaz.</p>
          <ul>
            <li>Haritadaki bilgiler herkese açıktır: siteyi açan herkes görebilir.</li>
            <li>
              Site Cloudflare altyapısında barındırılır; veriler yurt dışındaki sunucularda işlenebilir. Bu aktarım KVKK md. 9'daki şartlara uygun
              olarak yapılır.
            </li>
            <li>YouTube yorumları Google'ın YouTube Data API hizmetiyle okunur.</li>
          </ul>
        </Part>

        <Part id="yontem" title="6. Verileri nasıl topluyoruz?">
          <ul>
            <li>Hesap sahibinin Instagram ve TikTok'tan kendi indirdiği takipçi listesi dosyalarından (yalnızca kullanıcı adları okunur),</li>
            <li>YouTube'daki herkese açık yorumlardan,</li>
            <li>yönetim panelinden elle girilen bilgilerden.</li>
          </ul>
          <p>Veriler otomatik ve kısmen otomatik yollarla toplanır.</p>
        </Part>

        <Part id="sure" title="7. Ne kadar saklıyoruz?">
          <p>
            Harita yayında olduğu ve sen haritadan çıkmak istemediğin sürece. Çıkmak istediğinde karakterin yayındaki siteden silinir; yedeklerden de
            makul sürede kaldırılır.
          </p>
        </Part>

        <Part id="haklar" title="8. KVKK md. 11'deki hakların">
          <p>OBA-Tales'e başvurarak:</p>
          <ul>
            <li>kişisel verilerinin işlenip işlenmediğini öğrenme,</li>
            <li>işlenmişse buna ilişkin bilgi isteme,</li>
            <li>işlenme amacını ve amacına uygun kullanılıp kullanılmadığını öğrenme,</li>
            <li>yurt içinde ya da yurt dışında aktarıldığı üçüncü kişileri bilme,</li>
            <li>eksik ya da yanlış işlenmişse düzeltilmesini isteme,</li>
            <li>KVKK md. 7'deki şartlarla silinmesini ya da yok edilmesini isteme,</li>
            <li>düzeltme ve silme işlemlerinin verilerin aktarıldığı üçüncü kişilere bildirilmesini isteme,</li>
            <li>yalnızca otomatik sistemlerle analiz edilmesi sonucu aleyhine bir sonuç çıkmasına itiraz etme,</li>
            <li>kanuna aykırı işleme nedeniyle zarara uğrarsan zararın giderilmesini isteme</li>
          </ul>
          <p>hakların vardır.</p>
        </Part>

        <Part id="basvuru" title="9. Nasıl başvurursun?">
          <p>
            <strong className="text-buz-50">Haritadan çıkmak</strong> ya da adını düzelttirmek için OBA-Tales hesaplarından birine mesaj yazman
            yeterli
            {accounts.length > 0 && (
              <>
                {" "}
                (
                {accounts.map((p, i) => (
                  <span key={p}>
                    {i > 0 && ", "}
                    <a href={world.socialLinks[p]!} target="_blank" rel="noopener noreferrer" className="text-gunozu-300 underline underline-offset-4">
                      {PLATFORM_LABELS[p]}
                    </a>
                  </span>
                ))}
                )
              </>
            )}
            . Kullanıcı adını ve hangi platformda olduğunu yazman yeter.
          </p>
          <p>
            KVKK md. 11'deki diğer haklar için başvurunu Veri Sorumlusuna Başvuru Usul ve Esasları Hakkında Tebliğ'e uygun olarak yazılı
            {PRIVACY.email ? <> ya da {PRIVACY.email} adresine e-postayla</> : null} iletebilirsin. Başvurun en geç 30 gün içinde ücretsiz
            yanıtlanır. Yanıtı yeterli bulmazsan Kişisel Verileri Koruma Kurulu'na şikâyet hakkın vardır.
          </p>
        </Part>

        <p className="mt-12 border-t border-white/10 pt-4 text-sm text-buz-300">
          Katılım kurallarının tamamı <Link to="/katil" className="text-gunozu-300 underline underline-offset-4">Obaya Katıl</Link> sayfasında.
        </p>
      </article>
    </>
  );
}
