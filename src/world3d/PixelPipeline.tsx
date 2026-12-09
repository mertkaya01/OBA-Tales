/**
 * Piksel diorama çizim hattı.
 *
 *   1. Sahne, ekranın `pixelSize` kat küçüğü bir dokuya (renk + derinlik) çizilir.
 *   2. Efekt geçişi aynı boyda ikinci bir dokuya yazar: renk tonu, bulut gölgeleri, temas gölgesi, gece parlaması,
 *      renk basamakları, mürekkep kontur, üst kenar ışığı ve kar (shaders/pixelPost.ts). Her dünya pikseli bir kez
 *      hesaplanır.
 *   3. Büyütme geçişi bu dokuyu ekrana keskin kareler hâlinde kopyalar (ekran pikseli başına tek okuma).
 *
 * Piksel boyu cihazın gerçek pikseliyle hesaplanır: `pixelSize` CSS pikseli, cihaz piksel oranıyla (dpr) çarpılıp
 * tam sayıya yuvarlanır (renderQuality.ts). Böylece her dünya pikseli ekranda eşit, keskin bir kare olur (telefonda,
 * %125 ölçekli Windows ekranında ya da Retina'da da); tarayıcı tuvali bulanık büyütmez.
 *
 * Günün saatine göre renk tonu ve gece parlaması: living/grade.ts. useFrame önceliği 1 olduğu için React Three Fiber
 * kendi çizimini yapmaz; çizimi bu bileşen üstlenir.
 *
 * Kamera ortografiktir; stüdyonun sinema kamerası perspektiftir. O zaman efektler perspektif derinliği okur, boş
 * pikselleri gök kubbesiyle boyar ve uzakları ufka karıştırır (uPerspective). Kamera her karede karenin durumundan
 * okunur: stüdyo aynı karede iki kamera arasında geçebilir.
 */
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import {
  Color,
  DepthTexture,
  LinearSRGBColorSpace,
  Matrix4,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  type PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
} from "three";
import { LANDMARKS } from "../content/sites";
import { colorGradeAt } from "./living/grade";
import { skyAt, type SkyRuntime } from "./living/sky";
import { cameraWorldZoom, cinemaFocus, isPerspective, pixelsPerUnit } from "./cameraView";
import { devicePixelSize } from "./renderQuality";
import { screenShake } from "./screenShake";

/** Gündüz parlaması: gücü ve eşiği (yalnızca çok parlak, doygun pikseller). */
const DAY_GLOW = 0.55;
const DAY_GLOW_EDGE = 0.965;
import { PIXEL_BLIT_FRAGMENT, PIXEL_POST_FRAGMENT, PIXEL_POST_VERTEX } from "./shaders/pixelPost";

/** Sinema kamerasında kontur eşiğinin alt sınırı (dünya birimi): yakın çekimde kol, kalkan ve yüz de çizgi alır. */
const CINEMA_INK_MIN = 0.35;
/** Pusun başladığı uzaklık bakılan noktanın uzaklığının bu katı (en az HAZE_MIN), tamamlandığı yer HAZE_LENGTH ötesi. */
const HAZE_FROM = 2.5;
const HAZE_MIN = 140;
const HAZE_LENGTH = 1700;
/** Güneş ve ay diskinin açısal yarıçapı (radyan). */
const SUN_RADIUS = 0.034;
const MOON_RADIUS = 0.024;
const MOON_COLOR: [number, number, number] = [0.86, 0.9, 1];
const WHITE = new Vector3(1, 1, 1);
/** Pusluada sisi (hikâyenin tehdidi; yalnızca sinema kamerasında): taş kemerlerin ortası, yarıçapı ve gücü. */
const PUS_CENTER = {
  x: LANDMARKS.kemerler.reduce((sum, p) => sum + p.x, 0) / LANDMARKS.kemerler.length,
  z: LANDMARKS.kemerler.reduce((sum, p) => sum + p.y, 0) / LANDMARKS.kemerler.length,
};
const PUS_RADIUS = 230;
const PUS_STRENGTH = 0.9;
const PUS_LIGHT = new Vector3(0.78, 0.8, 0.9);

export interface SnowSettings {
  /** 0 = kar yok, 1 = tipi. */
  amount: number;
  /** Yatay sürüklenme (düşüş hızına oran). */
  wind: number;
}

