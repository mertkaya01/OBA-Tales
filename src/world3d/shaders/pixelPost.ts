/**
 * PİKSEL DİORAMA SON İŞLEMİ — iki geçiş:
 *
 *   A. Efekt geçişi (PIXEL_POST_FRAGMENT): düşük çözünürlüklü sahne dokusunun her pikseli için BİR kez çalışır ve
 *      sonucu yine düşük çözünürlüklü bir dokuya yazar:
 *        1. renk doygunluğu ve günün saatine göre renk tonu (gölgeler serin, aydınlıklar sıcak; living/grade.ts),
 *        2. temas gölgesi: derinliğin iki yarıçaptaki ikinci türevi içbükey köşeleri bulur (çadırın, ağacın,
 *           karakterin dibi koyulaşır; düz yamaç ve uzak arka plan etkilenmez),
 *        3. gündüz karada ve denizde yavaşça kayan bulut gölgeleri (dünyaya bağlı; derinlikten dünya noktası bulunur),
 *        4. gece ışıklarının çevresine piksel parlaması (ateş, Kut Kapısı, çadır ve fener ışıkları),
 *        5. sınırlı renk basamağına indirirken 4×4 Bayer titreme: koyu tonlarda tam, aydınlık düz yüzeylerde hafif,
 *        6. mürekkep kontur (derinliğin Laplace'ı; nesnenin kendi renginin koyusuyla karışır) ve nesnelerin üst
 *           kenarında ince ışık (piksel çizimlerdeki gibi üstten gelen ışık hissi),
 *        7. hava karlıysa üç katman piksel kar tanesi.
 *   B. Büyütme geçişi (PIXEL_BLIT_FRAGMENT): ekranın her pikseline tam sayı oranla (uPixel) en yakın düşük çözünürlük
 *      pikselini kopyalar. Ekran pikseli başına tek doku okuması: telefonda da hafif.
 *
 * Efektlerin bütün maliyeti dünya piksel sayısıyla orantılıdır, ekran çözünürlüğüyle değil.
 */

export const PIXEL_POST_VERTEX = /* glsl */ `
void main() {
  gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

export const PIXEL_POST_FRAGMENT = /* glsl */ `
#include <packing>

uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform vec2 uLowRes;
uniform float uNear;
uniform float uFar;
uniform float uLevels;
uniform float uInkThreshold;
uniform float uInkStrength;
uniform float uInkTint;
uniform float uDither;
uniform vec3 uInk;
uniform float uSaturation;
uniform vec3 uShadowTint;
uniform float uShadowStrength;
uniform vec3 uHighlightTint;
uniform float uHighlightStrength;
uniform float uGlow;
/** Parlamanın eşiği: gece düşük (fenerler, ateş), gündüz yüksek (yalnızca efektler ve kendi ışığıyla parlayanlar). */
uniform float uGlowEdge;
uniform float uOcclusion;
uniform float uRim;
/** Bir düşük çözünürlük pikselinin kapladığı dünya birimi (derinlik farkları piksel cinsinden ölçülsün). */
uniform float uPixelWorld;
/** Bulut gölgelerinin koyuluğu (0 = yok; gece ve tipide azalır). */
uniform float uClouds;
/** Kameranın dünya matrisi ve yakınlık uygulanmış izdüşüm kutusu (sol, sağ, alt, üst): pikselin dünya noktası. */
uniform mat4 uCameraWorld;
uniform vec4 uFrustum;
uniform float uTime;
uniform float uSnow;
uniform float uWind;
uniform vec2 uSnowShift;
uniform vec3 uSnowColor;

const vec3 LUMA = vec3( 0.2126, 0.7152, 0.0722 );

float kbHash( vec2 p ) {
  return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
}

// Bir kar katmanı: ızgaranın her hücresinde en fazla bir tane; tane düşer, rüzgârla kayar, hafifçe salınır.
// uSnowShift dünyanın ekrandaki kayması: kamera kaydırılınca kar da dünyayla birlikte gider (parallax ile).
float kbSnowLayer( vec2 px, float cell, float speed, float size, float parallax, float density, float seed ) {
  vec2 p = px - uSnowShift * parallax;
  p.y += uTime * speed;
  p.x += uTime * speed * uWind;
  vec2 c = floor( p / cell );
  float h = kbHash( c + seed );
  if ( h > density ) return 0.0;
  vec2 local = p - c * cell;
  vec2 flake = vec2( kbHash( c + seed + 17.0 ), kbHash( c + seed + 41.0 ) ) * ( cell - size - 3.0 ) + 1.5;
  flake.x += sin( uTime * 1.6 + h * 40.0 ) * 1.2;
  vec2 d = floor( local ) - floor( flake );
  return ( d.x >= 0.0 && d.x < size && d.y >= 0.0 && d.y < size ) ? 1.0 : 0.0;
}

