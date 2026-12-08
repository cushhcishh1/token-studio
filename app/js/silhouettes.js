/**
 * Military Silhouette & Wikimedia Commons Library (UK / MOD / NATO APP-6)
 * - Offline crisp UK/MOD tactical SVG silhouettes (converted to data URIs for instant zero-taint rendering)
 * - Curated Wikimedia Commons category & search presets + live CORS search with response caching
 * - Asset loader converting remote Wikimedia SVGs/PNGs to safe inline data URIs
 */
(function (global) {
  "use strict";

  function isOnline() {
    return typeof navigator === "undefined" || navigator.onLine !== false;
  }

  function svgToDataUri(innerSvg, viewBox) {
    const vb = viewBox || "0 0 120 80";
    const parts = vb.trim().split(/[\s,]+/).map(Number);
    const vbW = parts[2] > 0 ? parts[2] : 120;
    const vbH = parts[3] > 0 ? parts[3] : 80;
    const hiScale = 1024 / Math.max(vbW, vbH, 1);
    const hiW = Math.max(64, Math.round(vbW * hiScale));
    const hiH = Math.max(64, Math.round(vbH * hiScale));
    const full = `<svg xmlns="http://www.w3.org/2000/svg" width="${hiW}" height="${hiH}" viewBox="${vb}" shape-rendering="geometricPrecision">${innerSvg}</svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(full);
  }

  // Built-in offline vector silhouettes (UK / MOD & Tactical — high-res evenodd cutouts)
  const BUILTIN_SILHOUETTES = [
    {
      id: "uk_challenger_mbt",
      name: "Challenger MBT (Armour)",
      category: "UK Land",
      src: svgToDataUri(
        `<path fill="#111111" fill-rule="evenodd" d="
          M 184 86 L 348 84 L 354 64 L 222 64 L 214 86 Z
          M 346 94 L 494 94 L 494 110 L 346 112 Z
          M 176 86 L 360 86 L 374 134 L 160 134 Z
          M 54 170 L 106 134 L 414 134 L 456 170 Z
          M 44 170 L 464 170 A 40 40 0 0 1 464 250 L 44 250 A 40 40 0 0 1 44 170 Z
          M 84 210 A 21 21 0 1 0 126 210 A 21 21 0 1 0 84 210 Z
          M 150 210 A 21 21 0 1 0 192 210 A 21 21 0 1 0 150 210 Z
          M 216 210 A 21 21 0 1 0 258 210 A 21 21 0 1 0 216 210 Z
          M 282 210 A 21 21 0 1 0 324 210 A 21 21 0 1 0 282 210 Z
          M 348 210 A 21 21 0 1 0 390 210 A 21 21 0 1 0 348 210 Z
          M 412 210 A 17 17 0 1 0 446 210 A 17 17 0 1 0 412 210 Z
        "/>`,
        "0 0 512 300"
      ),
    },
    {
      id: "uk_warrior_ifv",
      name: "Warrior IFV (Mech Inf)",
      category: "UK Land",
      src: svgToDataUri(
        `<path fill="#111111" fill-rule="evenodd" d="
          M 208 72 L 318 72 L 330 122 L 198 122 Z
          M 322 86 L 446 86 L 446 100 L 322 100 Z
          M 48 164 L 84 122 L 410 122 L 452 164 Z
          M 42 164 L 458 164 A 38 38 0 0 1 458 240 L 42 240 A 38 38 0 0 1 42 164 Z
          M 80 202 A 19 19 0 1 0 118 202 A 19 19 0 1 0 80 202 Z
          M 144 202 A 19 19 0 1 0 182 202 A 19 19 0 1 0 144 202 Z
          M 208 202 A 19 19 0 1 0 246 202 A 19 19 0 1 0 208 202 Z
          M 272 202 A 19 19 0 1 0 310 202 A 19 19 0 1 0 272 202 Z
          M 336 202 A 19 19 0 1 0 374 202 A 19 19 0 1 0 336 202 Z
          M 398 202 A 16 16 0 1 0 430 202 A 16 16 0 1 0 398 202 Z
        "/>`,
        "0 0 512 300"
      ),
    },
    {
      id: "uk_as90_spg",
      name: "AS-90 SPG (Artillery)",
      category: "UK Land",
      src: svgToDataUri(
        `<path fill="#111111" fill-rule="evenodd" d="
          M 144 88 L 314 80 L 342 142 L 128 142 Z
          M 316 94 L 486 32 L 494 52 L 324 114 Z
          M 58 170 L 100 142 L 410 142 L 444 170 Z
          M 48 170 L 450 170 A 38 38 0 0 1 450 246 L 48 246 A 38 38 0 0 1 48 170 Z
          M 90 208 A 19 19 0 1 0 128 208 A 19 19 0 1 0 90 208 Z
          M 162 208 A 19 19 0 1 0 200 208 A 19 19 0 1 0 162 208 Z
          M 234 208 A 19 19 0 1 0 272 208 A 19 19 0 1 0 234 208 Z
          M 306 208 A 19 19 0 1 0 344 208 A 19 19 0 1 0 306 208 Z
          M 378 208 A 19 19 0 1 0 416 208 A 19 19 0 1 0 378 208 Z
        "/>`,
        "0 0 512 300"
      ),
    },
    {
      id: "uk_jackal_recon",
      name: "Jackal / Foxhound Recon",
      category: "UK Land",
      src: svgToDataUri(
        `<path fill="#111111" fill-rule="evenodd" d="
          M 72 174 L 100 112 L 274 112 L 334 146 L 428 154 L 444 188 L 66 188 Z
          M 186 74 L 238 74 L 238 112 L 186 112 Z
          M 238 82 L 316 82 L 316 94 L 238 94 Z
          M 94 218 A 42 42 0 1 0 178 218 A 42 42 0 1 0 94 218 Z
          M 117 218 A 19 19 0 1 1 155 218 A 19 19 0 1 1 117 218 Z
          M 334 218 A 42 42 0 1 0 418 218 A 42 42 0 1 0 334 218 Z
          M 357 218 A 19 19 0 1 1 395 218 A 19 19 0 1 1 357 218 Z
        "/>`,
        "0 0 512 300"
      ),
    },
    {
      id: "uk_infantry",
      name: "Infantry Crossed Rifles",
      category: "UK Land",
      src: svgToDataUri(
        `<g fill="#111111">
          <g transform="rotate(-32 60 40)">
            <rect x="14" y="37" width="88" height="5" rx="2"/>
            <polygon points="10,35 28,37 28,43 10,47"/>
            <rect x="96" y="38.5" width="16" height="2"/>
          </g>
          <g transform="rotate(32 60 40)">
            <rect x="14" y="37" width="88" height="5" rx="2"/>
            <polygon points="10,35 28,37 28,43 10,47"/>
            <rect x="96" y="38.5" width="16" height="2"/>
          </g>
        </g>`,
        "0 0 120 80"
      ),
    },
    {
      id: "uk_typhoon_jet",
      name: "Eurofighter Typhoon (RAF)",
      category: "UK Air",
      src: svgToDataUri(
        `<g fill="#111111">
          <path d="M60 4 L66 24 L68 58 L75 72 L60 68 L45 72 L52 58 L54 24 Z"/>
          <polygon points="56,36 10,60 12,65 55,58"/>
          <polygon points="64,36 110,60 108,65 65,58"/>
          <polygon points="55,20 38,27 40,30 55,26"/>
          <polygon points="65,20 82,27 80,30 65,26"/>
        </g>`,
        "0 0 120 80"
      ),
    },
    {
      id: "uk_apache_heli",
      name: "Apache AH-64 Attack Heli",
      category: "UK Air",
      src: svgToDataUri(
        `<g fill="#111111">
          <rect x="12" y="18" width="96" height="4" rx="2"/>
          <rect x="57" y="18" width="6" height="12"/>
          <path d="M36 30 L84 30 L96 42 L84 52 L34 52 L16 40 Z"/>
          <rect x="12" y="38" width="30" height="6" rx="2"/>
          <polygon points="10,27 18,27 14,44 8,44"/>
          <rect x="46" y="52" width="4" height="9"/>
          <rect x="74" y="52" width="4" height="9"/>
          <rect x="38" y="60" width="48" height="3.5" rx="1.5"/>
          <rect x="72" y="52" width="16" height="3" rx="1"/>
        </g>`,
        "0 0 120 75"
      ),
    },
    {
      id: "uk_type45_destroyer",
      name: "Type 45 Destroyer (RN)",
      category: "Royal Navy",
      src: svgToDataUri(
        `<g fill="#111111">
          <polygon points="6,46 114,46 106,58 14,58"/>
          <polygon points="28,46 36,33 52,33 56,46"/>
          <polygon points="52,46 58,20 66,20 70,46"/>
          <circle cx="62" cy="17" r="4.5"/>
          <polygon points="70,46 74,30 88,30 92,46"/>
          <rect x="94" y="40" width="8" height="6"/>
          <rect x="100" y="39" width="9" height="2"/>
        </g>`,
        "0 0 120 70"
      ),
    },
    {
      id: "uk_astute_ssn",
      name: "Astute Class SSN (RN)",
      category: "Royal Navy",
      src: svgToDataUri(
        `<g fill="#111111">
          <path d="M12 44 C12 36, 30 34, 92 36 C104 37, 110 41, 110 45 C110 49, 104 53, 92 54 C30 56, 12 54, 12 44 Z"/>
          <path d="M62 36 L66 20 L80 20 L83 36 Z"/>
          <rect x="70" y="13" width="2.5" height="7"/>
          <polygon points="10,44 18,32 22,44 18,56"/>
        </g>`,
        "0 0 120 70"
      ),
    },
    {
      id: "uk_app6_infantry",
      name: "NATO Infantry Box (APP-6)",
      category: "NATO Tactical",
      src: svgToDataUri(
        `<g fill="none" stroke="#111111" stroke-width="5">
          <rect x="12" y="12" width="96" height="56"/>
          <line x1="12" y1="12" x2="108" y2="68"/>
          <line x1="108" y1="12" x2="12" y2="68"/>
        </g>`,
        "0 0 120 80"
      ),
    },
    {
      id: "uk_app6_armour",
      name: "NATO Armour Box (APP-6)",
      category: "NATO Tactical",
      src: svgToDataUri(
        `<g fill="none" stroke="#111111" stroke-width="5">
          <rect x="12" y="12" width="96" height="56"/>
          <rect x="30" y="25" width="60" height="30" rx="15"/>
        </g>`,
        "0 0 120 80"
      ),
    },
    {
      id: "uk_app6_hq",
      name: "Command HQ Pennant",
      category: "NATO Tactical",
      src: svgToDataUri(
        `<g fill="none" stroke="#111111" stroke-width="5">
          <line x1="20" y1="74" x2="20" y2="10"/>
          <rect x="20" y="12" width="76" height="36" fill="#111111" fill-opacity="0.14"/>
          <polygon points="48,20 55,34 41,34" fill="#111111" stroke="none"/>
        </g>`,
        "0 0 120 80"
      ),
    },
    {
      id: "uk_ajax_recce",
      name: "Ajax Armoured Recce (40mm)",
      category: "UK Land",
      tags: ["ajax", "recce", "reconnaissance", "ifv", "40mm", "armour"],
      src: svgToDataUri(
        `<path fill="#111111" fill-rule="evenodd" d="
          M 218 60 L 266 60 L 270 84 L 214 84 Z
          M 164 84 L 330 84 L 352 126 L 146 126 Z
          M 334 94 L 472 94 L 472 106 L 334 108 Z
          M 472 91 L 492 91 L 492 109 L 472 109 Z
          M 48 162 L 92 126 L 418 126 L 454 162 Z
          M 40 162 L 462 162 A 38 38 0 0 1 462 238 L 40 238 A 38 38 0 0 1 40 162 Z
          M 72 200 A 17 17 0 1 0 106 200 A 17 17 0 1 0 72 200 Z
          M 126 200 A 17 17 0 1 0 160 200 A 17 17 0 1 0 126 200 Z
          M 180 200 A 17 17 0 1 0 214 200 A 17 17 0 1 0 180 200 Z
          M 234 200 A 17 17 0 1 0 268 200 A 17 17 0 1 0 234 200 Z
          M 288 200 A 17 17 0 1 0 322 200 A 17 17 0 1 0 288 200 Z
          M 342 200 A 17 17 0 1 0 376 200 A 17 17 0 1 0 342 200 Z
          M 396 200 A 16 16 0 1 0 428 200 A 16 16 0 1 0 396 200 Z
        "/>`,
        "0 0 512 300"
      ),
    },
    {
      id: "uk_boxer_miv",
      name: "Boxer 8x8 MIV (Mech Inf)",
      category: "UK Land",
      tags: ["boxer", "8x8", "miv", "apc", "infantry", "wheeled"],
      src: svgToDataUri(
        `<path fill="#111111" fill-rule="evenodd" d="
          M 236 58 L 298 58 L 304 86 L 232 86 Z
          M 298 66 L 352 66 L 352 76 L 298 76 Z
          M 64 86 L 336 86 L 444 128 L 456 178 L 54 178 Z
          M 64 178 L 446 178 L 430 198 L 78 198 Z
          M 72 212 A 36 36 0 1 0 144 212 A 36 36 0 1 0 72 212 Z
          M 92 212 A 16 16 0 1 1 124 212 A 16 16 0 1 1 92 212 Z
          M 154 212 A 36 36 0 1 0 226 212 A 36 36 0 1 0 154 212 Z
          M 174 212 A 16 16 0 1 1 206 212 A 16 16 0 1 1 174 212 Z
          M 268 212 A 36 36 0 1 0 340 212 A 36 36 0 1 0 268 212 Z
          M 288 212 A 16 16 0 1 1 320 212 A 16 16 0 1 1 288 212 Z
          M 352 212 A 36 36 0 1 0 424 212 A 36 36 0 1 0 352 212 Z
          M 372 212 A 16 16 0 1 1 404 212 A 16 16 0 1 1 372 212 Z
        "/>`,
        "0 0 512 300"
      ),
    },
    {
      id: "uk_mastiff_ppv",
      name: "Mastiff 6x6 PPV (MRAP)",
      category: "UK Land",
      tags: ["mastiff", "mrap", "6x6", "patrol", "ppv", "wheeled"],
      src: svgToDataUri(
        `<path fill="#111111" fill-rule="evenodd" d="
          M 250 48 L 306 48 L 310 76 L 246 76 Z
          M 62 76 L 348 76 L 372 118 L 456 130 L 464 176 L 58 176 Z
          M 86 176 L 434 176 L 392 204 L 128 204 Z
          M 72 216 A 38 38 0 1 0 148 216 A 38 38 0 1 0 72 216 Z
          M 94 216 A 16 16 0 1 1 126 216 A 16 16 0 1 1 94 216 Z
          M 188 216 A 38 38 0 1 0 264 216 A 38 38 0 1 0 188 216 Z
          M 210 216 A 16 16 0 1 1 242 216 A 16 16 0 1 1 210 216 Z
          M 358 216 A 38 38 0 1 0 434 216 A 38 38 0 1 0 358 216 Z
          M 380 216 A 16 16 0 1 1 412 216 A 16 16 0 1 1 380 216 Z
        "/>`,
        "0 0 512 300"
      ),
    },
    {
      id: "uk_m270_mlrs",
      name: "M270B1 MLRS (Rocket Arty)",
      category: "UK Land",
      tags: ["m270", "mlrs", "rocket", "artillery", "gmlrs"],
      src: svgToDataUri(
        `<path fill="#111111" fill-rule="evenodd" d="
          M 88 122 L 246 58 L 280 140 L 122 204 Z
          M 318 86 L 418 86 L 444 134 L 444 166 L 318 166 Z
          M 56 166 L 456 166 L 456 178 L 56 178 Z
          M 44 176 L 462 176 A 36 36 0 0 1 462 248 L 44 248 A 36 36 0 0 1 44 176 Z
          M 80 212 A 18 18 0 1 0 116 212 A 18 18 0 1 0 80 212 Z
          M 146 212 A 18 18 0 1 0 182 212 A 18 18 0 1 0 146 212 Z
          M 212 212 A 18 18 0 1 0 248 212 A 18 18 0 1 0 212 212 Z
          M 278 212 A 18 18 0 1 0 314 212 A 18 18 0 1 0 278 212 Z
          M 344 212 A 18 18 0 1 0 380 212 A 18 18 0 1 0 344 212 Z
          M 408 212 A 16 16 0 1 0 440 212 A 16 16 0 1 0 408 212 Z
        "/>`,
        "0 0 512 300"
      ),
    },
    {
      id: "uk_sky_sabre",
      name: "Sky Sabre SAM (Air Def)",
      category: "UK Air Def",
      tags: ["sky sabre", "camm", "sam", "air defence", "missile", "man hx"],
      src: svgToDataUri(
        `<path fill="#111111" fill-rule="evenodd" d="
          M 332 92 L 434 92 L 456 132 L 456 184 L 332 184 Z
          M 54 166 L 332 166 L 332 186 L 54 186 Z
          M 84 44 L 154 44 L 154 166 L 84 166 Z
          M 176 76 L 238 56 L 250 96 L 188 116 Z
          M 218 106 L 236 106 L 236 166 L 218 166 Z
          M 68 214 A 34 34 0 1 0 136 214 A 34 34 0 1 0 68 214 Z
          M 88 214 A 14 14 0 1 1 116 214 A 14 14 0 1 1 88 214 Z
          M 148 214 A 34 34 0 1 0 216 214 A 34 34 0 1 0 148 214 Z
          M 168 214 A 14 14 0 1 1 196 214 A 14 14 0 1 1 168 214 Z
          M 272 214 A 34 34 0 1 0 340 214 A 34 34 0 1 0 272 214 Z
          M 292 214 A 14 14 0 1 1 320 214 A 14 14 0 1 1 292 214 Z
          M 366 214 A 34 34 0 1 0 434 214 A 34 34 0 1 0 366 214 Z
          M 386 214 A 14 14 0 1 1 414 214 A 14 14 0 1 1 386 214 Z
        "/>`,
        "0 0 512 300"
      ),
    },
    {
      id: "uk_stormer_starstreak",
      name: "Stormer HVM Starstreak",
      category: "UK Air Def",
      tags: ["stormer", "starstreak", "hvm", "shorad", "air defence"],
      src: svgToDataUri(
        `<path fill="#111111" fill-rule="evenodd" d="
          M 160 88 L 288 46 L 296 66 L 168 108 Z
          M 168 108 L 298 68 L 306 88 L 176 128 Z
          M 196 118 L 274 118 L 284 144 L 186 144 Z
          M 64 170 L 108 144 L 404 144 L 444 170 Z
          M 54 170 L 450 170 A 36 36 0 0 1 450 242 L 54 242 A 36 36 0 0 1 54 170 Z
          M 94 206 A 18 18 0 1 0 130 206 A 18 18 0 1 0 94 206 Z
          M 164 206 A 18 18 0 1 0 200 206 A 18 18 0 1 0 164 206 Z
          M 234 206 A 18 18 0 1 0 270 206 A 18 18 0 1 0 234 206 Z
          M 304 206 A 18 18 0 1 0 340 206 A 18 18 0 1 0 304 206 Z
          M 374 206 A 18 18 0 1 0 410 206 A 18 18 0 1 0 374 206 Z
        "/>`,
        "0 0 512 300"
      ),
    },
    {
      id: "uk_qe_carrier",
      name: "HMS Queen Elizabeth (CVF)",
      category: "UK Sea",
      tags: ["carrier", "queen elizabeth", "prince of wales", "cvf", "royal navy"],
      src: svgToDataUri(
        `<path fill="#111111" d="
          M 20 142 L 516 142 L 538 122 L 54 122 L 32 106 L 20 142 Z
          M 26 142 L 504 142 L 478 186 L 44 186 Z
          M 176 74 L 222 74 L 228 122 L 170 122 Z
          M 192 42 L 200 42 L 200 74 L 192 74 Z
          M 326 68 L 382 68 L 392 122 L 320 122 Z
          M 348 34 L 358 34 L 358 68 L 348 68 Z
          M 340 48 L 368 48 L 368 54 L 340 54 Z
        "/>`,
        "0 0 560 220"
      ),
    },
    {
      id: "uk_type26_frigate",
      name: "Type 26 City-Class Frigate",
      category: "UK Sea",
      tags: ["type 26", "frigate", "city class", "asw", "royal navy", "ship"],
      src: svgToDataUri(
        `<path fill="#111111" d="
          M 24 148 L 496 148 L 522 122 L 456 126 L 414 134 L 110 134 L 84 124 L 24 124 Z
          M 44 148 L 496 148 L 474 184 L 54 184 Z
          M 116 100 L 210 100 L 236 134 L 108 134 Z
          M 244 74 L 316 74 L 346 134 L 232 134 Z
          M 266 30 L 282 30 L 290 74 L 260 74 Z
          M 378 112 L 408 112 L 414 134 L 372 134 Z
          M 404 102 L 446 94 L 448 102 L 404 112 Z
        "/>`,
        "0 0 540 220"
      ),
    },
    {
      id: "uk_f35b_lightning",
      name: "F-35B Lightning (STOVL)",
      category: "UK Air",
      tags: ["f35", "f-35b", "lightning", "raf", "navy", "stealth", "jet"],
      src: svgToDataUri(
        `<path fill="#111111" d="
          M 180 18
          L 204 82 L 222 124 L 338 202 L 338 238 L 224 238 L 214 268
          L 264 304 L 264 328 L 204 316 L 194 336 L 166 336 L 156 316
          L 96 328 L 96 304 L 146 268 L 136 238 L 22 238 L 22 202
          L 138 124 L 156 82 Z
        "/>`,
        "0 0 360 360"
      ),
    },
    {
      id: "uk_chinook_heli",
      name: "Chinook HC6 (Heavy Lift)",
      category: "UK Air",
      tags: ["chinook", "hc6", "helicopter", "raf", "transport", "tandem"],
      src: svgToDataUri(
        `<path fill="#111111" d="
          M 20 56 L 236 56 L 236 66 L 20 66 Z
          M 122 66 L 134 66 L 134 106 L 122 106 Z
          M 324 52 L 540 52 L 540 62 L 324 62 Z
          M 426 62 L 438 62 L 438 96 L 426 96 Z
          M 106 106 L 444 96 L 466 132 L 456 172 L 138 172 L 94 140 Z
          M 166 172 L 180 172 L 180 202 L 166 202 Z
          M 154 198 L 192 198 L 192 212 L 154 212 Z
          M 404 172 L 418 172 L 418 202 L 404 202 Z
          M 392 198 L 430 198 L 430 212 L 392 212 Z
        "/>`,
        "0 0 560 260"
      ),
    },
    {
      id: "uk_merlin_heli",
      name: "Merlin HM2 / Crowsnest",
      category: "UK Air",
      tags: ["merlin", "hm2", "crowsnest", "asw", "helicopter", "royal navy"],
      src: svgToDataUri(
        `<path fill="#111111" d="
          M 44 54 L 460 54 L 460 64 L 44 64 Z
          M 244 64 L 260 64 L 260 94 L 244 94 Z
          M 72 134 L 116 94 L 320 94 L 348 118 L 474 114 L 496 64 L 516 64 L 502 132 L 342 152 L 298 174 L 116 174 L 72 152 Z
          M 150 174 L 204 174 L 204 192 L 150 192 Z
          M 134 192 L 156 192 L 156 212 L 134 212 Z
          M 268 174 L 292 174 L 292 212 L 268 212 Z
        "/>`,
        "0 0 540 260"
      ),
    },
    {
      id: "uk_protector_uav",
      name: "Protector RG1 (MALE UAV)",
      category: "UK Air",
      tags: ["protector", "uav", "drone", "rpas", "raf", "mq-9b"],
      src: svgToDataUri(
        `<path fill="#111111" d="
          M 210 20
          C 226 20 232 48 226 126
          L 406 164 L 406 184 L 226 172
          L 220 278 L 268 308 L 268 324 L 210 302
          L 152 324 L 152 308 L 200 278
          L 194 172 L 14 184 L 14 164 L 194 126
          C 188 48 194 20 210 20 Z
        "/>`,
        "0 0 420 340"
      ),
    },
    {
      id: "uk_poseidon_mpa",
      name: "P-8A Poseidon (MPA)",
      category: "UK Air",
      tags: ["poseidon", "p-8a", "p8", "mpa", "maritime", "raf", "asw"],
      src: svgToDataUri(
        `<path fill="#111111" d="
          M 200 18
          C 214 18 220 44 220 116
          L 254 140 L 254 122 L 270 122 L 270 150
          L 382 224 L 382 246 L 220 198
          L 216 296 L 276 336 L 276 354 L 208 334 L 200 364
          L 192 334 L 124 354 L 124 336 L 184 296
          L 180 198 L 18 246 L 18 224 L 130 150
          L 130 122 L 146 122 L 146 140
          L 180 116 C 180 44 186 18 200 18 Z
        "/>`,
        "0 0 400 380"
      ),
    },
    {
      id: "uk_raf_roundel",
      name: "RAF Tactical Roundel",
      category: "UK Insignia",
      tags: ["raf", "roundel", "insignia", "emblem", "royal air force"],
      src: svgToDataUri(
        `<path fill="#111111" fill-rule="evenodd" d="
          M 120 14 A 106 106 0 1 0 120 226 A 106 106 0 1 0 120 14 Z
          M 120 48 A 72 72 0 1 1 120 192 A 72 72 0 1 1 120 48 Z
          M 120 82 A 38 38 0 1 0 120 158 A 38 38 0 1 0 120 82 Z
        "/>`,
        "0 0 240 240"
      ),
    },
  ];

  // Preset Wikimedia Commons queries / categories tuned for UK, MOD, and military assets
  const WIKIMEDIA_PRESETS = [
    { id: "uk_badges", label: "UK Army Badges", type: "category", query: "Category:Badges_of_the_British_Army" },
    { id: "app6", label: "NATO APP-6", type: "category", query: "Category:APP-6" },
    { id: "tanks", label: "Tank Silhouettes", type: "category", query: "Category:Silhouettes_of_tanks" },
    { id: "aircraft", label: "Aircraft Silhouettes", type: "category", query: "Category:SVG_aircraft_silhouettes" },
    { id: "watercraft", label: "Ship Silhouettes", type: "category", query: "Category:Silhouette_drawings_of_watercraft" },
    { id: "uk_army", label: "British Army", type: "search", query: '"British Army"' },
    { id: "raf_badges", label: "RAF Badges", type: "search", query: '"Royal Air Force" badge OR roundel OR squadron' },
    { id: "royal_navy", label: "Royal Navy", type: "search", query: '"Royal Navy" badge OR frigate OR submarine' },
  ];

  const apiCache = new Map();

  async function queryWikimediaCommons(mode, queryText, options) {
    const opts = options || {};
    const fileType = opts.fileType || (opts.svgOnly ? "svg" : opts.svgAndPngOnly ? "svg_png" : "svg_png");
    const sort = opts.sort || "relevance";
    const cursor = opts.cursor ?? null;
    const limit = opts.limit || 20;
    const cacheKey = JSON.stringify({ mode, queryText, fileType, sort, cursor, limit });
    if (apiCache.has(cacheKey)) {
      return apiCache.get(cacheKey);
    }
    if (!isOnline()) {
      throw new Error("Offline mode — no internet connection. All 174 built-in silhouettes work 100% offline.");
    }

    const params = new URLSearchParams({
      action: "query",
      format: "json",
      origin: "*",
      prop: "imageinfo",
      iiprop: "url|mime|size",
      iiurlwidth: "1024",
    });

    if (mode === "category") {
      params.set("generator", "categorymembers");
      params.set("gcmtitle", queryText.startsWith("Category:") ? queryText : `Category:${queryText}`);
      params.set("gcmtype", "file");
      params.set("gcmlimit", String(limit));
      if (cursor) params.set("gcmcontinue", String(cursor));
    } else {
      let q = (queryText || "").trim();
      if (!q.includes("filetype:") && !q.includes("filemime:")) {
        if (fileType === "svg") {
          q = `filetype:drawing ${q}`;
        } else if (fileType === "png") {
          q = `filemime:png ${q}`;
        } else if (fileType === "svg_png") {
          q = `(filetype:drawing OR filemime:png) ${q}`;
        }
      }
      params.set("generator", "search");
      params.set("gsrsearch", q);
      params.set("gsrnamespace", "6");
      params.set("gsrlimit", String(limit));
      if (sort && sort !== "relevance") params.set("gsrsort", sort);
      if (cursor !== null && cursor !== undefined) params.set("gsroffset", String(cursor));
    }

    const url = `https://commons.wikimedia.org/w/api.php?${params.toString()}`;
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 10000) : null;
    let res;
    try {
      res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
    } catch (err) {
      if (!isOnline()) {
        throw new Error("Offline mode — internet disconnected. Built-in silhouettes remain available offline.");
      }
      throw new Error(
        err && err.name === "AbortError"
          ? "Wikimedia Commons timed out — check your connection or use built-in silhouettes."
          : "Cannot reach Wikimedia Commons (offline or network blocked). Built-in silhouettes work offline."
      );
    } finally {
      if (timer) clearTimeout(timer);
    }

    if (res.status === 429) {
      throw new Error("Wikimedia Commons rate limit hit — wait a couple seconds and retry.");
    }
    const text = await res.text();
    if (!res.ok) {
      throw new Error(`Wikimedia Commons returned HTTP ${res.status}.`);
    }
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(
        text.toLowerCase().includes("many requests")
          ? "Wikimedia Commons rate limit hit — wait a couple seconds and retry."
          : "Wikimedia Commons returned an unexpected response."
      );
    }

    const pages = Object.values((json.query && json.query.pages) || {});
    pages.sort((a, b) => (a.index || 999) - (b.index || 999));

    const results = [];
    for (const p of pages) {
      const ii = p.imageinfo && p.imageinfo[0];
      if (!ii || !ii.url) continue;
      if (fileType === "svg" && ii.mime !== "image/svg+xml") continue;
      if (fileType === "png" && ii.mime !== "image/png") continue;
      if (fileType === "svg_png" && ii.mime !== "image/svg+xml" && ii.mime !== "image/png") continue;
      const cleanName = String(p.title || "").replace(/^File:/i, "").replace(/\.[^.]+$/, "");
      const extLabel =
        ii.mime === "image/svg+xml"
          ? "SVG"
          : ii.mime === "image/png"
          ? "PNG"
          : (ii.mime || "").split("/")[1]?.toUpperCase() || "IMG";
      results.push({
        title: cleanName,
        rawTitle: p.title,
        mime: ii.mime || "image/*",
        extLabel,
        url: ii.url,
        thumbUrl: ii.thumburl || ii.url,
        width: ii.width || 256,
        height: ii.height || 256,
      });
    }

    const cont = json.continue || null;
    const nextCursor = mode === "category" ? cont?.gcmcontinue || null : cont?.gsroffset ?? null;
    const payload = { items: results, nextCursor };
    apiCache.set(cacheKey, payload);
    return payload;
  }

  function sanitizeSvgText(svgText) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, "image/svg+xml");
    const root = doc.documentElement;
    if (!root || root.tagName.toLowerCase() !== "svg" || doc.querySelector("parsererror")) {
      throw new Error("Invalid SVG document");
    }
    doc.querySelectorAll("script, foreignObject, iframe, object, embed").forEach((el) => el.remove());
    doc.querySelectorAll("*").forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = String(attr.value || "").trim().toLowerCase();
        if (name.startsWith("on") || ((name === "href" || name === "xlink:href") && val.startsWith("javascript:"))) {
          el.removeAttribute(attr.name);
        }
      }
    });
    if (!root.getAttribute("xmlns")) root.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    root.setAttribute("shape-rendering", "geometricPrecision");

    const wRaw = root.getAttribute("width") || "";
    const hRaw = root.getAttribute("height") || "";
    const wAttr = parseFloat(wRaw);
    const hAttr = parseFloat(hRaw);
    const vb = (root.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
    const hasVb = vb.length === 4 && vb[2] > 0 && vb[3] > 0;
    const baseW = hasVb ? vb[2] : (wAttr > 0 && !wRaw.includes("%") ? wAttr : 512);
    const baseH = hasVb ? vb[3] : (hAttr > 0 && !hRaw.includes("%") ? hAttr : 512);
    if (!hasVb) {
      root.setAttribute("viewBox", `0 0 ${Math.round(baseW)} ${Math.round(baseH)}`);
    }
    const hiScale = 1024 / Math.max(baseW, baseH, 1);
    root.setAttribute("width", String(Math.max(64, Math.round(baseW * hiScale))));
    root.setAttribute("height", String(Math.max(64, Math.round(baseH * hiScale))));
    return new XMLSerializer().serializeToString(root);
  }

  /**
   * Fetch any Wikimedia SVG/raster asset via CORS into a self-contained data URI
   * (eliminates canvas tainting, CORS cache poisoning, and unsafe SVG scripts).
   */
  async function loadRemoteAssetAsDataUri(url) {
    if (!isOnline()) {
      throw new Error("Offline — connect to the internet to load Wikimedia Commons files.");
    }
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 9000) : null;
    let res;
    try {
      res = await fetch(url, { mode: "cors", signal: ctrl ? ctrl.signal : undefined });
    } catch (err) {
      if (!isOnline()) {
        throw new Error("Offline — internet disconnected while fetching asset.");
      }
      throw new Error(
        err && err.name === "AbortError"
          ? "Timed out fetching Wikimedia asset"
          : "Network unavailable or blocked fetching Wikimedia asset"
      );
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} fetching asset`);

    const ct = (res.headers.get("content-type") || "").toLowerCase();
    const cleanUrl = String(url || "").split("?")[0].toLowerCase();
    if (ct.includes("image/svg") || cleanUrl.endsWith(".svg")) {
      const svgText = await res.text();
      const safeSvg = sanitizeSvgText(svgText);
      return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(safeSvg);
    }

    const blob = await res.blob();
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Failed to read fetched image"));
      reader.readAsDataURL(blob);
    });
  }

  const CATEGORY_MAP = {
    armor: "Armor",
    tactical: "Tactical",
    aviation: "Aviation",
    helicopters: "Helicopters",
    drones_missiles: "Drones",
    naval: "Naval",
    infantry_weapons: "Infantry",
    fortifications: "Fortifications",
  };

  function buildCombinedSilhouettes() {
    const out = [];
    const catalog = Array.isArray(global.TokenStudio?.SILHOUETTES_CATALOG)
      ? global.TokenStudio.SILHOUETTES_CATALOG
      : [];

    for (const item of catalog) {
      const vb = item.viewBox || "0 0 512 256";
      const parts = vb.split(/\s+/).map(Number);
      const vbW = parts[2] || 512;
      const vbH = parts[3] || 256;
      const natW = 180;
      const natH = Math.max(40, Math.round((vbH / vbW) * natW));
      out.push({
        id: item.id,
        name: item.name,
        category: CATEGORY_MAP[item.category] || "Armor",
        bloc: item.bloc || "",
        tags: Array.isArray(item.tags) ? item.tags : [],
        natW,
        natH,
        src: svgToDataUri(`<path d="${item.path}" fill="#111111" fill-rule="evenodd"/>`, vb),
      });
    }

    for (const s of BUILTIN_SILHOUETTES) {
      const m = decodeURIComponent(s.src).match(/viewBox="([^"]+)"/);
      const parts = m ? m[1].split(/\s+/).map(Number) : [0, 0, 120, 80];
      const natW = 160;
      const natH = Math.max(40, Math.round(((parts[3] || 80) / (parts[2] || 120)) * natW));
      out.push({
        ...s,
        category: "UK / MOD",
        bloc: s.category || "UK / MOD",
        tags: [...(Array.isArray(s.tags) ? s.tags : []), s.category || "", "uk", "mod", "british"],
        natW,
        natH,
      });
    }
    return out;
  }

  const ALL_SILHOUETTES = buildCombinedSilhouettes();

  global.TokenStudio = global.TokenStudio || {};
  global.TokenStudio.Library = {
    BUILTIN_SILHOUETTES: ALL_SILHOUETTES,
    WIKIMEDIA_PRESETS,
    isOnline,
    queryWikimediaCommons,
    loadRemoteAssetAsDataUri,
  };
})(window);
