import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.js';
import { FACTORY_SCENERY_CONFIG } from './sceneryConfig.js';
import { GLSL_SCENERY_COMMON } from './sceneryFlora.js';
import {
  clamp,
  createPrng,
  fbm2D,
  getRiverChannel,
  lerp,
  MAX_WATER_RIPPLES,
  sampleTerrainHeight,
  sampleTerrainNormal,
  SCENERY_SETTINGS,
  smoothstep,
} from './sceneryLogic.js';

function setColorFromRawHex(targetColor, hex, gain = 1.0) {
  if (typeof hex !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(hex)) return;
  const r = (Number.parseInt(hex.slice(1, 3), 16) / 255) * gain;
  const g = (Number.parseInt(hex.slice(3, 5), 16) / 255) * gain;
  const b = (Number.parseInt(hex.slice(5, 7), 16) / 255) * gain;
  targetColor.setRGB(r, g, b);
}

// ============================================================================
// 1. Shared Physically-Calibrated Sky, Sun, Material & Physics Uniform Rig
// ============================================================================
export function createSharedSceneryUniforms() {
  return {
    uTime: { value: 0 },
    uWindPhase: { value: 0 },
    uWindSpeed: { value: 0.66 },
    uWindDir: { value: new THREE.Vector2(0.92, -0.39) },
    uWindWaveScale: { value: 1.0 },
    uGustWaveZ: { value: -999 },
    uGustWaveStrength: { value: 0 },

    uSunDir: { value: new THREE.Vector3(0.28, 0.22, -0.93).normalize() },
    uSunColor: { value: new THREE.Color(1.38, 1.04, 0.68) },
    uSkyZenith: { value: new THREE.Color(0.09, 0.17, 0.30) },
    uHazeColor: { value: new THREE.Color(0.34, 0.42, 0.50) },
    uSunHazeColor: { value: new THREE.Color(0.92, 0.74, 0.50) },
    uAmbientIntensity: { value: 1.0 },
    uStarVisibility: { value: 1.0 },
    uAurora: { value: 0.0 },

    uCloudCover: { value: 0.62 },
    uCloudBreakSize: { value: 0.36 },
    uCloudDarkness: { value: 1.0 },
    uCloudShadowStrength: { value: 0.66 },
    uCloudDriftSpeed: { value: 1.0 },
    uMistDensity: { value: 0.16 },
    uFogStartDist: { value: 10.0 },
    uRibbonOpacity: { value: 0.11 },
    uMoteIntensity: { value: 1.0 },

    uBladeHeightScale: { value: 1.0 },
    uBladeWidthScale: { value: 1.0 },
    uBladeStiffness: { value: 1.0 },
    uFlutterAmount: { value: 1.0 },
    uSeasonWarmth: { value: 0.76 },
    uWheatStemCol: { value: new THREE.Color(0.50, 0.35, 0.12) },
    uWheatEarCol: { value: new THREE.Color(0.76, 0.55, 0.20) },
    uGrassRootCol: { value: new THREE.Color(0.04, 0.09, 0.03) },
    uGrassTipCol: { value: new THREE.Color(0.46, 0.55, 0.24) },
    uRootAOStrength: { value: 0.88 },
    uSubsurfaceScatter: { value: 1.0 },
    uWindSheenIntensity: { value: 0.22 },

    uPineFoliageTint: { value: new THREE.Color(1, 1, 1) },
    uPineCoreShadow: { value: 0.76 },
    uPineBackscatter: { value: 0.95 },
    uGraniteWarmCol: { value: new THREE.Color(0.50, 0.41, 0.37) },
    uGraniteCoolCol: { value: new THREE.Color(0.42, 0.43, 0.45) },
    uLichenAmount: { value: 0.65 },
    uRockWetGloss: { value: 0.85 },
    uMountainSnowLine: { value: 14.0 },

    uWaterLevel: { value: -0.32 },
    uRiverFlow: { value: 1.0 },
    uWaveChop: { value: 1.0 },
    uWaterClarity: { value: 1.0 },
    uDeepWaterCol: { value: new THREE.Color(0.015, 0.055, 0.065) },
    uCausticsIntensity: { value: 0.65 },
    uFoamIntensity: { value: 1.0 },
    uFresnelStrength: { value: 1.0 },
    uSunGlitterIntensity: { value: 1.0 },
    uRippleStrength: { value: 1.0 },
  };
}

const _cZenithNight = new THREE.Color(0.02, 0.04, 0.09);
const _cZenithBase = new THREE.Color(0.09, 0.16, 0.28);
const _cZenithDay = new THREE.Color(0.12, 0.26, 0.50);
const _cZenithStorm = new THREE.Color(0.08, 0.11, 0.16);

const _cHazeNight = new THREE.Color(0.05, 0.08, 0.14);
const _cHazeBase = new THREE.Color(0.36, 0.41, 0.46);
const _cHazeDay = new THREE.Color(0.42, 0.54, 0.68);
const _cHazeStorm = new THREE.Color(0.24, 0.29, 0.35);

const _cSunLow = new THREE.Color(1.48, 0.86, 0.42);
const _cSunMid = new THREE.Color(1.36, 1.12, 0.80);
const _cSunHigh = new THREE.Color(1.28, 1.22, 1.12);
const _cTint = new THREE.Color();