float viewDepth( vec2 uv ) {
  return -orthographicDepthToViewZ( texture2D( tDepth, uv ).x, uNear, uFar );
}

vec3 sceneColor( vec2 uv ) {
  return pow( max( texture2D( tColor, uv ).rgb, 0.0 ), vec3( 1.0 / 2.2 ) );
}

// 2×2 Bayer: [0 2; 3 1]  →  4×4 = 4·B2(düşük bitler) + B2(yüksek bitler)
float bayer2( vec2 p ) {
  return mod( 2.0 * p.x + 3.0 * p.y, 4.0 );
}

float bayer4( vec2 p ) {
  vec2 q = mod( p, 4.0 );
  return 4.0 * bayer2( mod( q, 2.0 ) ) + bayer2( floor( q / 2.0 ) );
}

// Yumuşak değer gürültüsü (bulut gölgeleri).
float kbNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  float a = kbHash( i );
  float b = kbHash( i + vec2( 1.0, 0.0 ) );
  float c = kbHash( i + vec2( 0.0, 1.0 ) );
  float e = kbHash( i + vec2( 1.0, 1.0 ) );
  return mix( mix( a, b, f.x ), mix( c, e, f.x ), f.y );
}

// Pikselin dünyadaki noktası (dik izdüşüm: ekran konumu + derinlik).
vec3 kbWorldAt( vec2 uv, float depth ) {
  vec2 xy = vec2( mix( uFrustum.x, uFrustum.y, uv.x ), mix( uFrustum.z, uFrustum.w, uv.y ) );
  return ( uCameraWorld * vec4( xy, -depth, 1.0 ) ).xyz;
}

// Rengi parlaklığını koruyarak bir tona kaydırır.
vec3 kbTint( vec3 color, vec3 tint, float amount ) {
  vec3 t = tint / max( dot( tint, LUMA ), 1e-3 );
  return mix( color, color * t, amount );
}

// İçbükeylik: iki karşı komşunun ortalaması bu pikselden ne kadar önde (kameraya yakın)? Düz yüzeyde 0.
float kbCrease( vec2 uv, vec2 o, float d ) {
  float a = viewDepth( uv + o );
  float b = viewDepth( uv - o );
  // Fark piksel cinsinden: gölgenin genişliği her yakınlıkta ekranda aynı kalır.
  float c = ( d - 0.5 * ( a + b ) ) / uPixelWorld;
  // Çok büyük farklar (önde uzun bir nesne, uçurum) gölge sayılmaz: hale oluşmasın.
  return smoothstep( 0.6, 2.6, c ) * ( 1.0 - smoothstep( 6.0, 12.0, c ) );
}

