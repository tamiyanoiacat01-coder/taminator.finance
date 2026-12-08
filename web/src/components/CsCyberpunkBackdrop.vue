<script>
import { cyberpunkTheme } from '../lib/cyberpunkTheme.js';

export default {
  computed: {
    theme() {
      return cyberpunkTheme;
    },
  },
};
</script>

<template>
  <div
    v-if="theme.isOn"
    class="cyberpunk-backdrop"
    aria-hidden="true"
  >
    <div class="cyberpunk-backdrop__base" />
    <div class="cyberpunk-backdrop__aurora" />
    <div class="cyberpunk-backdrop__beams" />
    <div class="cyberpunk-backdrop__halo" />
    <div class="cyberpunk-backdrop__floor" />

    <svg
      class="cyberpunk-backdrop__svg"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <!-- Main chamber hexagon lattice -->
        <pattern
          id="cyber-hex-grid"
          width="56"
          height="96"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M28 0 L56 16 L56 48 L28 64 L0 48 L0 16 Z M28 64 L28 96 M56 48 L84 64 M0 48 L-28 64"
            fill="none"
            stroke="#5CE6FF"
            stroke-width="0.85"
            stroke-opacity="0.18"
          />
          <path
            d="M0 48 L28 64 L28 96 L0 112 M56 48 L28 64 M56 80 L28 96"
            fill="none"
            stroke="#1E6BFF"
            stroke-width="0.75"
            stroke-opacity="0.16"
          />
        </pattern>

        <!-- Tighter machined hex texture inside recessed tech wall bays -->
        <pattern
          id="cyber-hex-dense"
          width="28"
          height="48"
          patternUnits="userSpaceOnUse"
        >
          <path
            d="M14 0 L28 8 L28 24 L14 32 L0 24 L0 8 Z M14 32 L14 48 M28 24 L42 32 M0 24 L-14 32"
            fill="none"
            stroke="#00D4FF"
            stroke-width="0.65"
            stroke-opacity="0.22"
          />
        </pattern>

        <radialGradient
          id="cyber-center-halo"
          cx="50%"
          cy="45%"
          r="56%"
        >
          <stop offset="0%" stop-color="#00D4FF" stop-opacity="0.5" />
          <stop offset="35%" stop-color="#1E6BFF" stop-opacity="0.34" />
          <stop offset="72%" stop-color="#0A2A6B" stop-opacity="0.16" />
          <stop offset="100%" stop-color="#041030" stop-opacity="0" />
        </radialGradient>

        <!-- Tech wall armor plate gradients -->
        <linearGradient id="tech-wall-left" x1="0%" y1="30%" x2="100%" y2="55%">
          <stop offset="0%" stop-color="#030D2B" stop-opacity="0.88" />
          <stop offset="55%" stop-color="#07215C" stop-opacity="0.76" />
          <stop offset="100%" stop-color="#0E3B96" stop-opacity="0.52" />
        </linearGradient>

        <linearGradient id="tech-wall-right" x1="100%" y1="30%" x2="0%" y2="55%">
          <stop offset="0%" stop-color="#030D2B" stop-opacity="0.88" />
          <stop offset="55%" stop-color="#07215C" stop-opacity="0.76" />
          <stop offset="100%" stop-color="#0E3B96" stop-opacity="0.52" />
        </linearGradient>

        <linearGradient id="tech-plate-inner" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#0C3282" stop-opacity="0.58" />
          <stop offset="50%" stop-color="#061B50" stop-opacity="0.74" />
          <stop offset="100%" stop-color="#041238" stop-opacity="0.82" />
        </linearGradient>

        <linearGradient id="top-shroud-grad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#02091E" stop-opacity="0.92" />
          <stop offset="100%" stop-color="#06194A" stop-opacity="0.78" />
        </linearGradient>

        <linearGradient id="top-rail-grad" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stop-color="#1E6BFF" stop-opacity="0.5" />
          <stop offset="22%" stop-color="#00D4FF" stop-opacity="0.92" />
          <stop offset="50%" stop-color="#B8F6FF" stop-opacity="1" />
          <stop offset="78%" stop-color="#00D4FF" stop-opacity="0.92" />
          <stop offset="100%" stop-color="#1E6BFF" stop-opacity="0.5" />
        </linearGradient>

        <linearGradient id="hall-wall-left" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stop-color="#0A2A6B" stop-opacity="0.2" />
          <stop offset="65%" stop-color="#1E6BFF" stop-opacity="0.24" />
          <stop offset="100%" stop-color="#00D4FF" stop-opacity="0.38" />
        </linearGradient>

        <linearGradient id="hall-wall-right" x1="100%" y1="50%" x2="0%" y2="50%">
          <stop offset="0%" stop-color="#0A2A6B" stop-opacity="0.2" />
          <stop offset="65%" stop-color="#1E6BFF" stop-opacity="0.24" />
          <stop offset="100%" stop-color="#00D4FF" stop-opacity="0.38" />
        </linearGradient>

        <linearGradient id="beam-left" x1="0%" y1="20%" x2="100%" y2="65%">
          <stop offset="0%" stop-color="#00D4FF" stop-opacity="0.3" />
          <stop offset="55%" stop-color="#1E6BFF" stop-opacity="0.14" />
          <stop offset="100%" stop-color="#00D4FF" stop-opacity="0" />
        </linearGradient>

        <linearGradient id="beam-right" x1="100%" y1="20%" x2="0%" y2="65%">
          <stop offset="0%" stop-color="#00D4FF" stop-opacity="0.3" />
          <stop offset="55%" stop-color="#1E6BFF" stop-opacity="0.14" />
          <stop offset="100%" stop-color="#00D4FF" stop-opacity="0" />
        </linearGradient>

        <linearGradient id="vein-cyan-left" x1="0%" y1="50%" x2="100%" y2="50%">
          <stop offset="0%" stop-color="#1E6BFF" stop-opacity="0.48" />
          <stop offset="52%" stop-color="#00D4FF" stop-opacity="0.95" />
          <stop offset="100%" stop-color="#B8F6FF" stop-opacity="1" />
        </linearGradient>

        <linearGradient id="vein-cyan-right" x1="100%" y1="50%" x2="0%" y2="50%">
          <stop offset="0%" stop-color="#1E6BFF" stop-opacity="0.48" />
          <stop offset="52%" stop-color="#00D4FF" stop-opacity="0.95" />
          <stop offset="100%" stop-color="#B8F6FF" stop-opacity="1" />
        </linearGradient>

        <linearGradient id="vein-cyan-vertical" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stop-color="#00D4FF" stop-opacity="0.95" />
          <stop offset="50%" stop-color="#9CF2FF" stop-opacity="1" />
          <stop offset="100%" stop-color="#1E6BFF" stop-opacity="0.55" />
        </linearGradient>

        <filter id="vein-glow" x="-25%" y="-25%" width="150%" height="150%">
          <feGaussianBlur stdDeviation="3.4" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        <filter id="rail-glow" x="-10%" y="-120%" width="120%" height="340%">
          <feGaussianBlur stdDeviation="5.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      <!-- Hexagonal lattice and bright electric-blue tunnel lumen -->
      <rect class="cyberpunk-hex-layer" width="1440" height="900" fill="url(#cyber-hex-grid)" />
      <rect width="1440" height="900" fill="url(#cyber-center-halo)" />

      <!-- Volumetric diagonal light beams from side walls -->
      <polygon points="0,40 520,260 520,560 0,720" fill="url(#beam-left)" />
      <polygon points="1440,40 920,260 920,560 1440,720" fill="url(#beam-right)" />

      <!-- Perspective sci-fi hall ribs & converging tunnel beams -->
      <g fill="none">
        <polygon points="0,0 440,255 440,645 0,900" fill="url(#hall-wall-left)" fill-opacity="0.28" />
        <polygon points="1440,0 1000,255 1000,645 1440,900" fill="url(#hall-wall-right)" fill-opacity="0.28" />

        <polygon
          points="150,70 1290,70 1290,830 150,830"
          stroke="#1E6BFF"
          stroke-opacity="0.24"
          stroke-width="1.2"
        />
        <polygon
          points="310,175 1130,175 1130,725 310,725"
          stroke="#00D4FF"
          stroke-opacity="0.32"
          stroke-width="1.3"
        />
        <polygon
          points="440,255 1000,255 1000,645 440,645"
          stroke="#5BE7FF"
          stroke-opacity="0.42"
          stroke-width="1.5"
          filter="url(#vein-glow)"
        />

        <!-- Perspective lines converging toward center -->
        <g stroke="#00D4FF" stroke-opacity="0.38" stroke-width="1.4">
          <line x1="0" y1="0" x2="540" y2="315" />
          <line x1="1440" y1="0" x2="900" y2="315" />
          <line x1="0" y1="900" x2="540" y2="585" />
          <line x1="1440" y1="900" x2="900" y2="585" />
          <line x1="0" y1="220" x2="480" y2="360" />
          <line x1="1440" y1="220" x2="960" y2="360" />
          <line x1="0" y1="680" x2="480" y2="540" />
          <line x1="1440" y1="680" x2="960" y2="540" />
          <line x1="280" y1="0" x2="565" y2="285" />
          <line x1="1160" y1="0" x2="875" y2="285" />
          <line x1="280" y1="900" x2="565" y2="615" />
          <line x1="1160" y1="900" x2="875" y2="615" />
        </g>

        <!-- Traveling energy pulses along perspective tunnel beams -->
        <g stroke="#B8F6FF" stroke-width="2.2" stroke-linecap="round" filter="url(#vein-glow)">
          <line class="cyberpunk-tunnel-pulse" x1="0" y1="0" x2="540" y2="315" />
          <line class="cyberpunk-tunnel-pulse cyberpunk-tunnel-pulse--d1" x1="1440" y1="0" x2="900" y2="315" />
          <line class="cyberpunk-tunnel-pulse cyberpunk-tunnel-pulse--d2" x1="0" y1="900" x2="540" y2="585" />
          <line class="cyberpunk-tunnel-pulse cyberpunk-tunnel-pulse--d3" x1="1440" y1="900" x2="900" y2="585" />
          <line class="cyberpunk-tunnel-pulse cyberpunk-tunnel-pulse--d1" x1="0" y1="220" x2="480" y2="360" />
          <line class="cyberpunk-tunnel-pulse cyberpunk-tunnel-pulse--d2" x1="1440" y1="220" x2="960" y2="360" />
          <line class="cyberpunk-tunnel-pulse cyberpunk-tunnel-pulse--d3" x1="0" y1="680" x2="480" y2="540" />
          <line class="cyberpunk-tunnel-pulse" x1="1440" y1="680" x2="960" y2="540" />
        </g>

        <!-- Perspective floor grid lines -->
        <g stroke="#00D4FF" stroke-opacity="0.3" stroke-width="1">
          <line x1="440" y1="645" x2="1000" y2="645" />
          <line x1="360" y1="700" x2="1080" y2="700" />
          <line x1="250" y1="765" x2="1190" y2="765" />
          <line x1="110" y1="840" x2="1330" y2="840" />
          <line x1="600" y1="645" x2="500" y2="900" />
          <line x1="720" y1="645" x2="720" y2="900" />
          <line x1="840" y1="645" x2="940" y2="900" />
        </g>
      </g>

      <!-- Architectural Sci-Fi Tech Wall Armor & Bulkhead Plates -->
      <g class="cyberpunk-tech-wall">
        <!-- Top dark bulkhead header shroud & glowing horizon rail -->
        <polygon
          points="0,0 1440,0 1440,66 1160,66 1134,82 306,82 280,66 0,66"
          fill="url(#top-shroud-grad)"
        />
        <polyline
          points="0,66 280,66 306,82 1134,82 1160,66 1440,66"
          fill="none"
          stroke="#1E6BFF"
          stroke-width="6"
          stroke-opacity="0.38"
        />
        <polyline
          points="0,66 280,66 306,82 1134,82 1160,66 1440,66"
          fill="none"
          stroke="url(#top-rail-grad)"
          stroke-width="2.2"
          filter="url(#rail-glow)"
        />
        <!-- Top corner notch plates -->
        <polygon
          points="320,82 440,82 422,96 338,96"
          fill="#061D54"
          fill-opacity="0.82"
          stroke="#00D4FF"
          stroke-opacity="0.45"
          stroke-width="1"
        />
        <polygon
          points="1000,82 1120,82 1102,96 1018,96"
          fill="#061D54"
          fill-opacity="0.82"
          stroke="#00D4FF"
          stroke-opacity="0.45"
          stroke-width="1"
        />

        <!-- Left Stepped Tech Wall Columns & Chamfered Armor Plates -->
        <g class="cyberpunk-tech-wall__left">
          <!-- Outer heavy structural wall column -->
          <polygon
            points="0,66 168,66 218,116 218,324 176,366 176,564 224,612 224,812 174,862 0,862"
            fill="url(#tech-wall-left)"
            stroke="#1E6BFF"
            stroke-opacity="0.58"
            stroke-width="1.4"
          />
          <!-- Recessed hex-etched upper & lower armor bays on left wall -->
          <polygon
            points="16,134 148,134 186,172 186,304 148,342 16,342"
            fill="url(#tech-plate-inner)"
            stroke="#00D4FF"
            stroke-opacity="0.42"
            stroke-width="1.1"
          />
          <polygon
            points="16,134 148,134 186,172 186,304 148,342 16,342"
            fill="url(#cyber-hex-dense)"
            fill-opacity="0.72"
          />
          <polygon
            points="16,596 144,596 192,644 192,786 150,828 16,828"
            fill="url(#tech-plate-inner)"
            stroke="#00D4FF"
            stroke-opacity="0.42"
            stroke-width="1.1"
          />
          <polygon
            points="16,596 144,596 192,644 192,786 150,828 16,828"
            fill="url(#cyber-hex-dense)"
            fill-opacity="0.72"
          />

          <!-- Mid-tier beveled wing bulkhead extending toward center chamber -->
          <polygon
            points="218,224 344,224 398,278 398,422 332,488 176,488 176,366 218,324"
            fill="url(#tech-wall-left)"
            fill-opacity="0.74"
            stroke="#00D4FF"
            stroke-opacity="0.48"
            stroke-width="1.25"
          />
          <polygon
            points="232,248 332,248 372,288 372,408 320,460 202,460"
            fill="none"
            stroke="#1E6BFF"
            stroke-opacity="0.46"
            stroke-width="1"
          />

          <!-- Lower angled tech wall plate & floor armor edge -->
          <polygon
            points="224,644 338,644 416,722 416,834 366,884 186,884 224,812"
            fill="url(#tech-wall-left)"
            fill-opacity="0.78"
            stroke="#1E6BFF"
            stroke-opacity="0.52"
            stroke-width="1.25"
          />
          <!-- Structural rib grooves & vent slots on left tech wall -->
          <g stroke="#00D4FF" stroke-opacity="0.5" stroke-width="1.2" fill="none">
            <line x1="28" y1="398" x2="128" y2="398" />
            <line x1="28" y1="414" x2="112" y2="414" />
            <line x1="28" y1="430" x2="96" y2="430" />
            <line x1="28" y1="520" x2="140" y2="520" />
            <line x1="28" y1="536" x2="120" y2="536" />
            <polyline points="248,684 316,684 358,726 358,798" stroke-opacity="0.42" />
          </g>
          <!-- Recessed glowing panel pips -->
          <g fill="#7EEFFF" filter="url(#vein-glow)">
            <rect x="28" y="152" width="16" height="4" rx="1.5" />
            <rect x="50" y="152" width="8" height="4" rx="1.5" fill-opacity="0.65" />
            <rect x="28" y="614" width="16" height="4" rx="1.5" />
            <circle cx="384" cy="290" r="2.5" />
            <circle cx="384" cy="408" r="2.5" />
            <circle cx="396" cy="738" r="2.5" />
          </g>
        </g>

        <!-- Right Stepped Tech Wall Columns & Chamfered Armor Plates (mirrored architecture) -->
        <g class="cyberpunk-tech-wall__right">
          <polygon
            points="1440,66 1272,66 1222,116 1222,324 1264,366 1264,564 1216,612 1216,812 1266,862 1440,862"
            fill="url(#tech-wall-right)"
            stroke="#1E6BFF"
            stroke-opacity="0.58"
            stroke-width="1.4"
          />
          <polygon
            points="1424,134 1292,134 1254,172 1254,304 1292,342 1424,342"
            fill="url(#tech-plate-inner)"
            stroke="#00D4FF"
            stroke-opacity="0.42"
            stroke-width="1.1"
          />
          <polygon
            points="1424,134 1292,134 1254,172 1254,304 1292,342 1424,342"
            fill="url(#cyber-hex-dense)"
            fill-opacity="0.72"
          />
          <polygon
            points="1424,596 1296,596 1248,644 1248,786 1290,828 1424,828"
            fill="url(#tech-plate-inner)"
            stroke="#00D4FF"
            stroke-opacity="0.42"
            stroke-width="1.1"
          />
          <polygon
            points="1424,596 1296,596 1248,644 1248,786 1290,828 1424,828"
            fill="url(#cyber-hex-dense)"
            fill-opacity="0.72"
          />

          <polygon
            points="1222,224 1096,224 1042,278 1042,422 1108,488 1264,488 1264,366 1222,324"
            fill="url(#tech-wall-right)"
            fill-opacity="0.74"
            stroke="#00D4FF"
            stroke-opacity="0.48"
            stroke-width="1.25"
          />
          <polygon
            points="1208,248 1108,248 1068,288 1068,408 1120,460 1238,460"
            fill="none"
            stroke="#1E6BFF"
            stroke-opacity="0.46"
            stroke-width="1"
          />

          <polygon
            points="1216,644 1102,644 1024,722 1024,834 1074,884 1254,884 1216,812"
            fill="url(#tech-wall-right)"
            fill-opacity="0.78"
            stroke="#1E6BFF"
            stroke-opacity="0.52"
            stroke-width="1.25"
          />
          <g stroke="#00D4FF" stroke-opacity="0.5" stroke-width="1.2" fill="none">
            <line x1="1412" y1="398" x2="1312" y2="398" />
            <line x1="1412" y1="414" x2="1328" y2="414" />
            <line x1="1412" y1="430" x2="1344" y2="430" />
            <line x1="1412" y1="520" x2="1300" y2="520" />
            <line x1="1412" y1="536" x2="1320" y2="536" />
            <polyline points="1192,684 1124,684 1082,726 1082,798" stroke-opacity="0.42" />
          </g>
          <g fill="#7EEFFF" filter="url(#vein-glow)">
            <rect x="1396" y="152" width="16" height="4" rx="1.5" />
            <rect x="1382" y="152" width="8" height="4" rx="1.5" fill-opacity="0.65" />
            <rect x="1396" y="614" width="16" height="4" rx="1.5" />
            <circle cx="1056" cy="290" r="2.5" />
            <circle cx="1056" cy="408" r="2.5" />
            <circle cx="1044" cy="738" r="2.5" />
          </g>
        </g>

        <!-- Bottom framing armor sill -->
        <polyline
          points="0,862 174,862 212,884 1228,884 1266,862 1440,862"
          fill="none"
          stroke="#00D4FF"
          stroke-opacity="0.45"
          stroke-width="1.6"
        />
      </g>

      <!-- Left Cybernetic Blue Veins (multi-tiered neural/circuit trunks & capillaries) -->
      <g class="cyberpunk-veins cyberpunk-veins--left" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <!-- Vein 1: Upper wall trunk -->
        <path
          d="M -20 112 L 152 112 L 222 182 L 386 182 L 456 252"
          stroke="#1E6BFF"
          stroke-width="7"
          stroke-opacity="0.36"
        />
        <path
          d="M -20 112 L 152 112 L 222 182 L 386 182 L 456 252"
          stroke="url(#vein-cyan-left)"
          stroke-width="2.1"
          filter="url(#vein-glow)"
        />
        <path
          class="cyberpunk-vein-pulse"
          d="M -20 112 L 152 112 L 222 182 L 386 182 L 456 252"
          stroke="#D4FAFF"
          stroke-width="2.6"
        />
        <!-- Upper branching capillaries -->
        <path
          d="M 222 182 L 222 126 L 284 126 L 318 160 L 420 160"
          stroke="#1E6BFF"
          stroke-width="4.5"
          stroke-opacity="0.28"
        />
        <path
          d="M 222 182 L 222 126 L 284 126 L 318 160 L 420 160"
          stroke="url(#vein-cyan-left)"
          stroke-width="1.4"
          filter="url(#vein-glow)"
        />
        <path
          d="M 74 112 L 116 154 L 116 258 L 158 300"
          stroke="#00D4FF"
          stroke-opacity="0.65"
          stroke-width="1.35"
        />

        <!-- Vein 2: Upper-mid bulkhead trunk -->
        <path
          d="M -20 356 L 112 356 L 178 290 L 318 290 L 368 340 L 434 340"
          stroke="#1E6BFF"
          stroke-width="6.5"
          stroke-opacity="0.36"
        />
        <path
          d="M -20 356 L 112 356 L 178 290 L 318 290 L 368 340 L 434 340"
          stroke="url(#vein-cyan-left)"
          stroke-width="2"
          filter="url(#vein-glow)"
        />
        <path
          class="cyberpunk-vein-pulse cyberpunk-vein-pulse--delay-1"
          d="M -20 356 L 112 356 L 178 290 L 318 290 L 368 340 L 434 340"
          stroke="#B8F6FF"
          stroke-width="2.4"
        />
        <!-- Mid-wall vertical spine connecting veins 1, 2 & 3 -->
        <path
          d="M 254 290 L 254 432 L 326 432 L 372 386 L 444 386"
          stroke="#1E6BFF"
          stroke-width="4.5"
          stroke-opacity="0.28"
        />
        <path
          d="M 254 290 L 254 432 L 326 432 L 372 386 L 444 386"
          stroke="url(#vein-cyan-left)"
          stroke-width="1.5"
          filter="url(#vein-glow)"
        />

        <!-- Vein 3: Lower-mid rib trunk -->
        <path
          d="M -20 564 L 128 564 L 208 484 L 328 484 L 392 548 L 456 548"
          stroke="#1E6BFF"
          stroke-width="6.5"
          stroke-opacity="0.36"
        />
        <path
          d="M -20 564 L 128 564 L 208 484 L 328 484 L 392 548 L 456 548"
          stroke="url(#vein-cyan-left)"
          stroke-width="1.9"
          filter="url(#vein-glow)"
        />
        <path
          class="cyberpunk-vein-pulse cyberpunk-vein-pulse--delay-2"
          d="M -20 564 L 128 564 L 208 484 L 328 484 L 392 548 L 456 548"
          stroke="#B8F6FF"
          stroke-width="2.3"
        />
        <!-- Lower-mid fork -->
        <path
          d="M 128 564 L 176 612 L 298 612 L 348 562"
          stroke="#00D4FF"
          stroke-opacity="0.72"
          stroke-width="1.4"
        />

        <!-- Vein 4: Deep lower floor vein -->
        <path
          d="M -20 778 L 122 778 L 194 706 L 346 706 L 422 782 L 494 782"
          stroke="#1E6BFF"
          stroke-width="6"
          stroke-opacity="0.34"
        />
        <path
          d="M -20 778 L 122 778 L 194 706 L 346 706 L 422 782 L 494 782"
          stroke="url(#vein-cyan-left)"
          stroke-width="1.8"
          filter="url(#vein-glow)"
        />
        <path
          class="cyberpunk-vein-pulse cyberpunk-vein-pulse--delay-3"
          d="M -20 778 L 122 778 L 194 706 L 346 706 L 422 782 L 494 782"
          stroke="#9CF2FF"
          stroke-width="2.2"
        />
        <path
          d="M 244 706 L 244 838 L 314 838 L 352 800"
          stroke="url(#vein-cyan-vertical)"
          stroke-width="1.35"
          stroke-opacity="0.82"
        />

        <!-- Left vein terminal & junction nodes -->
        <g fill="#B8F6FF" filter="url(#vein-glow)">
          <circle cx="456" cy="252" r="4" />
          <circle cx="420" cy="160" r="2.8" />
          <circle cx="158" cy="300" r="2.5" />
          <circle cx="434" cy="340" r="3.8" />
          <circle cx="444" cy="386" r="3" />
          <circle cx="254" cy="290" r="2.6" />
          <circle cx="456" cy="548" r="3.6" />
          <circle cx="348" cy="562" r="2.6" />
          <circle cx="494" cy="782" r="3.6" />
          <circle cx="352" cy="800" r="2.5" />
        </g>
      </g>

      <!-- Right Cybernetic Blue Veins (multi-tiered neural/circuit trunks & capillaries) -->
      <g class="cyberpunk-veins cyberpunk-veins--right" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <!-- Vein 1: Upper wall trunk -->
        <path
          d="M 1460 112 L 1288 112 L 1218 182 L 1054 182 L 984 252"
          stroke="#1E6BFF"
          stroke-width="7"
          stroke-opacity="0.36"
        />
        <path
          d="M 1460 112 L 1288 112 L 1218 182 L 1054 182 L 984 252"
          stroke="url(#vein-cyan-right)"
          stroke-width="2.1"
          filter="url(#vein-glow)"
        />
        <path
          class="cyberpunk-vein-pulse cyberpunk-vein-pulse--delay-2"
          d="M 1460 112 L 1288 112 L 1218 182 L 1054 182 L 984 252"
          stroke="#D4FAFF"
          stroke-width="2.6"
        />
        <!-- Upper branching capillaries -->
        <path
          d="M 1218 182 L 1218 126 L 1156 126 L 1122 160 L 1020 160"
          stroke="#1E6BFF"
          stroke-width="4.5"
          stroke-opacity="0.28"
        />
        <path
          d="M 1218 182 L 1218 126 L 1156 126 L 1122 160 L 1020 160"
          stroke="url(#vein-cyan-right)"
          stroke-width="1.4"
          filter="url(#vein-glow)"
        />
        <path
          d="M 1366 112 L 1324 154 L 1324 258 L 1282 300"
          stroke="#00D4FF"
          stroke-opacity="0.65"
          stroke-width="1.35"
        />

        <!-- Vein 2: Upper-mid bulkhead trunk -->
        <path
          d="M 1460 356 L 1328 356 L 1262 290 L 1122 290 L 1072 340 L 1006 340"
          stroke="#1E6BFF"
          stroke-width="6.5"
          stroke-opacity="0.36"
        />
        <path
          d="M 1460 356 L 1328 356 L 1262 290 L 1122 290 L 1072 340 L 1006 340"
          stroke="url(#vein-cyan-right)"
          stroke-width="2"
          filter="url(#vein-glow)"
        />
        <path
          class="cyberpunk-vein-pulse"
          d="M 1460 356 L 1328 356 L 1262 290 L 1122 290 L 1072 340 L 1006 340"
          stroke="#B8F6FF"
          stroke-width="2.4"
        />
        <path
          d="M 1186 290 L 1186 432 L 1114 432 L 1068 386 L 996 386"
          stroke="#1E6BFF"
          stroke-width="4.5"
          stroke-opacity="0.28"
        />
        <path
          d="M 1186 290 L 1186 432 L 1114 432 L 1068 386 L 996 386"
          stroke="url(#vein-cyan-right)"
          stroke-width="1.5"
          filter="url(#vein-glow)"
        />

        <!-- Vein 3: Lower-mid rib trunk -->
        <path
          d="M 1460 564 L 1312 564 L 1232 484 L 1112 484 L 1048 548 L 984 548"
          stroke="#1E6BFF"
          stroke-width="6.5"
          stroke-opacity="0.36"
        />
        <path
          d="M 1460 564 L 1312 564 L 1232 484 L 1112 484 L 1048 548 L 984 548"
          stroke="url(#vein-cyan-right)"
          stroke-width="1.9"
          filter="url(#vein-glow)"
        />
        <path
          class="cyberpunk-vein-pulse cyberpunk-vein-pulse--delay-1"
          d="M 1460 564 L 1312 564 L 1232 484 L 1112 484 L 1048 548 L 984 548"
          stroke="#B8F6FF"
          stroke-width="2.3"
        />
        <path
          d="M 1312 564 L 1264 612 L 1142 612 L 1092 562"
          stroke="#00D4FF"
          stroke-opacity="0.72"
          stroke-width="1.4"
        />

        <!-- Vein 4: Deep lower floor vein -->
        <path
          d="M 1460 778 L 1318 778 L 1246 706 L 1094 706 L 1018 782 L 946 782"
          stroke="#1E6BFF"
          stroke-width="6"
          stroke-opacity="0.34"
        />
        <path
          d="M 1460 778 L 1318 778 L 1246 706 L 1094 706 L 1018 782 L 946 782"
          stroke="url(#vein-cyan-right)"
          stroke-width="1.8"
          filter="url(#vein-glow)"
        />
        <path
          class="cyberpunk-vein-pulse cyberpunk-vein-pulse--delay-3"
          d="M 1460 778 L 1318 778 L 1246 706 L 1094 706 L 1018 782 L 946 782"
          stroke="#9CF2FF"
          stroke-width="2.2"
        />
        <path
          d="M 1196 706 L 1196 838 L 1126 838 L 1088 800"
          stroke="url(#vein-cyan-vertical)"
          stroke-width="1.35"
          stroke-opacity="0.82"
        />

        <!-- Right vein terminal & junction nodes -->
        <g fill="#B8F6FF" filter="url(#vein-glow)">
          <circle cx="984" cy="252" r="4" />
          <circle cx="1020" cy="160" r="2.8" />
          <circle cx="1282" cy="300" r="2.5" />
          <circle cx="1006" cy="340" r="3.8" />
          <circle cx="996" cy="386" r="3" />
          <circle cx="1186" cy="290" r="2.6" />
          <circle cx="984" cy="548" r="3.6" />
          <circle cx="1092" cy="562" r="2.6" />
          <circle cx="946" cy="782" r="3.6" />
          <circle cx="1088" cy="800" r="2.5" />
        </g>
      </g>

      <!-- Subtle center upper/lower bridge veins framing mobile & desktop cards -->
      <g class="cyberpunk-veins cyberpunk-veins--center" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path
          d="M 480 82 L 520 122 L 620 122"
          stroke="#00D4FF"
          stroke-opacity="0.65"
          stroke-width="1.5"
          filter="url(#vein-glow)"
        />
        <path
          d="M 960 82 L 920 122 L 820 122"
          stroke="#00D4FF"
          stroke-opacity="0.65"
          stroke-width="1.5"
          filter="url(#vein-glow)"
        />
        <path
          d="M 520 884 L 568 836 L 656 836"
          stroke="#1E6BFF"
          stroke-opacity="0.62"
          stroke-width="1.4"
        />
        <path
          d="M 920 884 L 872 836 L 784 836"
          stroke="#1E6BFF"
          stroke-opacity="0.62"
          stroke-width="1.4"
        />
        <g fill="#A8F6FF" filter="url(#vein-glow)">
          <circle cx="620" cy="122" r="2.8" />
          <circle cx="820" cy="122" r="2.8" />
          <circle cx="656" cy="836" r="2.5" />
          <circle cx="784" cy="836" r="2.5" />
        </g>
      </g>

      <!-- Floating luminous particles & crisp lens-flare sparkles -->
      <g class="cyberpunk-particles">
        <circle class="cyberpunk-particle cyberpunk-particle--1" cx="240" cy="480" r="2.2" fill="#9CF2FF" />
        <circle class="cyberpunk-particle cyberpunk-particle--2" cx="380" cy="640" r="1.8" fill="#00D4FF" />
        <circle class="cyberpunk-particle cyberpunk-particle--3" cx="1180" cy="460" r="2.4" fill="#9CF2FF" />
        <circle class="cyberpunk-particle cyberpunk-particle--1" cx="1060" cy="670" r="1.7" fill="#5CE6FF" />
        <circle class="cyberpunk-particle cyberpunk-particle--2" cx="620" cy="180" r="2" fill="#B8F6FF" />
        <circle class="cyberpunk-particle cyberpunk-particle--3" cx="840" cy="210" r="1.8" fill="#00D4FF" />
        <circle class="cyberpunk-particle cyberpunk-particle--1" cx="510" cy="760" r="2.1" fill="#7EE7FF" />
        <circle class="cyberpunk-particle cyberpunk-particle--2" cx="930" cy="740" r="2" fill="#9CF2FF" />

        <path
          class="cyberpunk-sparkle cyberpunk-sparkle--1"
          d="M295 162 L297 170 L305 172 L297 174 L295 182 L293 174 L285 172 L293 170 Z"
          fill="#D4FAFF"
        />
        <path
          class="cyberpunk-sparkle cyberpunk-sparkle--2"
          d="M1145 152 L1147 160 L1155 162 L1147 164 L1145 172 L1143 164 L1135 162 L1143 160 Z"
          fill="#D4FAFF"
        />
        <path
          class="cyberpunk-sparkle cyberpunk-sparkle--3"
          d="M720 112 L722 119 L729 121 L722 123 L720 130 L718 123 L711 121 L718 119 Z"
          fill="#B8F6FF"
        />
      </g>
    </svg>
  </div>