export function syncSharedUniforms(uniforms, state, params) {
  const cfg = params || FACTORY_SCENERY_CONFIG[state.setting] || FACTORY_SCENERY_CONFIG.camas;
  const preset = SCENERY_SETTINGS[state.setting] || SCENERY_SETTINGS.camas;

  uniforms.uTime.value = state.time;
  uniforms.uWindPhase.value = state.windPhase;
  uniforms.uWindSpeed.value = state.effectiveWind;
  uniforms.uWindDir.value.set(Math.cos(state.windAngle), -Math.sin(state.windAngle)).normalize();
  uniforms.uWindWaveScale.value = cfg.windWaveScale ?? 1.0;
  uniforms.uGustWaveZ.value = state.gustWaveZ;
  uniforms.uGustWaveStrength.value = state.gustWaveStrength;

  uniforms.uAmbientIntensity.value = cfg.ambientIntensity ?? 1.0;
  uniforms.uStarVisibility.value = cfg.starVisibility ?? 1.0;
  uniforms.uAurora.value = Math.max(state.aurora, cfg.auroraIntensity ?? 0.0);

  const cloudCover = clamp(cfg.cloudCover ?? state.cloudCover, 0.0, 0.98);
  uniforms.uCloudCover.value = cloudCover;
  uniforms.uCloudBreakSize.value = cfg.cloudBreakSize ?? 0.36;
  uniforms.uCloudDarkness.value = cfg.cloudDarkness ?? 1.0;
  uniforms.uCloudShadowStrength.value = cfg.cloudShadowStrength ?? 0.66;
  uniforms.uCloudDriftSpeed.value = cfg.cloudDriftSpeed ?? 1.0;
  uniforms.uMistDensity.value = clamp(cfg.mistDensity ?? state.mistDensity, 0.0, 0.96);
  uniforms.uFogStartDist.value = cfg.fogStartDist ?? 10.0;
  uniforms.uRibbonOpacity.value = cfg.ribbonOpacity ?? 0.11;
  uniforms.uMoteIntensity.value = cfg.moteIntensity ?? 1.0;

  uniforms.uBladeHeightScale.value = cfg.bladeHeightScale ?? 1.0;
  uniforms.uBladeWidthScale.value = cfg.bladeWidthScale ?? 1.0;
  uniforms.uBladeStiffness.value = cfg.bladeStiffness ?? 1.0;
  uniforms.uFlutterAmount.value = cfg.flutterAmount ?? 1.0;
  uniforms.uSeasonWarmth.value = clamp(cfg.seasonWarmth ?? state.seasonWarmth, 0.0, 1.0);
  setColorFromRawHex(uniforms.uWheatStemCol.value, cfg.wheatStemColor);
  setColorFromRawHex(uniforms.uWheatEarCol.value, cfg.wheatEarColor);
  setColorFromRawHex(uniforms.uGrassRootCol.value, cfg.grassRootColor);
  setColorFromRawHex(uniforms.uGrassTipCol.value, cfg.grassTipColor);
  uniforms.uRootAOStrength.value = cfg.rootAOStrength ?? 0.88;
  uniforms.uSubsurfaceScatter.value = cfg.subsurfaceScatter ?? 1.0;
  uniforms.uWindSheenIntensity.value = cfg.windSheenIntensity ?? 0.22;

  setColorFromRawHex(uniforms.uPineFoliageTint.value, cfg.pineFoliageTint);
  uniforms.uPineCoreShadow.value = cfg.pineCoreShadow ?? 0.76;
  uniforms.uPineBackscatter.value = cfg.pineBackscatter ?? 0.95;
  setColorFromRawHex(uniforms.uGraniteWarmCol.value, cfg.graniteWarmColor);
  setColorFromRawHex(uniforms.uGraniteCoolCol.value, cfg.graniteCoolColor);
  uniforms.uLichenAmount.value = cfg.lichenAmount ?? 0.65;
  uniforms.uRockWetGloss.value = cfg.rockWetGloss ?? 0.85;
  uniforms.uMountainSnowLine.value = cfg.mountainSnowLine ?? 14.0;

  const waterOffset = cfg.waterLevelOffset ?? 0.0;
  uniforms.uWaterLevel.value = preset.waterLevel + waterOffset;
  uniforms.uRiverFlow.value = state.riverFlow * (cfg.riverFlowSpeed ?? 1.0);
  uniforms.uWaveChop.value = cfg.waveChop ?? 1.0;
  uniforms.uWaterClarity.value = cfg.waterClarity ?? 1.0;
  setColorFromRawHex(uniforms.uDeepWaterCol.value, cfg.deepWaterColor);
  uniforms.uCausticsIntensity.value = cfg.causticsIntensity ?? 0.65;
  uniforms.uFoamIntensity.value = cfg.foamIntensity ?? 1.0;
  uniforms.uFresnelStrength.value = cfg.fresnelStrength ?? 1.0;
  uniforms.uSunGlitterIntensity.value = cfg.sunGlitterIntensity ?? 1.0;
  uniforms.uRippleStrength.value = cfg.rippleStrength ?? 1.0;

  // Sun vector & calibrated sky/haze colors
  const sunElev = clamp(cfg.sunElevation ?? state.sunElevation, 0.03, 0.98);
  const altRad = lerp(0.05, 0.86, Math.pow(sunElev, 0.95));
  const defaultAzim = state.setting === 'serenity' ? 0.22 : state.setting === 'sawtooth' ? 0.15 : -0.18;
  const azimRad = typeof cfg.sunAzimuth === 'number' ? cfg.sunAzimuth : defaultAzim;

  uniforms.uSunDir.value
    .set(Math.sin(azimRad) * Math.cos(altRad), Math.sin(altRad), -Math.cos(azimRad) * Math.cos(altRad))
    .normalize();

  setColorFromRawHex(_cZenithBase, cfg.skyZenithColor);
  setColorFromRawHex(_cHazeBase, cfg.skyHazeColor);
  setColorFromRawHex(_cSunLow, cfg.sunColorLow, 1.48);
  setColorFromRawHex(_cSunHigh, cfg.sunColorHigh, 1.28);
  _cSunMid.copy(_cSunLow).lerp(_cSunHigh, 0.65);

  const dayMix = smoothstep(0.06, 0.34, sunElev);
  const highMix = smoothstep(0.34, 0.84, sunElev);
  const stormMix = smoothstep(0.42, 0.90, cloudCover) * 0.78;

  uniforms.uSkyZenith.value
    .copy(_cZenithNight)
    .lerp(_cZenithBase, dayMix)
    .lerp(_cZenithDay, highMix * 0.55)
    .lerp(_cZenithStorm, stormMix);

  uniforms.uHazeColor.value
    .copy(_cHazeNight)
    .lerp(_cHazeBase, dayMix)
    .lerp(_cHazeDay, highMix * 0.55)
    .lerp(_cHazeStorm, stormMix);

  uniforms.uSunColor.value
    .copy(_cSunLow)
    .lerp(_cSunMid, smoothstep(0.14, 0.46, sunElev))
    .lerp(_cSunHigh, smoothstep(0.46, 0.88, sunElev));

  const sunDim =
    lerp(0.24, 1.0, smoothstep(0.03, 0.20, sunElev)) *
    lerp(1.0, 0.74, stormMix) *
    (cfg.sunIntensity ?? 1.0);
  uniforms.uSunColor.value.multiplyScalar(sunDim);

  uniforms.uSunHazeColor.value
    .copy(uniforms.uHazeColor.value)
    .lerp(uniforms.uSunColor.value, 0.65);

  if (state.skyTintStrength > 0.01) {
    _cTint.setRGB(state.skyTintRgb[0], state.skyTintRgb[1], state.skyTintRgb[2]);
    uniforms.uHazeColor.value.lerp(_cTint, state.skyTintStrength * 0.42);
    uniforms.uSunHazeColor.value.lerp(_cTint, state.skyTintStrength * 0.55);
    uniforms.uSunColor.value.lerp(_cTint.clone().multiplyScalar(1.25), state.skyTintStrength * 0.38);
  }
}