void main() {
  vec2 texel = 1.0 / uLowRes;
  vec2 px = floor( gl_FragCoord.xy );
  vec2 uv = ( px + 0.5 ) * texel;

  vec3 color = sceneColor( uv );

  // Biraz daha canlı renk (oyuncak diorama hissi)
  float luma = dot( color, LUMA );
  color = mix( vec3( luma ), color, uSaturation );

  // Renk tonu: gölgeler serin, aydınlıklar sıcak (günün saatine göre).
  luma = dot( color, LUMA );
  color = kbTint( color, uShadowTint, uShadowStrength * ( 1.0 - smoothstep( 0.05, 0.55, luma ) ) );
  color = kbTint( color, uHighlightTint, uHighlightStrength * smoothstep( 0.45, 0.95, luma ) );

  float d = viewDepth( uv );

  // Bulut gölgeleri: dünyaya bağlı, rüzgârla kayan iri lekeler; kenarı piksel piksel (titreme basamaklar).
  if ( uClouds > 0.0 ) {
    vec3 w = kbWorldAt( uv, d );
    vec2 p = w.xz / 380.0 + uTime * vec2( 0.011, 0.004 );
    float n = kbNoise( p ) * 0.62 + kbNoise( p * 2.4 + 7.3 ) * 0.38;
    float shade = smoothstep( 0.6, 0.7, n ) * uClouds;
    color = kbTint( color * ( 1.0 - shade ), vec3( 0.78, 0.86, 1.0 ), shade * 1.4 );
  }

  // Temas gölgesi: ağırlık dikeyde (eğik bakışta duvarın dibi pikselin üstünde kalır); yanlar hafif, yarıçap küçük
  // ki direk ve karakter çevresinde hale olmasın.
  if ( uOcclusion > 0.0 ) {
    float occ = 0.0;
    occ += kbCrease( uv, vec2( 0.0, 1.0 ) * texel, d );
    occ += kbCrease( uv, vec2( 0.0, 2.0 ) * texel, d );
    occ += kbCrease( uv, vec2( 0.0, 3.0 ) * texel, d ) * 0.6;
    occ += kbCrease( uv, vec2( 1.0, 1.0 ) * texel, d ) * 0.35;
    occ += kbCrease( uv, vec2( -1.0, 1.0 ) * texel, d ) * 0.35;
    occ += kbCrease( uv, vec2( 2.0, 0.0 ) * texel, d ) * 0.25;
    occ = min( 1.0, occ / 2.2 );
    color *= 1.0 - occ * uOcclusion;
  }

  // Işıkların parlaması: çevredeki parlak piksellerden yayılan ışıltı. Gece fenerler ve ateş; gündüz eşik yüksek,
  // yalnızca efektler (kılıç izi, yıldızlar, alev) birkaç dünya pikseli hale bırakır.
  if ( uGlow > 0.0 ) {
    vec3 glow = vec3( 0.0 );
    for ( int i = 0; i < 12; i++ ) {
      float a = float( i ) * 0.5236 + 0.26;
      float r = i < 6 ? 2.0 : 4.0;
      if ( mod( float( i ), 2.0 ) == 1.0 ) r += 1.0;
      vec3 s = sceneColor( uv + vec2( cos( a ), sin( a ) ) * r * texel );
      float bright = max( max( s.r, s.g ), s.b );
      glow += s * smoothstep( uGlowEdge, 1.0, bright ) * ( r < 3.5 ? 1.0 : 0.55 );
    }
    color += glow * ( uGlow * 0.11 );
  }

  // Düzenli titremeyle renk basamaklama: koyu tonlarda tam desen, aydınlık düz yüzeylerde hafif.
  float tone = dot( color, LUMA );
  float amount = uDither * mix( 1.0, 0.3, smoothstep( 0.22, 0.62, tone ) );
  float threshold = ( ( bayer4( px ) + 0.5 ) / 16.0 - 0.5 ) * amount;
  color = floor( color * uLevels + threshold + 0.5 ) / uLevels;

  // Mürekkep kontur: derinlik Laplace'ı pozitifse bu piksel komşularından öndedir → kenar.
  float up = viewDepth( uv + vec2( 0.0, texel.y ) );
  float laplace =
    viewDepth( uv + vec2( texel.x, 0.0 ) ) +
    viewDepth( uv - vec2( texel.x, 0.0 ) ) +
    up +
    viewDepth( uv - vec2( 0.0, texel.y ) ) -
    4.0 * d;
  float ink = smoothstep( uInkThreshold, uInkThreshold * 2.5, laplace );
  // Üst kenar: hemen üstündeki piksel çok gerideyse (arka plan) bu piksel nesnenin üst kenarıdır → ince ışık.
  float rim = smoothstep( uInkThreshold, uInkThreshold * 2.5, up - d ) * uRim;
  vec3 inkColor = mix( uInk, color * vec3( 0.3, 0.28, 0.36 ), uInkTint );
  color = mix( color, inkColor, ink * uInkStrength * ( 1.0 - 0.75 * rim ) );
  color = mix( color, min( vec3( 1.0 ), color * 1.28 + vec3( 0.05, 0.045, 0.03 ) ), rim * 0.6 );

  // Kar: uzak, orta ve yakın katman (yakındakiler daha iri, daha hızlı, daha parlak).
  if ( uSnow > 0.0 ) {
    float snow = kbSnowLayer( px, 7.0, 9.0, 1.0, 0.6, 0.12 * uSnow, 3.0 ) * 0.55;
    snow = max( snow, kbSnowLayer( px, 11.0, 15.0, 1.0, 0.8, 0.2 * uSnow, 11.0 ) * 0.8 );
    snow = max( snow, kbSnowLayer( px, 19.0, 26.0, 2.0, 1.0, 0.26 * uSnow, 29.0 ) * 0.95 );
    color = mix( color, uSnowColor, snow );
  }

  gl_FragColor = vec4( clamp( color, 0.0, 1.0 ), 1.0 );
}
`;

/** Büyütme: ekran pikselinden düşük çözünürlük pikseline tam sayı oranla (her dünya pikseli eşit boy kare). */
export const PIXEL_BLIT_FRAGMENT = /* glsl */ `
uniform sampler2D tPost;
uniform vec2 uLowRes;
/** Bir düşük çözünürlük pikselinin ekrandaki boyu (cihaz pikseli, tam sayı). */
uniform float uPixel;
/** Ekran sarsıntısı (dünya pikseli, tam sayı; vuruş anlarında). */
uniform vec2 uShake;

void main() {
  vec2 px = clamp( floor( gl_FragCoord.xy / uPixel ) + uShake, vec2( 0.0 ), uLowRes - 1.0 );
  gl_FragColor = texture2D( tPost, ( px + 0.5 ) / uLowRes );
}
`;
