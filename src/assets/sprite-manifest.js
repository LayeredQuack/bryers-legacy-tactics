/* 32 × 32 unit animation atlas. Source rectangles are pixels, not board coordinates. */
globalThis.BLT.spriteSheetUrl = 'assets/sprites/blt-sprites.png';
globalThis.BLT.spriteSheetSize = Object.freeze({ width: 288, height: 704 });
globalThis.BLT.sprites = Object.freeze({
  'unit-warrior-blue': Object.freeze({ x: 0, y: 0, w: 32, h: 32 }),
  'unit-warrior-red': Object.freeze({ x: 0, y: 32, w: 32, h: 32 }),
  'unit-warrior-king': Object.freeze({ x: 0, y: 352, w: 32, h: 32 }),
  'unit-warrior-vip': Object.freeze({ x: 0, y: 544, w: 32, h: 32 }),
  'unit-healer-blue': Object.freeze({ x: 0, y: 64, w: 32, h: 32 }),
  'unit-healer-red': Object.freeze({ x: 0, y: 96, w: 32, h: 32 }),
  'unit-healer-king': Object.freeze({ x: 0, y: 384, w: 32, h: 32 }),
  'unit-healer-vip': Object.freeze({ x: 0, y: 576, w: 32, h: 32 }),
  'unit-archer-blue': Object.freeze({ x: 0, y: 128, w: 32, h: 32 }),
  'unit-archer-red': Object.freeze({ x: 0, y: 160, w: 32, h: 32 }),
  'unit-archer-king': Object.freeze({ x: 0, y: 416, w: 32, h: 32 }),
  'unit-archer-vip': Object.freeze({ x: 0, y: 608, w: 32, h: 32 }),
  'unit-knight-blue': Object.freeze({ x: 0, y: 192, w: 32, h: 32 }),
  'unit-knight-red': Object.freeze({ x: 0, y: 224, w: 32, h: 32 }),
  'unit-knight-king': Object.freeze({ x: 0, y: 448, w: 32, h: 32 }),
  'unit-knight-vip': Object.freeze({ x: 0, y: 640, w: 32, h: 32 }),
  'unit-heavy-infantry-blue': Object.freeze({ x: 0, y: 256, w: 32, h: 32 }),
  'unit-heavy-infantry-red': Object.freeze({ x: 0, y: 288, w: 32, h: 32 }),
  'unit-heavy-infantry-king': Object.freeze({ x: 0, y: 480, w: 32, h: 32 }),
  'unit-heavy-infantry-vip': Object.freeze({ x: 0, y: 672, w: 32, h: 32 }),
  'weapon-sword': Object.freeze({ x: 0, y: 512, w: 32, h: 32 }),
  'weapon-small-sword': Object.freeze({ x: 176, y: 512, w: 10, h: 10 }),
  'weapon-lance': Object.freeze({ x: 32, y: 512, w: 32, h: 32 }),
  'weapon-small-lance': Object.freeze({ x: 186, y: 512, w: 10, h: 10 }),
  'weapon-axe': Object.freeze({ x: 64, y: 512, w: 32, h: 32 }),
  'weapon-small-axe': Object.freeze({ x: 196, y: 512, w: 10, h: 10 }),
  'weapon-bow': Object.freeze({ x: 96, y: 512, w: 32, h: 32 }),
  'weapon-small-bow': Object.freeze({ x: 206, y: 512, w: 10, h: 10 }),
  'weapon-staff': Object.freeze({ x: 128, y: 512, w: 32, h: 32 }),
  'weapon-small-staff': Object.freeze({ x: 216, y: 512, w: 10, h: 10 }),
  'effect-arrow': Object.freeze({ x: 80, y: 320, w: 16, h: 16 }),
  'effect-arrow-counter': Object.freeze({ x: 96, y: 320, w: 16, h: 16 }),
  'effect-slash': Object.freeze({ x: 112, y: 320, w: 16, h: 16 }),
  'effect-slash-counter': Object.freeze({ x: 128, y: 320, w: 16, h: 16 }),
  'effect-heal': Object.freeze({ x: 144, y: 320, w: 16, h: 16 }),
  'effect-crown': Object.freeze({ x: 160, y: 320, w: 16, h: 16 }),
  'effect-damage-plate': Object.freeze({ x: 176, y: 320, w: 32, h: 32 }),
});