// ============================================================================
// 2. Volumetric Raymarched Sky, Dramatic Storm-Break Clouds & Aurora Dome
// ============================================================================
export function createVolumetricSkyDome(sharedUniforms) {
  const geo = new THREE.SphereGeometry(250, 48, 32);
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...sharedUniforms },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = position;
        vec4 wp = modelMatrix * vec4(position + cameraPosition, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldDir;

      uniform float uTime;
      uniform float uWindPhase;
      uniform float uCloudCover;
      uniform float uCloudBreakSize;
      uniform float uCloudDarkness;
      uniform float uCloudDriftSpeed;
      uniform float uStarVisibility;
      uniform float uAurora;
      uniform vec2 uWindDir;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uHazeColor;
      uniform vec3 uSunHazeColor;

      ${GLSL_SCENERY_COMMON}

      float cloudDensity(vec2 p, vec3 rd) {
        vec2 drift = uWindDir * (uWindPhase * 0.055 * uCloudDriftSpeed);
        float base = fbm2(p * 0.42 - drift) * 0.5 + 0.5;
        float billow = 1.0 - abs(vnoise2(p * 0.98 - drift * 1.35));
        float detail = fbm2(p * 2.45 + drift * 0.8) * 0.5 + 0.5;
        float raw = base * 0.56 + billow * 0.30 + detail * 0.14;

        float sunAlign = clamp(dot(rd, uSunDir), 0.0, 1.0);
        float breakHole = safePow(sunAlign, 18.0) * uCloudBreakSize;

        float thresh = mix(0.68, 0.26, uCloudCover) + breakHole;
        return smoothstep(thresh, thresh + 0.30, raw);
      }

      void main() {
        vec3 rd = normalize(vWorldDir);
        float sunDot = clamp(dot(rd, uSunDir), 0.0, 1.0);

        float horizonT = exp(-max(rd.y, 0.0) * 5.2);
        vec3 sky = mix(uSkyZenith, uHazeColor, horizonT);
        float mieGlow = safePow(sunDot, 8.0) * 0.46 + safePow(sunDot, 36.0) * 0.62;
        sky = mix(sky, uSunHazeColor * 1.18, clamp(mieGlow, 0.0, 0.90));

        float sunDisc = smoothstep(0.9992, 0.99988, sunDot);
        sky += uSunColor * (sunDisc * 2.6 + safePow(sunDot, 220.0) * 0.85);

        float nightVis = (1.0 - smoothstep(0.05, 0.22, uSunDir.y)) * uStarVisibility;
        if (nightVis > 0.01 && rd.y > 0.05) {
          vec2 starCell = floor(rd.xz / (rd.y + 0.35) * 190.0);
          float sh = hash12(starCell);
          if (sh > 0.994) {
            float tw = 0.6 + 0.4 * sin(uTime * 2.5 + sh * 90.0);
            sky += vec3(0.85, 0.92, 1.0) * (sh - 0.994) * 120.0 * tw * nightVis * (1.0 - uCloudCover * 0.75);
          }
        }

        if (uAurora > 0.008 && rd.y > 0.04) {
          vec2 auv = rd.xz / (rd.y + 0.28);
          float curtainWave = sin(auv.x * 3.4 + uTime * 0.45 + fbm2(auv * 1.2) * 2.5);
          float rays = safePow(max(0.001, 0.55 + 0.45 * curtainWave), 2.4);
          float band = exp(-safePow(abs(auv.y + 1.35 + sin(auv.x * 1.5) * 0.35), 2.0) * 1.4);
          float aurMask = rays * band * smoothstep(0.04, 0.28, rd.y) * uAurora;
          vec3 aurCol = mix(vec3(0.10, 0.95, 0.58), vec3(0.45, 0.28, 0.95), smoothstep(0.18, 0.62, rd.y));
          sky += aurCol * aurMask * 0.85;
        }

        if (rd.y > -0.015) {
          float planeDist = 3.0 / (max(rd.y, 0.0) + 0.14);
          vec2 baseUv = rd.xz * planeDist;
          vec2 sunStep = normalize(uSunDir.xz + vec2(0.0001)) * 0.26;

          float d0 = cloudDensity(baseUv, rd);
          if (d0 > 0.003) {
            float dSun1 = cloudDensity(baseUv + sunStep, rd);
            float dSun2 = cloudDensity(baseUv + sunStep * 2.5, rd);
            float lightTrans = exp(-(dSun1 * 1.55 + dSun2 * 1.15) * uCloudDarkness);

            float powder = 1.0 - exp(-d0 * 3.4);
            float silverLining = safePow(sunDot, 8.0) * 1.45 + safePow(sunDot, 36.0) * 2.4;

            vec3 darkBase = mix(vec3(0.06, 0.08, 0.11), uSkyZenith * 0.52, 0.32) / max(0.35, uCloudDarkness);
            vec3 litTop = mix(vec3(0.76, 0.78, 0.80), uSunColor * 1.04, 0.58);

            vec3 cloudCol = mix(darkBase, litTop, clamp(lightTrans * (0.48 + 0.52 * powder), 0.0, 1.0));
            cloudCol += uSunColor * silverLining * lightTrans * (1.0 - d0 * 0.42) * 0.92;

            float horizonFade = smoothstep(-0.01, 0.14, rd.y);
            cloudCol = mix(uHazeColor * 0.88, cloudCol, horizonFade * 0.88 + 0.12);

            float alpha = clamp(d0 * (0.82 + uCloudCover * 0.28) * smoothstep(-0.015, 0.04, rd.y), 0.0, 0.97);
            sky = mix(sky, cloudCol, alpha);
          }
        } else {
          vec3 dryHorizonFloor = mix(uHazeColor * 0.78, vec3(0.22, 0.19, 0.12), clamp(-rd.y * 14.0, 0.0, 1.0));
          sky = dryHorizonFloor;
        }

        gl_FragColor = vec4(clamp(sky, vec3(0.0), vec3(8.0)), 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh };
}

// ============================================================================
// 3. Distant Mountain Ranges: Soldier Mountains (Camas) & Sawtooth Batholith Crags
// ============================================================================
export function createDistantMountainRange(sharedUniforms) {
  const segX = 300;
  const segZ = 56;
  const geo = new THREE.PlaneGeometry(580, 130, segX, segZ);
  geo.rotateX(-Math.PI / 2);

  const uniforms = {
    ...sharedUniforms,
    uBiome: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying float vRidgeElev;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vRidgeElev = position.y;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying float vRidgeElev;

      uniform float uTime;
      uniform float uBiome;
      uniform float uCloudCover;
      uniform float uCloudShadowStrength;
      uniform float uCloudDriftSpeed;
      uniform float uMistDensity;
      uniform float uFogStartDist;
      uniform float uAmbientIntensity;
      uniform float uSeasonWarmth;
      uniform float uMountainSnowLine;
      uniform vec3 uGraniteWarmCol;
      uniform vec3 uGraniteCoolCol;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uHazeColor;
      uniform vec3 uSunHazeColor;

      ${GLSL_SCENERY_COMMON}

      void main() {
        vec3 N = normalize(vNormalW);
        float cragA = fbm3(vWorldPos * 0.14);
        float cragB = fbm3(vWorldPos * 0.42 + vec3(5.2, 1.8, 9.1));
        N = normalize(N + vec3(cragA * 0.28, 0.0, cragB * 0.28));

        float slope = 1.0 - clamp(N.y, 0.0, 1.0);
        float cloudShadow = sampleCloudShadowExt(vWorldPos.xz * 0.45, uTime, uCloudCover, uCloudShadowStrength, uCloudDriftSpeed);

        vec3 rockCol;
        float snow = 0.0;

        if (uBiome < 0.5 || uBiome > 1.5) {
          float springMix = step(1.5, uBiome);
          vec3 sageFoothill = mix(
            mix(vec3(0.20, 0.24, 0.15), vec3(0.34, 0.29, 0.17), uSeasonWarmth * 0.7),
            vec3(0.14, 0.25, 0.12),
            springMix
          );
          vec3 timberBelt   = vec3(0.08, 0.14, 0.09);
          vec3 alpineTalus  = uGraniteCoolCol * 0.65;

          float timberMask = smoothstep(3.5, 11.5, vRidgeElev) * (1.0 - smoothstep(16.5, 22.0, vRidgeElev));
          rockCol = mix(sageFoothill, timberBelt, timberMask * (1.0 - slope * 0.7));
          rockCol = mix(rockCol, alpineTalus, smoothstep(13.0, 20.0, vRidgeElev + cragA * 2.5) + slope * 0.35);

          snow = smoothstep(uMountainSnowLine, uMountainSnowLine + 4.5, vRidgeElev + cragB * 2.8) * smoothstep(0.64, 0.22, slope);
        } else {
          vec3 lodgepoleBase = vec3(0.06, 0.12, 0.07);
          vec3 pinkGranite   = uGraniteWarmCol * 0.92;
          vec3 shadowGranite = uGraniteCoolCol * 0.56;

          float striation = vnoise3(vec3(vWorldPos.x * 0.28, vWorldPos.y * 0.48, vWorldPos.z * 0.28));
          vec3 granite = mix(shadowGranite, pinkGranite, 0.52 + 0.48 * striation);
          rockCol = mix(lodgepoleBase, granite, smoothstep(2.5, 9.0, vRidgeElev + slope * 8.5));

          float gully = smoothstep(0.10, -0.28, cragA);
          snow = smoothstep(uMountainSnowLine, uMountainSnowLine + 8.0, vRidgeElev + gully * 7.0) * smoothstep(0.78, 0.28, slope);
        }

        vec3 snowCol = vec3(0.88, 0.92, 0.98);
        vec3 albedo = mix(rockCol, snowCol, clamp(snow, 0.0, 0.92));

        float ndl = max(dot(N, uSunDir), 0.0);
        vec3 skyAmb = mix(vec3(0.08, 0.11, 0.18), uSkyZenith * 0.42 + uHazeColor * 0.35, 0.72) * uAmbientIntensity;
        vec3 col = albedo * (skyAmb * (0.48 + 0.52 * clamp(N.y, 0.0, 1.0)) + uSunColor * ndl * cloudShadow * 1.25);

        col = applyAerialPerspectiveExt(col, vWorldPos, cameraPosition, uSunDir, uHazeColor, uSunHazeColor, uMistDensity * 0.82, uFogStartDist);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(8.0)), 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, -1.6, -138);
  mesh.frustumCulled = false;

  function rebuildForSetting(settingId) {
    mesh.visible = true;
    uniforms.uBiome.value = settingId === 'camas' ? 0.0 : settingId === 'sawtooth' ? 1.0 : 2.0;

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const lx = pos.getX(i);
      const lz = pos.getZ(i);
      const depthT = smoothstep(64.0, -58.0, lz);

      let h = 0;
      if (settingId === 'sawtooth') {
        const r1 = 1.0 - Math.abs(fbm2D(lx * 0.028 + 1.4, lz * 0.032 - 2.1, 4));
        const r2 = 1.0 - Math.abs(fbm2D(lx * 0.068 - 3.7, lz * 0.068 + 0.9, 3));
        const gendarmes = Math.pow(clamp(r1, 0, 1), 2.3) * 32.0 + Math.pow(clamp(r2, 0, 1), 2.1) * 10.5;
        const rangeEnvelope =
          (0.66 + 0.34 * Math.cos(lx * 0.018)) *
          smoothstep(0.02, 0.56, depthT) *
          (1.0 - smoothstep(0.88, 1.0, depthT) * 0.35);
        h = gendarmes * rangeEnvelope + smoothstep(0.0, 0.35, depthT) * 2.8;
      } else {
        const r1 = 1.0 - Math.abs(fbm2D(lx * 0.019 - 0.8, lz * 0.024 + 1.5, 4));
        const rolling = fbm2D(lx * 0.035 + 5.1, lz * 0.035, 3) * 0.5 + 0.5;
        const smokyDome = 7.5 * Math.exp(-((lx + 14.0) * (lx + 14.0)) * 0.00055);
        const envelope =
          smoothstep(0.03, 0.62, depthT) * (1.0 - smoothstep(0.9, 1.0, depthT) * 0.3);
        h = (Math.pow(clamp(r1, 0, 1), 1.65) * 19.5 + rolling * 5.6 + smokyDome) * envelope + smoothstep(0.0, 0.25, depthT) * 2.2;
      }

      pos.setY(i, h);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }

  return { mesh, rebuildForSetting };
}

// ============================================================================
// 4. High-Resolution Terrain & Underwater Cobble/Caustics Mesh
// ============================================================================
export function createSceneryTerrain(sharedUniforms) {
  const SEG = 216;
  const geo = new THREE.PlaneGeometry(2, 1, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  // Warp normalized XZ grid (u in [-1,1], rawZ in [-0.5,+0.5]) preserving +Y front-face winding!
  // Foreground keeps ~0.5m precision while flanks & horizon stretch to x in [-285,+285], z in [-180,+22].
  {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i); // [-1, 1]
      const v = 0.5 - p.getZ(i); // 0 at near (+0.5) -> 1 at far (-0.5), monotonic in Z!
      const au = Math.abs(u);
      const su = u < 0 ? -1 : 1;
      let wx;
      if (au <= 0.62) {
        wx = (u / 0.62) * 36.0;
      } else {
        const t = (au - 0.62) / 0.38;
        wx = su * (36.0 + t * 54.0 + t * t * 195.0);
      }

      let wz;
      if (v <= 0.70) {
        wz = 22.0 - (v / 0.70) * 78.0;
      } else {
        const t = (v - 0.70) / 0.30;
        wz = -56.0 - (t * 36.0 + t * t * 88.0);
      }
      p.setXYZ(i, wx, 0, wz);
    }
    p.needsUpdate = true;
  }

  const uniforms = {
    ...sharedUniforms,
    uBiome: { value: 0.0 },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;

      uniform float uTime;
      uniform float uWindPhase;
      uniform float uWindSpeed;
      uniform float uWindWaveScale;
      uniform vec2 uWindDir;
      uniform float uGustWaveZ;
      uniform float uGustWaveStrength;
      uniform float uBiome;
      uniform float uSeasonWarmth;
      uniform float uCloudCover;
      uniform float uCloudShadowStrength;
      uniform float uCloudDriftSpeed;
      uniform float uMistDensity;
      uniform float uFogStartDist;
      uniform float uAmbientIntensity;
      uniform float uRockWetGloss;
      uniform float uWaterLevel;
      uniform vec3 uWheatEarCol;
      uniform vec3 uGrassRootCol;
      uniform vec3 uGrassTipCol;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uHazeColor;
      uniform vec3 uSunHazeColor;

      ${GLSL_SCENERY_COMMON}

      vec3 sampleRiverCobbles(vec2 p) {
        vec2 n = floor(p);
        vec2 f = fract(p);
        float minD = 8.0;
        vec2 bestId = vec2(0.0);
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = hash22(n + g);
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < minD) {
              minD = d;
              bestId = n + g;
            }
          }
        }
        float stoneRim = smoothstep(0.44, 0.12, sqrt(minD));
        float h = hash12(bestId);
        vec3 c1 = vec3(0.36, 0.30, 0.26);
        vec3 c2 = vec3(0.24, 0.27, 0.30);
        vec3 c3 = vec3(0.44, 0.38, 0.28);
        vec3 c4 = vec3(0.14, 0.16, 0.18);
        vec3 stone = h < 0.3 ? c1 : (h < 0.6 ? c2 : (h < 0.85 ? c3 : c4));
        return stone * (0.42 + 0.64 * stoneRim);
      }

      void main() {
        vec3 N = normalize(vNormalW);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float cloudShadow = sampleCloudShadowExt(vWorldPos.xz, uTime, uCloudCover, uCloudShadowStrength, uCloudDriftSpeed);
        float gust = sampleWindGustFieldExt(vWorldPos.xz, uWindDir, uWindPhase, uGustWaveZ, uGustWaveStrength, uWindWaveScale);

        vec3 albedo;
        float specMask = 0.0;

        if (uBiome < 0.5) {
          float farBlend = smoothstep(-15.0, -36.0, vWorldPos.z);
          vec3 nearLoam = mix(vec3(0.08, 0.09, 0.04), vec3(0.16, 0.12, 0.05), uSeasonWarmth);
          vec3 farWheat = mix(vec3(0.22, 0.30, 0.11), uWheatEarCol * 0.82, uSeasonWarmth);
          float microRow = vnoise2(vWorldPos.xz * 2.4);
          farWheat *= 0.88 + 0.12 * microRow + gust * 0.20 * (0.4 + 0.6 * uWindSpeed);
          albedo = mix(nearLoam, farWheat, farBlend);
        } else if (uBiome < 1.5) {
          vec3 cobbles = sampleRiverCobbles(vWorldPos.xz * 4.2) * 0.68 + sampleRiverCobbles(vWorldPos.xz * 11.5) * 0.32;
          vec3 pineDuff = vec3(0.14, 0.11, 0.07) * (0.82 + 0.34 * (fbm2(vWorldPos.xz * 1.4) * 0.5 + 0.5));
          vec3 sedgeTurf = mix(uGrassRootCol * 1.2, uGrassTipCol * 0.45, uSeasonWarmth * 0.55 + 0.25);

          float aboveWater = vWorldPos.y - uWaterLevel;
          float bankVeg = smoothstep(0.18, 0.76, aboveWater);
          albedo = mix(cobbles, mix(pineDuff, sedgeTurf, 0.62), bankVeg);

          float wetness = (1.0 - smoothstep(-0.04, 0.26, aboveWater)) * clamp(uRockWetGloss, 0.0, 1.5);
          albedo *= mix(1.0, 0.38, clamp(wetness, 0.0, 1.0));
          specMask = wetness * 0.65;
        } else {
          float farBlend = smoothstep(-14.0, -38.0, vWorldPos.z);
          vec3 deepRoot = uGrassRootCol;
          vec3 lushCanopy = mix(uGrassRootCol, uGrassTipCol, 0.44) * (0.90 + gust * 0.24);
          // Distant drifts of wild indigo-violet Camas lilies (Camassia quamash) in damp June swales (not water!)
          float camasDrift = smoothstep(0.32, 0.72, fbm2(vWorldPos.xz * 0.085 + vec2(3.1, -1.7))) * smoothstep(-22.0, -48.0, vWorldPos.z) * (1.0 - smoothstep(-75.0, -110.0, vWorldPos.z));
          lushCanopy = mix(lushCanopy, vec3(0.22, 0.25, 0.56), camasDrift * 0.34);
          albedo = mix(deepRoot, lushCanopy, farBlend);
        }

        float ndl = max(dot(N, uSunDir), 0.0);
        vec3 skyAmb = mix(vec3(0.07, 0.10, 0.11), uSkyZenith * 0.34 + uHazeColor * 0.28, 0.68) * uAmbientIntensity;
        vec3 col = albedo * (skyAmb * (0.48 + 0.52 * clamp(N.y, 0.0, 1.0)) + uSunColor * ndl * cloudShadow * 1.15);

        if (uBiome < 0.5) {
          float farSheen = smoothstep(-20.0, -40.0, vWorldPos.z) * gust * (0.35 + uWindSpeed * 0.45);
          col += mix(vec3(0.92, 0.78, 0.44), uSunColor, 0.5) * farSheen * 0.15 * (0.4 + 0.6 * cloudShadow);
        }

        if (specMask > 0.01) {
          vec3 H = normalize(uSunDir + viewDir + vec3(0.0, 0.001, 0.0));
          float spec = safePow(clamp(dot(N, H), 0.0, 1.0), 38.0);
          col += uSunColor * spec * specMask * cloudShadow;
        }

        col = applyAerialPerspectiveExt(col, vWorldPos, cameraPosition, uSunDir, uHazeColor, uSunHazeColor, uMistDensity, uFogStartDist);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(8.0)), 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  function rebuildForSetting(settingId) {
    uniforms.uBiome.value = settingId === 'camas' ? 0.0 : settingId === 'sawtooth' ? 1.0 : 2.0;
    const pos = geo.attributes.position;
    const norm = geo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = sampleTerrainHeight(settingId, x, z);
      pos.setY(i, y);
      const n = sampleTerrainNormal(settingId, x, z, 0.28);
      norm.setXYZ(i, n.x, n.y, n.z);
    }
    pos.needsUpdate = true;
    norm.needsUpdate = true;
  }

  return { mesh, rebuildForSetting };
}