</template>

<style lang="scss">
.cyberpunk-backdrop {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  overflow: hidden;

  &__base {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(ellipse 75% 65% at 50% 45%, rgba(0, 212, 255, 0.34) 0%, rgba(30, 107, 255, 0.42) 40%, rgba(10, 42, 107, 0.92) 82%, rgba(5, 19, 58, 0.98) 100%),
      linear-gradient(160deg, #0A2A6B 0%, #154EC2 46%, #0D358A 100%);
  }

  &__aurora {
    position: absolute;
    inset: -12%;
    background:
      radial-gradient(circle at 30% 35%, rgba(0, 212, 255, 0.22) 0%, transparent 50%),
      radial-gradient(circle at 72% 40%, rgba(79, 109, 255, 0.24) 0%, transparent 52%),
      radial-gradient(circle at 50% 68%, rgba(30, 107, 255, 0.28) 0%, transparent 56%);
    animation: cyberpunk-aurora-shift 16s ease-in-out infinite alternate;
  }

  &__beams {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(circle at 6% 42%, rgba(0, 212, 255, 0.28) 0%, transparent 38%),
      radial-gradient(circle at 94% 42%, rgba(0, 212, 255, 0.28) 0%, transparent 38%);
    animation: cyberpunk-halo-breathe 6.5s ease-in-out infinite;
  }

  &__halo {
    position: absolute;
    inset: 0;
    background:
      radial-gradient(ellipse 46% 38% at 50% 48%, rgba(0, 212, 255, 0.38) 0%, rgba(30, 107, 255, 0.16) 52%, transparent 76%);
    animation: cyberpunk-halo-breathe 5.4s ease-in-out infinite;
  }

  &__floor {
    position: absolute;
    left: 12%;
    right: 12%;
    bottom: 0;
    height: 22%;
    background:
      radial-gradient(ellipse 65% 80% at 50% 100%, rgba(0, 212, 255, 0.28) 0%, rgba(30, 107, 255, 0.12) 48%, transparent 75%);
    animation: cyberpunk-floor-shimmer 7s ease-in-out infinite;
  }

  &__svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
}

.cyberpunk-hex-layer {
  animation: cyberpunk-hex-pulse 10s ease-in-out infinite;
}

.cyberpunk-tunnel-pulse {
  stroke-dasharray: 45 580;
  stroke-dashoffset: 625;
  opacity: 0.92;
  animation: cyberpunk-tunnel-travel 4.2s linear infinite;

  &--d1 {
    animation-delay: 1.1s;
    animation-duration: 4.8s;
  }

  &--d2 {
    animation-delay: 2.2s;
    animation-duration: 4.5s;
  }

  &--d3 {
    animation-delay: 3.1s;
    animation-duration: 5.1s;
  }
}

.cyberpunk-vein-pulse {
  stroke-dasharray: 32 360;
  stroke-dashoffset: 392;
  opacity: 0.95;
  animation: cyberpunk-vein-travel 4.6s linear infinite;

  &--delay-1 {
    animation-delay: 1.4s;
    animation-duration: 5.1s;
  }

  &--delay-2 {
    animation-delay: 2.6s;
    animation-duration: 4.8s;
  }

  &--delay-3 {
    animation-delay: 3.5s;
    animation-duration: 5.4s;
  }
}

.cyberpunk-particle {
  opacity: 0.65;
  animation: cyberpunk-particle-float 7s ease-in-out infinite;

  &--2 {
    animation-delay: 2s;
    animation-duration: 8.5s;
  }

  &--3 {
    animation-delay: 3.8s;
    animation-duration: 9.2s;
  }
}

.cyberpunk-sparkle {
  transform-box: fill-box;
  transform-origin: center;
  animation: cyberpunk-sparkle-twinkle 4.8s ease-in-out infinite;

  &--2 {
    animation-delay: 1.6s;
  }

  &--3 {
    animation-delay: 3.1s;
  }
}

@keyframes cyberpunk-aurora-shift {
  0% {
    transform: translate3d(-2%, -1%, 0) scale(1);
    opacity: 0.85;
  }
  50% {
    transform: translate3d(2%, 1.5%, 0) scale(1.04);
    opacity: 1;
  }
  100% {
    transform: translate3d(-1%, 2%, 0) scale(1.01);
    opacity: 0.9;
  }
}

@keyframes cyberpunk-tunnel-travel {
  0% {
    stroke-dashoffset: 625;
    opacity: 0;
  }
  12% {
    opacity: 0.95;
  }
  85% {
    opacity: 0.9;
  }
  100% {
    stroke-dashoffset: -60;
    opacity: 0;
  }
}

@keyframes cyberpunk-vein-travel {
  0% {
    stroke-dashoffset: 392;
    opacity: 0;
  }
  12% {
    opacity: 0.95;
  }
  85% {
    opacity: 0.9;
  }
  100% {
    stroke-dashoffset: -44;
    opacity: 0;
  }
}

@keyframes cyberpunk-halo-breathe {
  0%, 100% {
    opacity: 0.78;
    transform: scale(0.98);
  }
  50% {
    opacity: 1;
    transform: scale(1.03);
  }
}

@keyframes cyberpunk-floor-shimmer {
  0%, 100% {
    opacity: 0.7;
  }
  50% {
    opacity: 1;
  }
}

@keyframes cyberpunk-hex-pulse {
  0%, 100% {
    opacity: 0.82;
  }
  50% {
    opacity: 1;
  }
}

@keyframes cyberpunk-particle-float {
  0%, 100% {
    transform: translateY(0px);
    opacity: 0.35;
  }
  50% {
    transform: translateY(-22px);
    opacity: 0.92;
  }
}

@keyframes cyberpunk-sparkle-twinkle {
  0%, 100% {
    opacity: 0.25;
    transform: scale(0.7);
  }
  50% {
    opacity: 0.95;
    transform: scale(1.15);
  }
}

@media (prefers-reduced-motion: reduce) {
  .cyberpunk-backdrop__aurora,
  .cyberpunk-backdrop__beams,
  .cyberpunk-backdrop__halo,
  .cyberpunk-backdrop__floor,
  .cyberpunk-hex-layer,
  .cyberpunk-tunnel-pulse,
  .cyberpunk-vein-pulse,
  .cyberpunk-particle,
  .cyberpunk-sparkle {
    animation: none !important;
  }
}
</style>