interface PixelPipelineProps {
  /** Bir piksel kaç ekran pikseline büyütülsün? */
  pixelSize?: number;
  /** Kanal başına renk basamağı (azaldıkça daha "retro"). */
  levels?: number;
  sky: SkyRuntime;
  snow: SnowSettings;
  /** Karın zamanı (saniye); hareket azaltılınca durur. */
  clock: { value: number };
}

/** Son işlem gama uzayında çalışır: renkler dönüştürülmeden, olduğu gibi yazılır. */
const gammaColor = (hex: number) => new Color().setRGB(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255, LinearSRGBColorSpace);
const SNOW_DAY = gammaColor(0xf4f8ff);
const SNOW_NIGHT = gammaColor(0xa9b8dc);

/** Kontur rengi: 0 = sabit mor-siyah mürekkep, 1 = nesnenin kendi renginin koyusu. */
const INK_TINT = 0.6;
/** Titremenin gücü (0 = yok, 1 = tam). Aydınlık yüzeylerde kendiliğinden hafifler (pixelPost.ts). */
const DITHER = 1;
/** Temas gölgesinin en koyu hâli (yakında); uzakta OCCLUSION_FAR. */
const OCCLUSION_NEAR = 0.22;
const OCCLUSION_FAR = 0.08;
/** Üst kenar ışığı (yakında); uzakta RIM_FAR (küçük nesneler ışıldayıp gürültü yapmasın). */
const RIM_NEAR = 0.55;
const RIM_FAR = 0.1;
/** Gündüz bulut gölgelerinin koyuluğu (gece söner, karda biraz, tipide daha çok azalır). */
const CLOUD_SHADE = 0.13;

const smooth = (t: number) => {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
};

function lowResTarget(withDepth: boolean): WebGLRenderTarget {
  const rt = new WebGLRenderTarget(1, 1, { minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: withDepth });
  if (withDepth) rt.depthTexture = new DepthTexture(1, 1);
  return rt;
}

function fullscreen(material: ShaderMaterial): { scene: Scene; mesh: Mesh } {
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  const scene = new Scene();
  scene.add(mesh);
  return { scene, mesh };
}