// ============================================================================
// 5. Sawtooth Batholith Glacial Granite Boulders & Shoreline River Cobbles
// ============================================================================
export function createSawtoothGraniteRocks(sharedUniforms, boulders) {
  const group = new THREE.Group();

  const graniteMat = new THREE.ShaderMaterial({
    uniforms: { ...sharedUniforms },
    vertexShader: /* glsl */ `
      attribute vec3 aRockMeta;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec3 vMeta;

      void main() {
        vMeta = aRockMeta;
        vec4 wp = instanceMatrix * vec4(position, 1.0);
        wp = modelMatrix * wp;
        vWorldPos = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;
      varying vec3 vNormalW;
      varying vec3 vMeta;

      uniform float uTime;
      uniform float uWaterLevel;
      uniform float uCloudCover;
      uniform float uCloudShadowStrength;
      uniform float uCloudDriftSpeed;
      uniform float uMistDensity;
      uniform float uFogStartDist;
      uniform float uAmbientIntensity;
      uniform vec3 uGraniteWarmCol;
      uniform vec3 uGraniteCoolCol;
      uniform float uLichenAmount;
      uniform float uRockWetGloss;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uHazeColor;
      uniform vec3 uSunHazeColor;

      ${GLSL_SCENERY_COMMON}

      void main() {
        vec3 viewDir = normalize(cameraPosition - vWorldPos);

        vec3 p3 = vWorldPos * 2.3 + vec3(vMeta.x, vMeta.x * 0.7, vMeta.x * 1.3);
        float macroRock = fbm3(p3 * 0.65);
        float medGrain  = fbm3(p3 * 2.4 + vec3(4.1, 8.3, 2.7));
        float fineMica  = hash13(floor(p3 * 22.0));

        vec3 N = normalize(vNormalW + vec3(
          fbm3(p3 * 1.8) * 0.16,
          medGrain * 0.10,
          fbm3(p3 * 1.8 + vec3(9.4)) * 0.16
        ));

        vec3 feldsparPink = uGraniteWarmCol;
        vec3 coolGranite  = uGraniteCoolCol;
        vec3 milkyQuartz  = mix(uGraniteCoolCol, vec3(0.75, 0.74, 0.72), 0.55);
        vec3 biotiteMica  = vec3(0.11, 0.12, 0.14);

        vec3 granite = mix(coolGranite, feldsparPink, smoothstep(-0.35, 0.35, macroRock));
        granite = mix(granite, milkyQuartz, smoothstep(0.18, 0.55, medGrain) * 0.65);
        granite = mix(granite, biotiteMica, step(0.84, fineMica) * 0.75);

        float crevice = smoothstep(0.0, 0.22, abs(macroRock + medGrain * 0.35));
        granite *= 0.68 + 0.32 * crevice;

        float aboveWater = vWorldPos.y - uWaterLevel;
        float lichenMask = smoothstep(0.52, 0.86, N.y) * smoothstep(0.26, 0.62, aboveWater) * smoothstep(0.05, 0.52, macroRock + vMeta.z * 0.35);
        vec3 lichenCol = mix(vec3(0.28, 0.35, 0.15), vec3(0.13, 0.23, 0.09), smoothstep(-0.2, 0.4, medGrain));
        vec3 albedo = mix(granite, lichenCol, clamp(lichenMask * uLichenAmount, 0.0, 0.95));

        float lapWave = sin(vWorldPos.x * 4.5 + vWorldPos.z * 3.8 - uTime * 3.2) * 0.024;
        float wetness = (1.0 - smoothstep(-0.04, 0.22, aboveWater + lapWave)) * clamp(uRockWetGloss / 0.85, 0.0, 1.6);
        float wetClamped = clamp(wetness, 0.0, 1.0);
        albedo *= mix(1.0, 0.32, wetClamped);

        float cloudShadow = sampleCloudShadowExt(vWorldPos.xz, uTime, uCloudCover, uCloudShadowStrength, uCloudDriftSpeed);
        float ndl = max(dot(N, uSunDir), 0.0);
        float baseAO = smoothstep(-0.25, 0.35, aboveWater) * 0.32 + 0.68;
        vec3 skyAmb = mix(vec3(0.06, 0.09, 0.13), uSkyZenith * 0.36 + uHazeColor * 0.30, 0.72) * uAmbientIntensity;

        vec3 col = albedo * (skyAmb * (0.42 + 0.58 * clamp(N.y, 0.0, 1.0)) + uSunColor * ndl * cloudShadow * 1.22) * baseAO;

        vec3 H = normalize(uSunDir + viewDir + vec3(0.0, 0.001, 0.0));
        float roughExp = mix(24.0, 78.0, wetClamped);
        float spec = safePow(clamp(dot(N, H), 0.0, 1.0), roughExp) * mix(0.08, uRockWetGloss, wetClamped);
        col += uSunColor * spec * (0.35 + 0.65 * cloudShadow);

        col = applyAerialPerspectiveExt(col, vWorldPos, cameraPosition, uSunDir, uHazeColor, uSunHazeColor, uMistDensity, uFogStartDist);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(8.0)), 1.0);
      }
    `,
  });

  const baseGeo = new THREE.IcosahedronGeometry(1.0, 5);
  const bPos = baseGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const vx = bPos.getX(i);
    const vy = bPos.getY(i);
    const vz = bPos.getZ(i);
    const d1 = fbm2D(vx * 1.4 + vy * 0.9, vz * 1.4 - vy * 0.7, 3);
    const d2 = Math.abs(fbm2D(vx * 2.8 - 3.1, vz * 2.8 + vy * 1.5, 2));
    const scale = 1.0 + d1 * 0.22 - d2 * 0.10;
    const bottomFlat = vy < -0.35 ? lerp(1.0, 0.72, (-vy - 0.35) / 0.65) : 1.0;
    bPos.setXYZ(i, vx * scale, vy * scale * bottomFlat, vz * scale);
  }
  baseGeo.computeVertexNormals();

  const rand = createPrng(0x524f434b);
  const COBBLES = 165;
  const totalInstances = boulders.length + COBBLES;
  const instMesh = new THREE.InstancedMesh(baseGeo, graniteMat, totalInstances);
  const metaArr = new Float32Array(totalInstances * 3);
  const dummy = new THREE.Object3D();

  let idx = 0;
  for (const b of boulders) {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set((rand() - 0.5) * 0.18, b.rotY, b.rotZ);
    dummy.scale.set(b.scaleX, b.scaleY, b.scaleZ);
    dummy.updateMatrix();
    instMesh.setMatrixAt(idx, dummy.matrix);
    metaArr[idx * 3] = b.seed;
    metaArr[idx * 3 + 1] = 0;
    metaArr[idx * 3 + 2] = (rand() - 0.3) * 0.8;
    idx++;
  }

  for (let c = 0; c < COBBLES; c++) {
    const z = 8.0 - Math.pow(rand(), 0.92) * 42.0;
    const { centerX, halfWidth } = getRiverChannel(z);
    const side = rand() < 0.5 ? -1 : 1;
    const band = rand() < 0.74 ? 0.80 + rand() * 0.55 : rand() * 0.75;
    const x = centerX + side * halfWidth * band;
    const gy = sampleTerrainHeight('sawtooth', x, z);
    const r = 0.14 + Math.pow(rand(), 1.8) * 0.34;
    dummy.position.set(x, gy + r * 0.30, z);
    dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
    dummy.scale.set(r * (0.9 + rand() * 0.4), r * (0.48 + rand() * 0.25), r * (0.85 + rand() * 0.4));
    dummy.updateMatrix();
    instMesh.setMatrixAt(idx, dummy.matrix);
    metaArr[idx * 3] = rand() * 50;
    metaArr[idx * 3 + 1] = 0;
    metaArr[idx * 3 + 2] = rand() * 0.5;
    idx++;
  }

  instMesh.instanceMatrix.needsUpdate = true;
  baseGeo.setAttribute('aRockMeta', new THREE.InstancedBufferAttribute(metaArr, 3));
  instMesh.frustumCulled = false;
  group.add(instMesh);

  return { group };
}