globalThis.BLT.unitAnims = Object.freeze({
  'warrior': Object.freeze({
    blue: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 0, w: 32, h: 32 }), Object.freeze({ x: 32, y: 0, w: 32, h: 32 }), Object.freeze({ x: 64, y: 0, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 0, w: 32, h: 32 }), Object.freeze({ x: 128, y: 0, w: 32, h: 32 }), Object.freeze({ x: 160, y: 0, w: 32, h: 32 }), Object.freeze({ x: 192, y: 0, w: 32, h: 32 }), Object.freeze({ x: 224, y: 0, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 0, w: 32, h: 32 })
    }),
    red: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 32, w: 32, h: 32 }), Object.freeze({ x: 32, y: 32, w: 32, h: 32 }), Object.freeze({ x: 64, y: 32, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 32, w: 32, h: 32 }), Object.freeze({ x: 128, y: 32, w: 32, h: 32 }), Object.freeze({ x: 160, y: 32, w: 32, h: 32 }), Object.freeze({ x: 192, y: 32, w: 32, h: 32 }), Object.freeze({ x: 224, y: 32, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 32, w: 32, h: 32 })
    }),
    king: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 352, w: 32, h: 32 }), Object.freeze({ x: 32, y: 352, w: 32, h: 32 }), Object.freeze({ x: 64, y: 352, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 352, w: 32, h: 32 }), Object.freeze({ x: 128, y: 352, w: 32, h: 32 }), Object.freeze({ x: 160, y: 352, w: 32, h: 32 }), Object.freeze({ x: 192, y: 352, w: 32, h: 32 }), Object.freeze({ x: 224, y: 352, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 352, w: 32, h: 32 })
    }),
    vip: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 544, w: 32, h: 32 }), Object.freeze({ x: 32, y: 544, w: 32, h: 32 }), Object.freeze({ x: 64, y: 544, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 544, w: 32, h: 32 }), Object.freeze({ x: 128, y: 544, w: 32, h: 32 }), Object.freeze({ x: 160, y: 544, w: 32, h: 32 }), Object.freeze({ x: 192, y: 544, w: 32, h: 32 }), Object.freeze({ x: 224, y: 544, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 544, w: 32, h: 32 })
    }),
  }),
  'healer': Object.freeze({
    blue: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 64, w: 32, h: 32 }), Object.freeze({ x: 32, y: 64, w: 32, h: 32 }), Object.freeze({ x: 64, y: 64, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 64, w: 32, h: 32 }), Object.freeze({ x: 128, y: 64, w: 32, h: 32 }), Object.freeze({ x: 160, y: 64, w: 32, h: 32 }), Object.freeze({ x: 192, y: 64, w: 32, h: 32 }), Object.freeze({ x: 224, y: 64, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 64, w: 32, h: 32 })
    }),
    red: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 96, w: 32, h: 32 }), Object.freeze({ x: 32, y: 96, w: 32, h: 32 }), Object.freeze({ x: 64, y: 96, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 96, w: 32, h: 32 }), Object.freeze({ x: 128, y: 96, w: 32, h: 32 }), Object.freeze({ x: 160, y: 96, w: 32, h: 32 }), Object.freeze({ x: 192, y: 96, w: 32, h: 32 }), Object.freeze({ x: 224, y: 96, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 96, w: 32, h: 32 })
    }),
    king: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 384, w: 32, h: 32 }), Object.freeze({ x: 32, y: 384, w: 32, h: 32 }), Object.freeze({ x: 64, y: 384, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 384, w: 32, h: 32 }), Object.freeze({ x: 128, y: 384, w: 32, h: 32 }), Object.freeze({ x: 160, y: 384, w: 32, h: 32 }), Object.freeze({ x: 192, y: 384, w: 32, h: 32 }), Object.freeze({ x: 224, y: 384, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 384, w: 32, h: 32 })
    }),
    vip: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 576, w: 32, h: 32 }), Object.freeze({ x: 32, y: 576, w: 32, h: 32 }), Object.freeze({ x: 64, y: 576, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 576, w: 32, h: 32 }), Object.freeze({ x: 128, y: 576, w: 32, h: 32 }), Object.freeze({ x: 160, y: 576, w: 32, h: 32 }), Object.freeze({ x: 192, y: 576, w: 32, h: 32 }), Object.freeze({ x: 224, y: 576, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 576, w: 32, h: 32 })
    }),
  }),
  'archer': Object.freeze({
    blue: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 128, w: 32, h: 32 }), Object.freeze({ x: 32, y: 128, w: 32, h: 32 }), Object.freeze({ x: 64, y: 128, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 128, w: 32, h: 32 }), Object.freeze({ x: 128, y: 128, w: 32, h: 32 }), Object.freeze({ x: 160, y: 128, w: 32, h: 32 }), Object.freeze({ x: 192, y: 128, w: 32, h: 32 }), Object.freeze({ x: 224, y: 128, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 128, w: 32, h: 32 })
    }),
    red: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 160, w: 32, h: 32 }), Object.freeze({ x: 32, y: 160, w: 32, h: 32 }), Object.freeze({ x: 64, y: 160, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 160, w: 32, h: 32 }), Object.freeze({ x: 128, y: 160, w: 32, h: 32 }), Object.freeze({ x: 160, y: 160, w: 32, h: 32 }), Object.freeze({ x: 192, y: 160, w: 32, h: 32 }), Object.freeze({ x: 224, y: 160, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 160, w: 32, h: 32 })
    }),
    king: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 416, w: 32, h: 32 }), Object.freeze({ x: 32, y: 416, w: 32, h: 32 }), Object.freeze({ x: 64, y: 416, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 416, w: 32, h: 32 }), Object.freeze({ x: 128, y: 416, w: 32, h: 32 }), Object.freeze({ x: 160, y: 416, w: 32, h: 32 }), Object.freeze({ x: 192, y: 416, w: 32, h: 32 }), Object.freeze({ x: 224, y: 416, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 416, w: 32, h: 32 })
    }),
    vip: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 608, w: 32, h: 32 }), Object.freeze({ x: 32, y: 608, w: 32, h: 32 }), Object.freeze({ x: 64, y: 608, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 608, w: 32, h: 32 }), Object.freeze({ x: 128, y: 608, w: 32, h: 32 }), Object.freeze({ x: 160, y: 608, w: 32, h: 32 }), Object.freeze({ x: 192, y: 608, w: 32, h: 32 }), Object.freeze({ x: 224, y: 608, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 608, w: 32, h: 32 })
    }),
  }),
  'knight': Object.freeze({
    blue: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 192, w: 32, h: 32 }), Object.freeze({ x: 32, y: 192, w: 32, h: 32 }), Object.freeze({ x: 64, y: 192, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 192, w: 32, h: 32 }), Object.freeze({ x: 128, y: 192, w: 32, h: 32 }), Object.freeze({ x: 160, y: 192, w: 32, h: 32 }), Object.freeze({ x: 192, y: 192, w: 32, h: 32 }), Object.freeze({ x: 224, y: 192, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 192, w: 32, h: 32 })
    }),
    red: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 224, w: 32, h: 32 }), Object.freeze({ x: 32, y: 224, w: 32, h: 32 }), Object.freeze({ x: 64, y: 224, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 224, w: 32, h: 32 }), Object.freeze({ x: 128, y: 224, w: 32, h: 32 }), Object.freeze({ x: 160, y: 224, w: 32, h: 32 }), Object.freeze({ x: 192, y: 224, w: 32, h: 32 }), Object.freeze({ x: 224, y: 224, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 224, w: 32, h: 32 })
    }),
    king: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 448, w: 32, h: 32 }), Object.freeze({ x: 32, y: 448, w: 32, h: 32 }), Object.freeze({ x: 64, y: 448, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 448, w: 32, h: 32 }), Object.freeze({ x: 128, y: 448, w: 32, h: 32 }), Object.freeze({ x: 160, y: 448, w: 32, h: 32 }), Object.freeze({ x: 192, y: 448, w: 32, h: 32 }), Object.freeze({ x: 224, y: 448, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 448, w: 32, h: 32 })
    }),
    vip: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 640, w: 32, h: 32 }), Object.freeze({ x: 32, y: 640, w: 32, h: 32 }), Object.freeze({ x: 64, y: 640, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 640, w: 32, h: 32 }), Object.freeze({ x: 128, y: 640, w: 32, h: 32 }), Object.freeze({ x: 160, y: 640, w: 32, h: 32 }), Object.freeze({ x: 192, y: 640, w: 32, h: 32 }), Object.freeze({ x: 224, y: 640, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 640, w: 32, h: 32 })
    }),
  }),
  'heavy-infantry': Object.freeze({
    blue: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 256, w: 32, h: 32 }), Object.freeze({ x: 32, y: 256, w: 32, h: 32 }), Object.freeze({ x: 64, y: 256, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 256, w: 32, h: 32 }), Object.freeze({ x: 128, y: 256, w: 32, h: 32 }), Object.freeze({ x: 160, y: 256, w: 32, h: 32 }), Object.freeze({ x: 192, y: 256, w: 32, h: 32 }), Object.freeze({ x: 224, y: 256, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 256, w: 32, h: 32 })
    }),
    red: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 288, w: 32, h: 32 }), Object.freeze({ x: 32, y: 288, w: 32, h: 32 }), Object.freeze({ x: 64, y: 288, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 288, w: 32, h: 32 }), Object.freeze({ x: 128, y: 288, w: 32, h: 32 }), Object.freeze({ x: 160, y: 288, w: 32, h: 32 }), Object.freeze({ x: 192, y: 288, w: 32, h: 32 }), Object.freeze({ x: 224, y: 288, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 288, w: 32, h: 32 })
    }),
    king: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 480, w: 32, h: 32 }), Object.freeze({ x: 32, y: 480, w: 32, h: 32 }), Object.freeze({ x: 64, y: 480, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 480, w: 32, h: 32 }), Object.freeze({ x: 128, y: 480, w: 32, h: 32 }), Object.freeze({ x: 160, y: 480, w: 32, h: 32 }), Object.freeze({ x: 192, y: 480, w: 32, h: 32 }), Object.freeze({ x: 224, y: 480, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 480, w: 32, h: 32 })
    }),
    vip: Object.freeze({
      idle: Object.freeze([Object.freeze({ x: 0, y: 672, w: 32, h: 32 }), Object.freeze({ x: 32, y: 672, w: 32, h: 32 }), Object.freeze({ x: 64, y: 672, w: 32, h: 32 })]),
      attack: Object.freeze([Object.freeze({ x: 96, y: 672, w: 32, h: 32 }), Object.freeze({ x: 128, y: 672, w: 32, h: 32 }), Object.freeze({ x: 160, y: 672, w: 32, h: 32 }), Object.freeze({ x: 192, y: 672, w: 32, h: 32 }), Object.freeze({ x: 224, y: 672, w: 32, h: 32 })]),
      wait: Object.freeze({ x: 256, y: 672, w: 32, h: 32 })
    }),
  }),
});