// levels 24: yumuşak renk geçişleri, gölgelerde titreme (16 daha "retro", 32 neredeyse düz). docs/gorsel-rehber.md
export function PixelPipeline({ pixelSize = 2, levels = 24, sky, snow, clock }: PixelPipelineProps) {
  const { gl, scene, size, viewport } = useThree();
  const dpr = viewport.dpr;
  const devicePixel = devicePixelSize(pixelSize, dpr);
  /** Bir dünya pikselinin CSS pikseli olarak boyu (kontur eşiği bununla hesaplanır). */
  const cssPixel = devicePixel / dpr;

  /** Sahnenin düşük çözünürlüklü rengi ve derinliği; efektlerin sonucu. */
  const targets = useMemo(() => ({ scene: lowResTarget(true), post: lowResTarget(false) }), []);

  const passes = useMemo(() => {
    const effects = new ShaderMaterial({
      vertexShader: PIXEL_POST_VERTEX,
      fragmentShader: PIXEL_POST_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tColor: { value: targets.scene.texture },
        tDepth: { value: targets.scene.depthTexture },
        uLowRes: { value: new Vector2(1, 1) },
        uNear: { value: 1 },
        uFar: { value: 5000 },
        uLevels: { value: levels },
        uInkThreshold: { value: 1.2 },
        uInkStrength: { value: 0.85 },
        uInkTint: { value: INK_TINT },
        uDither: { value: DITHER },
        uInk: { value: new Color("#1b1424") },
        uSaturation: { value: 1.12 },
        uShadowTint: { value: new Vector3(1, 1, 1) },
        uShadowStrength: { value: 0 },
        uHighlightTint: { value: new Vector3(1, 1, 1) },
        uHighlightStrength: { value: 0 },
        uGlow: { value: 0 },
        uGlowEdge: { value: 0.7 },
        uOcclusion: { value: OCCLUSION_NEAR },
        uRim: { value: RIM_NEAR },
        uPixelWorld: { value: 1 },
        uClouds: { value: 0 },
        uCameraWorld: { value: new Matrix4() },
        uFrustum: { value: new Vector4() },
        uTime: { value: 0 },
        uSnow: { value: 0 },
        uWind: { value: 0 },
        uSnowShift: { value: new Vector2() },
        uSnowColor: { value: SNOW_DAY.clone() },
        uPerspective: { value: 0 },
        uPixelPerDepth: { value: 0.001 },
        uInkMin: { value: 0.9 },
        uZenith: { value: new Vector3() },
        uHorizon: { value: new Vector3() },
        uHaze: { value: new Vector2(1e5, 1e5 + 1) },
        uSunDir: { value: new Vector3(0, 1, 0) },
        uSunColor: { value: new Vector3(1, 1, 1) },
        uSunSize: { value: 1 },
        uMist: { value: new Vector4(PUS_CENTER.x, PUS_CENTER.z, PUS_RADIUS, 0) },
        uMistColor: { value: new Vector3() },
      },
    });
    const blit = new ShaderMaterial({
      vertexShader: PIXEL_POST_VERTEX,
      fragmentShader: PIXEL_BLIT_FRAGMENT,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        tPost: { value: targets.post.texture },
        uLowRes: { value: new Vector2(1, 1) },
        uPixel: { value: 2 },
        uShake: { value: new Vector2() },
      },
    });
    return { effects, blit, effectsQuad: fullscreen(effects), blitQuad: fullscreen(blit), camera: new OrthographicCamera(-1, 1, 1, -1, 0, 1) };
  }, [targets, levels]);

  useEffect(() => {
    const width = Math.max(1, Math.ceil((size.width * dpr) / devicePixel));
    const height = Math.max(1, Math.ceil((size.height * dpr) / devicePixel));
    targets.scene.setSize(width, height);
    targets.post.setSize(width, height);
    (passes.effects.uniforms.uLowRes.value as Vector2).set(width, height);
    (passes.blit.uniforms.uLowRes.value as Vector2).set(width, height);
    passes.blit.uniforms.uPixel.value = devicePixel;
  }, [size, dpr, devicePixel, targets, passes]);

  useEffect(
    () => () => {
      targets.scene.dispose();
      targets.post.dispose();
      passes.effects.dispose();
      passes.blit.dispose();
      passes.effectsQuad.mesh.geometry.dispose();
      passes.blitQuad.mesh.geometry.dispose();
    },
    [targets, passes],
  );

  const origin = useMemo(() => new Vector3(), []);

  useFrame(({ camera }) => {
    const cam = camera as OrthographicCamera | PerspectiveCamera;
    const uniforms = passes.effects.uniforms;
    uniforms.uNear.value = cam.near;
    uniforms.uFar.value = cam.far;
    // Uzaktayken bir piksel birçok dünya birimini kapsar: kontur eşiği ona göre büyür ve kontur hafifler,
    // yoksa küçük ağaçlar kara noktalara dönüşür. Yaklaştıkça kontur, temas gölgesi ve kenar ışığı belirginleşir.
    const worldZoom = cameraWorldZoom(cam, size);
    const near = smooth((worldZoom - 1.2) / 3);
    const pixelWorld = cssPixel / pixelsPerUnit(cam, size);
    uniforms.uPixelWorld.value = pixelWorld;
    uniforms.uInkThreshold.value = Math.max(0.9, pixelWorld * 0.8);
    uniforms.uInkStrength.value = 0.3 + 0.55 * near;
    uniforms.uOcclusion.value = OCCLUSION_FAR + (OCCLUSION_NEAR - OCCLUSION_FAR) * near;
    uniforms.uRim.value = RIM_FAR + (RIM_NEAR - RIM_FAR) * near;
    uniforms.uSaturation.value = sky.saturation;

    const grade = colorGradeAt(sky.hour, sky.lamp);
    (uniforms.uShadowTint.value as Vector3).set(...grade.shadowTint);
    uniforms.uShadowStrength.value = grade.shadowStrength;
    (uniforms.uHighlightTint.value as Vector3).set(...grade.highlightTint);
    uniforms.uHighlightStrength.value = grade.highlightStrength;
    // Gündüz de efektler hafifçe parlar (eşik yüksek: güneşli kar ya da beyaz çadır parlamaz).
    uniforms.uGlow.value = Math.max(grade.glow, DAY_GLOW);
    const night = Math.min(1, Math.max(0, (grade.glow - 0.15) / 0.6));
    uniforms.uGlowEdge.value = DAY_GLOW_EDGE + (0.7 - DAY_GLOW_EDGE) * night;

    // Bulut gölgeleri: pikselin dünya noktası için kamera matrisi ve yakınlıkla daralmış izdüşüm kutusu.
    uniforms.uClouds.value = CLOUD_SHADE * (1 - sky.lamp) * (1 - 0.45 * snow.amount);
    cam.updateMatrixWorld();
    (uniforms.uCameraWorld.value as Matrix4).copy(cam.matrixWorld);
    const focus = cinemaFocus(cam);
    if (isPerspective(cam)) {
      // Perspektif: izdüşüm kutusu 1 birim uzaklıkta; piksel boyu uzaklıkla büyür. Gök kubbesi, güneş ya da ay ve pus.
      const tan = Math.tan((cam.fov * Math.PI) / 360) / cam.zoom;
      (uniforms.uFrustum.value as Vector4).set(-tan * cam.aspect, tan * cam.aspect, -tan, tan);
      uniforms.uPerspective.value = 1;
      uniforms.uPixelPerDepth.value = (2 * tan) / (uniforms.uLowRes.value as Vector2).y;
      uniforms.uInkMin.value = CINEMA_INK_MIN;
      const state = skyAt(sky.hour);
      (uniforms.uZenith.value as Vector3).set(...state.zenith);
      (uniforms.uHorizon.value as Vector3).set(...state.horizon);
      const hazeFrom = Math.max(HAZE_MIN, (focus?.distance ?? 100) * HAZE_FROM);
      (uniforms.uHaze.value as Vector2).set(hazeFrom, hazeFrom + HAZE_LENGTH);
      (uniforms.uSunDir.value as Vector3).set(...state.lightDirection).normalize();
      const day = state.source === "gunes";
      const [r, g, b] = day ? state.lightColor : MOON_COLOR;
      (uniforms.uSunColor.value as Vector3).set(r, g, b).lerp(WHITE, day ? 0.35 : 0);
      uniforms.uSunSize.value = Math.cos(day ? SUN_RADIUS : MOON_RADIUS);
      (uniforms.uMist.value as Vector4).w = PUS_STRENGTH;
      (uniforms.uMistColor.value as Vector3).set(...state.mist).lerp(PUS_LIGHT, 0.35);
    } else {
      const cx = (cam.left + cam.right) / 2;
      const cy = (cam.top + cam.bottom) / 2;
      const dx = (cam.right - cam.left) / (2 * cam.zoom);
      const dy = (cam.top - cam.bottom) / (2 * cam.zoom);
      (uniforms.uFrustum.value as Vector4).set(cx - dx, cx + dx, cy - dy, cy + dy);
      uniforms.uPerspective.value = 0;
      uniforms.uInkMin.value = 0.9;
      (uniforms.uMist.value as Vector4).w = 0;
    }

    // Kar: dünyanın başlangıç noktasının ekrandaki yeri, karın dünyayla birlikte kaymasını sağlar.
    uniforms.uSnow.value = snow.amount;
    uniforms.uWind.value = snow.wind;
    uniforms.uTime.value = clock.value;
    if (snow.amount > 0) {
      const low = uniforms.uLowRes.value as Vector2;
      // Perspektifte başlangıç noktası kameranın arkasında kalabilir: bakılan nokta kullanılır.
      if (focus) origin.set(focus.x, focus.y, focus.z).project(cam);
      else origin.set(0, 0, 0).project(cam);
      (uniforms.uSnowShift.value as Vector2).set((origin.x * 0.5 + 0.5) * low.x, (origin.y * 0.5 + 0.5) * low.y);
      (uniforms.uSnowColor.value as Color).lerpColors(SNOW_NIGHT, SNOW_DAY, 1 - sky.lamp);
    }

    gl.setRenderTarget(targets.scene);
    gl.render(scene, cam);
    gl.setRenderTarget(targets.post);
    gl.render(passes.effectsQuad.scene, passes.camera);
    gl.setRenderTarget(null);
    (passes.blit.uniforms.uShake.value as Vector2).set(screenShake.x, screenShake.y);
    gl.render(passes.blitQuad.scene, passes.camera);
  }, 1);

  return null;
}