// ============================================================================
// 6. Photorealistic Glassy Freestone River & Dark Storm-Lit Ocean Shader
// ============================================================================
export function createSceneryWater(sharedUniforms, boulders) {
  const geo = new THREE.PlaneGeometry(240, 220, 180, 180);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, -96);

  const boulderVecs = [];
  for (let i = 0; i < 14; i++) {
    const b = boulders[i];
    if (b) {
      boulderVecs.push(new THREE.Vector4(b.x, b.z, b.radius, b.inWater ? 1.0 : 0.0));
    } else {
      boulderVecs.push(new THREE.Vector4(0, 999, 0.5, 0.0));
    }
  }

  const rippleVecs = [];
  for (let i = 0; i < MAX_WATER_RIPPLES; i++) {
    rippleVecs.push(new THREE.Vector4(0, 999, 99, 0));
  }

  const uniforms = {
    ...sharedUniforms,
    uWaterMode: { value: 0.0 },
    uBoulders: { value: boulderVecs },
    uRipples: { value: rippleVecs },
  };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: true,
    vertexShader: /* glsl */ `
      attribute float aBedY;
      varying vec3 vWorldPos;
      varying float vBedY;

      uniform float uTime;
      uniform float uWaterMode;
      uniform float uWindSpeed;
      uniform float uRiverFlow;
      uniform float uWaveChop;

      ${GLSL_SCENERY_COMMON}

      void main() {
        vBedY = aBedY;
        vec4 wp = modelMatrix * vec4(position, 1.0);

        if (uWaterMode > 1.5) {
          float swell = sin(wp.x * 0.18 + wp.z * 0.24 - uTime * (1.3 + uWindSpeed * 0.6)) * 0.085
                      + cos(wp.x * 0.31 - wp.z * 0.19 - uTime * 1.7) * 0.055;
          wp.y += swell * (0.5 + uWindSpeed * 0.5) * uWaveChop;
        } else {
          float chop = sin(wp.z * 2.2 - uTime * 4.5 * uRiverFlow + wp.x * 1.7) * 0.015 * uWaveChop;
          wp.y += chop;
        }

        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vWorldPos;
      varying float vBedY;

      uniform float uTime;
      uniform float uWindPhase;
      uniform float uWindSpeed;
      uniform vec2 uWindDir;
      uniform float uRiverFlow;
      uniform float uWaveChop;
      uniform float uWaterClarity;
      uniform vec3 uDeepWaterCol;
      uniform float uCausticsIntensity;
      uniform float uFoamIntensity;
      uniform float uFresnelStrength;
      uniform float uSunGlitterIntensity;
      uniform float uRippleStrength;
      uniform float uWaterMode;
      uniform float uWaterLevel;
      uniform float uCloudCover;
      uniform float uCloudShadowStrength;
      uniform float uCloudDriftSpeed;
      uniform float uMistDensity;
      uniform float uFogStartDist;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform vec3 uSkyZenith;
      uniform vec3 uHazeColor;
      uniform vec3 uSunHazeColor;
      uniform vec4 uBoulders[14];
      uniform vec4 uRipples[${MAX_WATER_RIPPLES}];

      ${GLSL_SCENERY_COMMON}

      vec3 sampleRiverbedRefraction(vec2 xz, float depth, vec2 normalOffset) {
        vec2 refractedXZ = xz + normalOffset * clamp(depth * 0.45, 0.04, 0.38);

        vec2 cell = floor(refractedXZ * 4.6);
        vec2 f = fract(refractedXZ * 4.6) - 0.5;
        float h = hash12(cell);
        float stoneShape = smoothstep(0.52, 0.14, length(f + (hash22(cell) - 0.5) * 0.35));
        vec3 pebbleCol = mix(
          vec3(0.16, 0.14, 0.12),
          mix(vec3(0.32, 0.26, 0.22), vec3(0.13, 0.17, 0.19), step(0.5, h)),
          stoneShape
        );

        vec2 cUv1 = refractedXZ * 2.6 + vec2(0.0, -uTime * 1.15);
        vec2 cUv2 = refractedXZ * 3.4 + vec2(0.4, -uTime * 0.85);
        float c1 = 1.0 - abs(vnoise2(cUv1));
        float c2 = 1.0 - abs(vnoise2(cUv2));
        float caustic = safePow(clamp(c1 * c2, 0.0, 1.0), 3.8) * exp(-depth * 0.95);

        vec3 litBed = pebbleCol * (0.35 + uSunColor * 0.45) + uSunColor * caustic * uCausticsIntensity;

        float invClar = 1.0 / max(0.15, uWaterClarity);
        vec3 absorb = exp(-depth * vec3(2.10, 0.92, 0.72) * invClar);
        return mix(uDeepWaterCol, litBed, absorb);
      }

      void main() {
        float depth = uWaterLevel - vBedY;
        if (depth <= 0.004) discard;

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float flowT = uTime * (1.35 * uRiverFlow);

        vec2 grad = vec2(0.0);
        float foam = 0.0;

        if (uWaterMode < 1.5) {
          vec2 flowUvA = vec2(vWorldPos.x * 1.95, vWorldPos.z * 1.40 - flowT * 2.2);
          vec2 flowUvB = vec2(vWorldPos.x * 4.40 + 3.1, vWorldPos.z * 3.50 - flowT * 3.3);
          float wA = fbm2(flowUvA);
          float wB = fbm2(flowUvB);
          grad += vec2(wA * 0.22 + wB * 0.12, (wA - wB) * 0.18) * uWaveChop;

          float riffle = smoothstep(0.48, 0.10, depth) * (0.5 + 0.5 * vnoise2(flowUvB * 1.4));
          grad += vec2(riffle * 0.14, -riffle * 0.16) * uWaveChop;
          foam += smoothstep(0.68, 0.95, riffle) * 0.20 * uFoamIntensity;

          for (int i = 0; i < 14; i++) {
            vec4 b = uBoulders[i];
            if (b.w > 0.5) {
              vec2 rel = vWorldPos.xz - b.xy;
              float r = b.z;
              float dist = length(rel);

              float collar = exp(-safePow(abs(dist - r * 1.04) / (r * 0.30), 2.0)) * smoothstep(0.45, -0.55, rel.y / max(dist, 0.01));
              float downZ = rel.y;
              if (downZ > -r * 0.25 && downZ < r * 5.8) {
                float wakeHalfW = r * 0.72 + max(0.0, downZ) * 0.26;
                float crossFrac = abs(rel.x) / max(0.15, wakeHalfW);
                float vArm = exp(-safePow(abs(crossFrac - 0.78) * 3.2, 2.0));
                float coreTurb = exp(-crossFrac * crossFrac * 1.8);
                float wakeDecay = exp(-max(0.0, downZ) / (r * 3.2)) * smoothstep(-r * 0.25, r * 0.25, downZ);
                float frothNoise = fbm2(vec2(rel.x * 3.8, rel.y * 2.4 - flowT * 4.6)) * 0.5 + 0.5;

                foam += (vArm * 0.68 + coreTurb * 0.58) * wakeDecay * smoothstep(0.32, 0.85, frothNoise) * uFoamIntensity;
                grad.x += sign(rel.x) * vArm * wakeDecay * 0.34;
                grad.y -= coreTurb * wakeDecay * 0.26;
              }
              foam += collar * 0.72 * uFoamIntensity;
              if (dist < r * 1.8) {
                grad += normalize(rel + vec2(0.001)) * collar * 0.30;
              }
            }
          }
        } else {
          vec2 windFlow = uWindDir * (uWindPhase * 1.45);
          float s1 = fbm2(vWorldPos.xz * 0.42 - windFlow * 0.70);
          float s2 = fbm2(vWorldPos.xz * 1.35 + windFlow * 1.05);
          float s3 = vnoise2(vWorldPos.xz * 3.8 - windFlow * 1.8);
          float chopScale = (0.55 + uWindSpeed * 0.65) * uWaveChop;
          grad += vec2(s1 * 0.24 + s2 * 0.14 + s3 * 0.07, s1 * 0.20 - s2 * 0.15 + s3 * 0.07) * chopScale;

          float crest = smoothstep(0.56, 0.90, s1 * 0.6 + s2 * 0.4) * smoothstep(0.65, 1.35, uWindSpeed);
          foam += crest * 0.22 * uFoamIntensity;
        }

        for (int i = 0; i < ${MAX_WATER_RIPPLES}; i++) {
          vec4 rp = uRipples[i];
          if (rp.w > 0.01) {
            vec2 dVec = vWorldPos.xz - rp.xy;
            float rDist = length(dVec);
            float waveRadius = rp.z * 3.4;
            float ringEnv = exp(-safePow(abs(rDist - waveRadius), 2.0) * 1.35) * exp(-rp.z * 0.85) * rp.w * uRippleStrength;
            if (ringEnv > 0.002) {
              float phase = sin((rDist - waveRadius) * 14.0);
              vec2 rDir = dVec / max(rDist, 0.001);
              grad += rDir * phase * ringEnv * 0.44;
              foam += max(0.0, phase) * ringEnv * 0.24 * uFoamIntensity;
            }
          }
        }

        vec3 N = normalize(vec3(-grad.x, 1.0, -grad.y));
        vec3 R = reflect(-viewDir, N);
        R.y = abs(R.y) + 0.02;
        R = normalize(R);

        float cosTheta = clamp(dot(N, viewDir), 0.0, 1.0);
        float fresnel = clamp((0.03 + 0.92 * safePow(1.0 - cosTheta, 4.4)) * uFresnelStrength, 0.0, 0.96);

        float rSun = clamp(dot(R, uSunDir), 0.0, 1.0);
        vec3 reflSky = mix(uSkyZenith * 0.72, uHazeColor * 0.78, exp(-R.y * 4.5));
        reflSky = mix(reflSky, uSunHazeColor * 1.05, clamp(safePow(rSun, 8.0) * 0.68, 0.0, 0.88));

        float rCloud = smoothstep(0.38, 0.76, fbm2(R.xz / (R.y + 0.18) * 1.1 - uWindDir * uWindPhase * 0.05) * 0.5 + 0.5);
        vec3 reflCloudCol = mix(vec3(0.06, 0.09, 0.13), uSunColor * 0.88, safePow(rSun, 5.0) * 0.75 + 0.12);
        reflSky = mix(reflSky, reflCloudCol, rCloud * uCloudCover * 0.78);

        if (uWaterMode < 1.5) {
          float pineReflMask = smoothstep(0.34, 0.04, R.y) * smoothstep(1.8, 5.2, abs(vWorldPos.x + R.x * 9.0));
          reflSky = mix(reflSky, vec3(0.02, 0.05, 0.03), pineReflMask * 0.78);
        }

        vec3 waterBody;
        if (uWaterMode < 1.5) {
          waterBody = sampleRiverbedRefraction(vWorldPos.xz, depth, grad);
        } else {
          waterBody = uDeepWaterCol;
        }

        vec3 col = mix(waterBody, reflSky, fresnel);

        vec3 H = normalize(uSunDir + viewDir + vec3(0.0, 0.001, 0.0));
        float ndh = clamp(dot(N, H), 0.0, 1.0);
        float specTight = safePow(ndh, 240.0) * 2.8;
        float specColumn = safePow(ndh, 38.0) * 0.42;
        float cloudShadow = sampleCloudShadowExt(vWorldPos.xz, uTime, uCloudCover * 0.65, uCloudShadowStrength, uCloudDriftSpeed);
        col += uSunColor * (specTight + specColumn) * uSunGlitterIntensity * (0.45 + 0.55 * cloudShadow);

        vec3 foamCol = mix(vec3(0.76, 0.82, 0.88), vec3(0.96, 0.97, 0.99), 0.65) * (0.55 + 0.45 * uSunColor);
        float edgeFoam = (uWaterMode < 1.5) ? smoothstep(0.07, 0.012, depth) * 0.24 * uFoamIntensity : 0.0;
        col = mix(col, foamCol, clamp(foam + edgeFoam, 0.0, 0.90));

        col = applyAerialPerspectiveExt(col, vWorldPos, cameraPosition, uSunDir, uHazeColor, uSunHazeColor, uMistDensity, uFogStartDist);

        float shoreAlpha = smoothstep(0.004, 0.075, depth);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(8.0)), shoreAlpha);
      }
    `,
  });

  const bedAttr = new THREE.Float32BufferAttribute(new Float32Array(geo.attributes.position.count), 1);
  geo.setAttribute('aBedY', bedAttr);

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;

  function rebuildForSetting(settingId) {
    const preset = SCENERY_SETTINGS[settingId] || SCENERY_SETTINGS.camas;
    if (!preset.hasRiver && !preset.hasOcean) {
      mesh.visible = false;
      uniforms.uWaterMode.value = 0.0;
      return;
    }

    mesh.visible = true;
    mesh.position.y = preset.waterLevel;
    mesh.scale.set(settingId === 'serenity' ? 2.4 : 1.0, 1.0, settingId === 'serenity' ? 2.4 : 1.0);
    uniforms.uWaterMode.value = preset.hasRiver ? 1.0 : 2.0;

    const pos = geo.attributes.position;
    const bedArr = bedAttr.array;
    const scaleX = mesh.scale.x;
    const scaleZ = mesh.scale.z;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) * scaleX;
      const z = pos.getZ(i) * scaleZ;
      if (settingId === 'serenity' && z < -19) {
        bedArr[i] = preset.waterLevel - 8.0;
      } else {
        bedArr[i] = sampleTerrainHeight(settingId, x, z);
      }
    }
    bedAttr.needsUpdate = true;
  }

  function update(state, params) {
    for (let i = 0; i < MAX_WATER_RIPPLES; i++) {
      const rp = state.ripples[i];
      rippleVecs[i].set(rp.x, rp.z, rp.age, rp.strength);
    }
    const preset = SCENERY_SETTINGS[state.setting] || SCENERY_SETTINGS.camas;
    if (preset.hasRiver || preset.hasOcean) {
      const wantVis = params ? Boolean(params.waterVisible) : true;
      mesh.visible = wantVis;
      mesh.position.y = preset.waterLevel + (params ? params.waterLevelOffset ?? 0 : 0);
    } else {
      mesh.visible = false;
    }
  }

  return { mesh, rebuildForSetting, update };
}

