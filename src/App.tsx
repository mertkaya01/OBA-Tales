/**
 * Uygulama kökü: önce veriler yüklenir (DataProvider), sonra rotalar çizilir.
 * Geliştirme sırasında adres çubuğuna ?stres eklenirse 5000 takipçilik performans verisi kullanılır; ?yoldas=25 ile
 * haritaya geçici deneme yoldaşları eklenir, ?iz ile örnek günün izleri görünür (gerçek veriye
 * dokunmaz).
 */
import { RouterProvider } from "react-router/dom";
import { LoadingScreen } from "./components/ui/LoadingScreen";
import { DataProvider } from "./data/DataProvider";
import { devFollowerCount } from "./data/devFollowers";
import { resolveRosterUrl } from "./data/loaders";
import { router } from "./router";

const rosterUrl = resolveRosterUrl(window.location.search, import.meta.env.DEV);
const devFollowers = devFollowerCount(window.location.search, import.meta.env.DEV);

export default function App() {
  return (
    <DataProvider rosterUrl={rosterUrl} devFollowers={devFollowers} loading={<LoadingScreen />}>
      <RouterProvider router={router} />
    </DataProvider>
  );
}
