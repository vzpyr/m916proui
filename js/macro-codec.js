import {
  MACRO_STORAGE_BASE,
  MACRO_SLOT_SIZE,
  MACRO_HEADER_SIZE,
  MACRO_NAME_MAX,
  MACRO_COUNT,
  MACRO_MAX_STEPS,
  MACRO_CONTEXT_COUNT_OFFSET,
  SHORTCUT_STORAGE_BASE,
  SHORTCUT_SLOT_SIZE,
  SHORTCUT_COUNT,
  SHORTCUT_MAX_KEYS,
  HID_KEY_NAMES,
  MODIFIER_NAMES,
} from "./protocol.js";

const CTX_TYPE_KEY = 0x01;
const CTX_TYPE_MOUSE = 0x04;
const CTX_DOWN = 0x80;
const CTX_UP = 0x40;

const MOUSE_BUTTON_LABELS = {
  1: "Left Click",
  2: "Right Click",
  4: "Middle Click",
  8: "Side Backward",
  16: "Side Forward",
};

export function bytesEq(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function keyLabel(code, typeNibble) {
  if (typeNibble === 0) {
    return MODIFIER_NAMES[code] || `Mod 0x${code.toString(16)}`;
  }
  return HID_KEY_NAMES[code] || `Key 0x${code.toString(16)}`;
}

function mouseLabel(code) {
  return MOUSE_BUTTON_LABELS[code] || `Click 0x${code.toString(16)}`;
}

function shortcutTypeNibble(key) {
  if (key.type === "mouse") return CTX_TYPE_MOUSE;
  if (key.type === "mod") return 0x00;
  return key.hidCode > 0xff ? 0x02 : CTX_TYPE_KEY;
}

function decodeLegacyMacroSteps(slot, stepCount) {
  const steps = [];
  for (let s = 0; s < stepCount; s++) {
    const base = MACRO_HEADER_SIZE + s * 8;
    const keyState = slot[base];
    const typeCode = slot[base + 1];
    if (keyState > 1 || typeCode > 2) return null;
    const code = slot[base + 2] | (slot[base + 3] << 8);
    const delay = Math.min(
      65535,
      (slot[base + 4] |
        (slot[base + 5] << 8) |
        (slot[base + 6] << 16) |
        (slot[base + 7] << 24)) >>>
        0,
    );
    if (typeCode === 1) {
      steps.push({
        type: "mouse",
        keyState,
        value: `${mouseLabel(code)} ${keyState ? "Down" : "Up"}`,
        hidCode: code,
        delay: Math.max(1, delay || 20),
      });
    } else if (typeCode === 2) {
      steps.push({
        type: "delay",
        keyState: 0,
        value: `Delay ${delay} ms`,
        hidCode: 0,
        delay,
      });
    } else {
      steps.push({
        type: "key",
        keyState,
        value: `Key ${keyLabel(code, CTX_TYPE_KEY)} ${keyState ? "Down" : "Up"}`,
        hidCode: code,
        delay: Math.max(1, delay || 20),
      });
    }
  }
  return steps;
}

export function decodeMacroContexts(
  slot,
  stepCount,
  headerSize = MACRO_HEADER_SIZE,
) {
  if (stepCount < 2 || stepCount > MACRO_MAX_STEPS) return null;
  const ctxBytes = stepCount * 5;
  const checkOffset = headerSize + ctxBytes;
  let sum = stepCount;
  for (let b = headerSize; b < checkOffset; b++) sum += slot[b];
  if (slot[checkOffset] !== ((0x55 - sum) & 0xff)) return null;

  const steps = [];
  for (let s = 0; s < stepCount; s++) {
    const base = headerSize + s * 5;
    const b0 = slot[base];
    const code = slot[base + 1] | (slot[base + 2] << 8);
    const delay = (slot[base + 3] << 8) | slot[base + 4];
    const typeNibble = b0 & 0x0f;
    const isDown = (b0 & 0xc0) === CTX_DOWN;
    const keyState = isDown ? 1 : 0;

    if (code === 0 && delay > 0 && typeNibble === 0x00) {
      steps.push({
        type: "delay",
        keyState: 0,
        value: `Delay ${delay} ms`,
        hidCode: 0,
        delay,
      });
    } else if (typeNibble === CTX_TYPE_MOUSE) {
      steps.push({
        type: "mouse",
        keyState,
        value: `${mouseLabel(code)} ${isDown ? "Down" : "Up"}`,
        hidCode: code,
        delay: Math.max(1, delay || 20),
      });
    } else if (b0 === 0 && code === 0 && delay === 0) {
      continue;
    } else {
      steps.push({
        type: "key",
        keyState,
        value: `Key ${keyLabel(code, typeNibble)} ${isDown ? "Down" : "Up"}`,
        hidCode: code,
        delay: Math.max(1, delay || 20),
      });
    }
  }
  return steps.length > 0 ? steps : null;
}

export function buildMacroSlot(m, index = 0) {
  const slot = new Uint8Array(MACRO_SLOT_SIZE);
  const nameStr = (m.name || `Macro ${index + 1}`).slice(0, MACRO_NAME_MAX);
  slot[0] = nameStr.length;
  for (let j = 0; j < nameStr.length; j++) {
    slot[1 + j] = nameStr.charCodeAt(j) & 0xff;
  }

  const steps = (m.steps || []).slice(0, MACRO_MAX_STEPS);
  slot[MACRO_CONTEXT_COUNT_OFFSET] = steps.length;

  for (let s = 0; s < steps.length; s++) {
    const step = steps[s];
    const base = MACRO_HEADER_SIZE + s * 5;
    const code = step.hidCode || 0;
    const delay = Math.min(65535, Math.max(0, step.delay || 0));
    if (step.type === "mouse") {
      slot[base] = (step.keyState ? CTX_DOWN : CTX_UP) | CTX_TYPE_MOUSE;
    } else if (step.type === "delay") {
      slot[base] = 0x00;
    } else {
      slot[base] = (step.keyState ? CTX_DOWN : CTX_UP) | CTX_TYPE_KEY;
    }
    slot[base + 1] = code & 0xff;
    slot[base + 2] = (code >> 8) & 0xff;
    slot[base + 3] = (delay >> 8) & 0xff;
    slot[base + 4] = delay & 0xff;
  }

  let sum = slot[MACRO_CONTEXT_COUNT_OFFSET];
  for (
    let b = MACRO_HEADER_SIZE;
    b < MACRO_HEADER_SIZE + steps.length * 5;
    b++
  ) {
    sum += slot[b];
  }
  slot[MACRO_HEADER_SIZE + steps.length * 5] = (0x55 - sum) & 0xff;
  return slot;
}

export async function readMacrosFromFlash(readChunk) {
  const macros = Array.from({ length: MACRO_COUNT }, () => ({
    name: "",
    steps: [],
  }));
  const header = new Uint8Array(40);
  for (let i = 0; i < MACRO_COUNT; i++) {
    const headerAddr = MACRO_STORAGE_BASE + i * MACRO_SLOT_SIZE;
    let headerOk = true;
    for (let off = 0; off < 40; off += 10) {
      const part = await readChunk(headerAddr + off, Math.min(10, 40 - off));
      if (!part) {
        headerOk = false;
        break;
      }
      header.set(part, off);
    }
    if (!headerOk) continue;

    const nameLen = header[0];
    if (nameLen === 0 || nameLen > MACRO_NAME_MAX) continue;

    const c31 = header[31];
    const c21 = header[21];
    let count = 0;
    let headerSize = 0;
    let stepBytes = 0;
    if (c31 >= 2 && c31 <= MACRO_MAX_STEPS) {
      count = c31;
      headerSize = 32;
      stepBytes = 5;
    } else if (c21 >= 2 && c21 <= MACRO_MAX_STEPS) {
      count = c21;
      headerSize = 22;
      stepBytes = 5;
    } else if (c31 >= 2 && c31 <= 44) {
      count = c31;
      headerSize = 32;
      stepBytes = 8;
    }
    if (count === 0) continue;

    const need = headerSize + count * stepBytes + 1;
    const slot = new Uint8Array(Math.max(40, need));
    slot.set(header.subarray(0, Math.min(40, need)));
    let readOk = true;
    for (let off = 40; off < need; off += 10) {
      const part = await readChunk(headerAddr + off, Math.min(10, need - off));
      if (!part) {
        readOk = false;
        break;
      }
      slot.set(part, off);
    }
    if (!readOk) continue;

    let steps = null;
    if (stepBytes === 5 && headerSize === 32) {
      steps = decodeMacroContexts(slot, count, 32);
    } else if (stepBytes === 5 && headerSize === 22) {
      steps = decodeMacroContexts(slot, count, 22);
    } else {
      steps = decodeLegacyMacroSteps(slot, count);
    }
    if (!steps) continue;

    let name = "";
    for (let j = 1; j <= nameLen; j++) {
      const c = slot[j];
      if (c >= 32 && c <= 126) name += String.fromCharCode(c);
    }
    name = name.trim() || `Macro #${i + 1}`;
    macros[i] = { name, steps, slot: i };
  }
  return macros;
}

export async function commitMacrosToFlash(
  macros = [],
  writeChunk,
  readChunk,
  opts = {},
) {
  const prev = opts.prevMacros || [];
  const prevSlotSet = new Set(
    (opts.prevSlots || []).filter(
      (s) => Number.isInteger(s) && s >= 0 && s < MACRO_COUNT,
    ),
  );

  const writeSlot = async (slotIdx, slot) => {
    const base = MACRO_STORAGE_BASE + slotIdx * MACRO_SLOT_SIZE;
    for (let off = 0; off < MACRO_SLOT_SIZE; off += 10) {
      await writeChunk(base + off, slot.subarray(off, off + 10));
    }
  };

  for (let i = 0; i < MACRO_COUNT; i++) {
    const m = macros[i];
    const isPopulated = !!(m && Array.isArray(m.steps) && m.steps.length > 0);
    const prevMacro = prev[i];
    const wasPopulated =
      !!(
        prevMacro &&
        Array.isArray(prevMacro.steps) &&
        prevMacro.steps.length > 0
      ) || prevSlotSet.has(i);

    if (isPopulated) {
      const slot = buildMacroSlot(m, i);
      const unchanged =
        prevMacro &&
        Array.isArray(prevMacro.steps) &&
        prevMacro.steps.length > 0 &&
        bytesEq(slot, buildMacroSlot(prevMacro, i));
      if (!unchanged) {
        await writeSlot(i, slot);
      }
      m.slot = i;
    } else if (wasPopulated || !prev.length) {
      const base = MACRO_STORAGE_BASE + i * MACRO_SLOT_SIZE;
      const head = await readChunk(base, 10);
      if (head && head[0] !== 0) {
        const zeroChunk = new Uint8Array(10);
        for (let off = 0; off < 32; off += 10) {
          await writeChunk(base + off, zeroChunk);
        }
      }
    }
  }
}

export function buildShortcutSlot(keys) {
  const slot = new Uint8Array(SHORTCUT_SLOT_SIZE);
  const slim = (keys || []).slice(0, SHORTCUT_MAX_KEYS);
  const contexts = [];
  const encode = (key, down) => {
    const nib = shortcutTypeNibble(key);
    const code = key.hidCode || 0;
    const head = down ? CTX_DOWN : CTX_UP;
    return [head | nib, code & 0xff, (code >> 8) & 0xff];
  };
  for (const key of slim) contexts.push(encode(key, true));
  for (let k = slim.length - 1; k >= 0; k--)
    contexts.push(encode(slim[k], false));

  slot[0] = contexts.length;
  for (let j = 0; j < contexts.length; j++) {
    slot[1 + j * 3] = contexts[j][0];
    slot[2 + j * 3] = contexts[j][1];
    slot[3 + j * 3] = contexts[j][2];
  }

  let sum = 0;
  for (let b = 0; b <= contexts.length * 3; b++) sum += slot[b];
  slot[1 + contexts.length * 3] = (0x55 - sum) & 0xff;
  return slot;
}

export async function commitShortcutsToFlash(
  shortcuts = [],
  writeChunk,
  opts = {},
) {
  const prev = opts.prevShortcuts || [];
  for (let i = 0; i < SHORTCUT_COUNT; i++) {
    const slotAddr = SHORTCUT_STORAGE_BASE + i * SHORTCUT_SLOT_SIZE;
    const slot = buildShortcutSlot((shortcuts[i] && shortcuts[i].keys) || []);
    const prevSlot = prev[i] ? buildShortcutSlot(prev[i].keys || []) : null;
    if (!prevSlot || !bytesEq(slot, prevSlot)) {
      for (let off = 0; off < SHORTCUT_SLOT_SIZE; off += 10) {
        await writeChunk(slotAddr + off, slot.subarray(off, off + 10));
      }
    }
  }
}

export async function readShortcutsFromFlash(readChunk) {
  const shortcuts = [];
  for (let i = 0; i < SHORTCUT_COUNT; i++) {
    const slotAddr = SHORTCUT_STORAGE_BASE + i * SHORTCUT_SLOT_SIZE;
    const head = await readChunk(slotAddr, 10);
    if (!head) {
      shortcuts.push({ keys: [] });
      continue;
    }
    const count = head[0];
    if (count === 0 || count < 2 || count > 6 || count % 2 !== 0) {
      shortcuts.push({ keys: [] });
      continue;
    }

    const slot = new Uint8Array(SHORTCUT_SLOT_SIZE);
    slot.set(head, 0);
    for (let off = 10; off < SHORTCUT_SLOT_SIZE; off += 10) {
      const part = await readChunk(
        slotAddr + off,
        Math.min(10, SHORTCUT_SLOT_SIZE - off),
      );
      if (!part) break;
      slot.set(part, off);
    }

    let sum = 0;
    for (let b = 0; b <= count * 3; b++) sum += slot[b];
    if (slot[1 + count * 3] !== ((0x55 - sum) & 0xff)) {
      shortcuts.push({ keys: [] });
      continue;
    }

    const keys = [];
    for (let k = 0; k < count / 2; k++) {
      const base = 1 + k * 3;
      const b0 = slot[base];
      const typeNibble = b0 & 0x0f;
      const code = slot[base + 1] | (slot[base + 2] << 8);
      if (typeNibble === CTX_TYPE_MOUSE) {
        keys.push({ type: "mouse", keyState: 1, hidCode: code, delay: 0 });
      } else if (typeNibble === 0x00) {
        keys.push({ type: "mod", keyState: 1, hidCode: code, delay: 0 });
      } else {
        keys.push({ type: "key", keyState: 1, hidCode: code, delay: 0 });
      }
    }
    shortcuts.push({ keys });
  }
  return shortcuts;
}