// ============================================================================
// 7. Single-Pass HDR Post-Processor (with Scissor Split-Screen A/B Support!)
// ============================================================================
export function createSceneryPostProcessor(renderer) {
  const size = new THREE.Vector2();
  renderer.getDrawingBufferSize(size);

  let rt;
  try {
    rt = new THREE.WebGLRenderTarget(Math.max(2, size.x), Math.max(2, size.y), {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      samples: renderer.capabilities.isWebGL2 ? 4 : 0,
    });
  } catch {
    rt = new THREE.WebGLRenderTarget(Math.max(2, size.x), Math.max(2, size.y), {
      type: THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
    });
  }

  const postScene = new THREE.Scene();
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const uniforms = {
    tDiffuse: { value: rt.texture },
    uResolution: { value: new THREE.Vector2(size.x, size.y) },
    uSunScreen: { value: new THREE.Vector2(0.5, 0.72) },
    uSunVisible: { value: 1.0 },
    uGodRayStrength: { value: 0.42 },
    uBloomStrength: { value: 0.18 },
    uBloomThreshold: { value: 1.05 },
    uExposure: { value: 1.02 },
    uContrast: { value: 0.16 },
    uVignetteStrength: { value: 0.28 },
    uFilmGrain: { value: 1.2 },
    uSunColor: { value: new THREE.Color(1, 0.9, 0.7) },
    uTime: { value: 0 },
  };

  const quadMat = new THREE.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;

      uniform sampler2D tDiffuse;
      uniform vec2 uResolution;
      uniform vec2 uSunScreen;
      uniform float uSunVisible;
      uniform float uGodRayStrength;
      uniform float uBloomStrength;
      uniform float uBloomThreshold;
      uniform float uExposure;
      uniform float uContrast;
      uniform float uVignetteStrength;
      uniform float uFilmGrain;
      uniform vec3 uSunColor;
      uniform float uTime;

      vec3 sanitizeHdr(vec3 c) {
        if (c.r != c.r || c.g != c.g || c.b != c.b) return vec3(0.0);
        return clamp(c, vec3(0.0), vec3(12.0));
      }

      vec3 acesFilm(vec3 x) {
        const float a = 2.51;
        const float b = 0.03;
        const float c = 2.43;
        const float d = 0.59;
        const float e = 0.14;
        return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
      }

      float ign(vec2 p) {
        return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
      }

      void main() {
        vec3 hdr = sanitizeHdr(texture2D(tDiffuse, vUv).rgb);

        if (uBloomStrength > 0.001) {
          vec2 texel = 1.0 / max(uResolution, vec2(1.0));
          vec3 bloom = vec3(0.0);
          float rPx = 3.0;
          for (int i = 0; i < 8; i++) {
            float ang = float(i) * 0.785398;
            vec2 off = vec2(cos(ang), sin(ang)) * texel * rPx * (1.0 + mod(float(i), 2.0) * 1.4);
            vec3 s = sanitizeHdr(texture2D(tDiffuse, clamp(vUv + off, 0.001, 0.999)).rgb);
            float lum = dot(s, vec3(0.2126, 0.7152, 0.0722));
            bloom += s * smoothstep(uBloomThreshold, uBloomThreshold + 1.45, lum);
          }
          hdr += (bloom * 0.125) * uBloomStrength;
        }

        if (uSunVisible > 0.01 && uGodRayStrength > 0.005) {
          vec2 delta = (uSunScreen - vUv) * 0.064;
          float jitter = ign(gl_FragCoord.xy + fract(uTime) * 100.0);
          vec2 sampleUv = vUv + delta * jitter;
          float shaft = 0.0;
          float weight = 1.0;
          for (int s = 0; s < 12; s++) {
            sampleUv += delta;
            vec2 clampedUv = clamp(sampleUv, 0.002, 0.998);
            vec3 sc = sanitizeHdr(texture2D(tDiffuse, clampedUv).rgb);
            float bright = smoothstep(1.02, 2.20, dot(sc, vec3(0.299, 0.587, 0.114)));
            shaft += bright * weight;
            weight *= 0.88;
          }
          float sunDist = length((vUv - uSunScreen) * vec2(uResolution.x / max(1.0, uResolution.y), 1.0));
          float radialMask = exp(-sunDist * 2.15);
          hdr += uSunColor * (shaft / 12.0) * radialMask * uSunVisible * uGodRayStrength;
        }

        vec3 mapped = acesFilm(hdr * uExposure);
        mapped = mix(mapped, mapped * mapped * (3.0 - 2.0 * mapped), clamp(uContrast, 0.0, 0.85));

        vec2 centered = vUv - 0.5;
        float vig = 1.0 - dot(centered, centered) * uVignetteStrength;
        mapped *= clamp(vig, 0.35, 1.0);

        vec3 srgb = pow(max(mapped, vec3(0.0)), vec3(1.0 / 2.2));
        float dither = (ign(gl_FragCoord.xy + fract(uTime * 0.37) * 64.0) - 0.5) * (uFilmGrain / 255.0);
        gl_FragColor = vec4(clamp(srgb + dither, 0.0, 1.0), 1.0);
      }
    `,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), quadMat);
  postScene.add(quad);

  const _sunWorld = new THREE.Vector3();
  const _camForward = new THREE.Vector3();

  function setSize() {
    renderer.getDrawingBufferSize(size);
    rt.setSize(Math.max(2, size.x), Math.max(2, size.y));
    uniforms.uResolution.value.set(size.x, size.y);
  }

  function applyPostUniforms(camera, sharedUniforms, state, params) {
    const cfg = params || FACTORY_SCENERY_CONFIG[state.setting] || FACTORY_SCENERY_CONFIG.camas;
    const sunElev = clamp(cfg.sunElevation ?? state.sunElevation, 0.03, 0.98);
    const cloudCover = clamp(cfg.cloudCover ?? state.cloudCover, 0.0, 0.98);

    _sunWorld.copy(sharedUniforms.uSunDir.value).multiplyScalar(220).add(camera.position);
    camera.getWorldDirection(_camForward);
    const sunFacing = _camForward.dot(sharedUniforms.uSunDir.value);
    _sunWorld.project(camera);

    uniforms.uSunScreen.value.set(_sunWorld.x * 0.5 + 0.5, _sunWorld.y * 0.5 + 0.5);
    uniforms.uSunVisible.value = smoothstep(0.05, 0.55, sunFacing);

    const baseRay = cfg.godRayStrength ?? 0.42;
    uniforms.uGodRayStrength.value = clamp(
      baseRay * (0.55 + cloudCover * 0.55 + (state.sunbeamBoost - 0.35) * 0.65) * smoothstep(0.04, 0.25, sunElev),
      0,
      1.6
    );
    uniforms.uBloomStrength.value = cfg.bloomStrength ?? 0.18;
    uniforms.uBloomThreshold.value = cfg.bloomThreshold ?? 1.05;
    uniforms.uExposure.value = cfg.exposure ?? 1.02;
    uniforms.uContrast.value = cfg.contrast ?? 0.16;
    uniforms.uVignetteStrength.value = cfg.vignetteStrength ?? 0.28;
    uniforms.uFilmGrain.value = cfg.filmGrain ?? 1.2;
    uniforms.uSunColor.value.copy(sharedUniforms.uSunColor.value);
    uniforms.uTime.value = state.time;
  }

  function render(scene, camera, sharedUniforms, state, params, scissorRectCss = null) {
    applyPostUniforms(camera, sharedUniforms, state, params);

    renderer.setScissorTest(false);
    renderer.setRenderTarget(rt);
    renderer.render(scene, camera);

    renderer.setRenderTarget(null);
    if (scissorRectCss) {
      renderer.setScissorTest(true);
      renderer.setScissor(scissorRectCss.x, scissorRectCss.y, scissorRectCss.w, scissorRectCss.h);
      renderer.autoClear = false;
      renderer.render(postScene, postCam);
      renderer.autoClear = true;
      renderer.setScissorTest(false);
    } else {
      renderer.render(postScene, postCam);
    }
  }

  return { setSize, render };
}
