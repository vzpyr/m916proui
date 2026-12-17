import {
  UsbCommand,
  FlashAddr,
  PERF_2BYTE,
  codeToPollingRate,
  pollingRateToCode,
  encodeDpiRecord,
  decodeDpiRecord,
  build2ByteRecord,
  build4ByteRecord,
  PHYSICAL_BUTTON_DEFAULTS,
} from "./protocol.js";
import { transport } from "./transport.js";
import {
  bytesEq,
  decodeMacroContexts,
  buildMacroSlot,
  buildShortcutSlot,
  readMacrosFromFlash as readMacros,
  commitMacrosToFlash as commitMacros,
  readShortcutsFromFlash as readShortcuts,
  commitShortcutsToFlash as commitShortcuts,
} from "./macro-codec.js";

const BATTERY_MV_CURVE = [
  [3050, 0],
  [3420, 5],
  [3480, 10],
  [3540, 15],
  [3600, 20],
  [3660, 25],
  [3720, 30],
  [3760, 35],
  [3800, 40],
  [3840, 45],
  [3880, 50],
  [3920, 55],
  [3940, 60],
  [3960, 65],
  [3980, 70],
  [4000, 75],
  [4020, 80],
  [4040, 85],
  [4060, 90],
  [4080, 95],
  [4110, 100],
];

export function mvToBatteryPercent(mv) {
  if (mv <= BATTERY_MV_CURVE[0][0]) return 0;
  const last = BATTERY_MV_CURVE[BATTERY_MV_CURVE.length - 1];
  if (mv >= last[0]) return 100;
  for (let i = 1; i < BATTERY_MV_CURVE.length; i++) {
    const [v1, p1] = BATTERY_MV_CURVE[i];
    if (mv <= v1) {
      const [v0, p0] = BATTERY_MV_CURVE[i - 1];
      return Math.round(p0 + ((mv - v0) / (v1 - v0)) * (p1 - p0));
    }
  }
  return 100;
}

const DEFAULT_DPI_COLORS = [
  { r: 255, g: 0, b: 0 },
  { r: 0, g: 255, b: 0 },
  { r: 0, g: 0, b: 255 },
  { r: 255, g: 255, b: 0 },
  { r: 0, g: 255, b: 255 },
  { r: 255, g: 0, b: 255 },
  { r: 255, g: 128, b: 0 },
  { r: 255, g: 255, b: 255 },
];

function perfField(p, key) {
  switch (key) {
    case "keyDebounce":
      return p.keyDebounce || 4;
    case "motionSync":
      return p.motionSync ? 1 : 0;
    case "linearCorrection":
      return p.linearCorrection ? 1 : 0;
    case "rippleControl":
      return p.rippleControl ? 1 : 0;
    case "powerSaving":
      return p.powerSaving ? 1 : 0;
    case "sensorSleepTime": {
      const raw = p.sensorSleepTime ?? 2;
      if (p.customSleepEnable === false) return 255;
      return Math.min(254, Math.max(1, raw));
    }
    case "customSleepEnable":
      return p.customSleepEnable !== false ? 1 : 0;
    default:
      return 0;
  }
}

export class MouseApi {
  static decodeMacroContexts = decodeMacroContexts;
  static buildMacroSlot = buildMacroSlot;
  static buildShortcutSlot = buildShortcutSlot;

  static async readFlashChunk(addr, length = 4) {
    const len = Math.min(10, Math.max(1, length));
    const empty = new Uint8Array(len);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const resp = await transport.exchange(
          UsbCommand.READ_FLASH,
          addr,
          empty,
          700,
        );
        if (resp) {
          const respLen = resp[4] || len;
          return resp.subarray(5, 5 + respLen);
        }
      } catch (_) {}
    }
    return null;
  }

  static async writeFlashChunk(addr, dataBytes) {
    const bytes =
      dataBytes instanceof Uint8Array
        ? dataBytes.subarray(0, 10)
        : Array.from(dataBytes).slice(0, 10);
    for (let attempt = 0; attempt < 4; attempt++) {
      await transport.sendPacket(UsbCommand.WRITE_FLASH, addr, bytes);
      await transport.awaitAck(UsbCommand.WRITE_FLASH, addr, 400);
      await transport.sleep(15);
      const rb = await this.readFlashChunk(addr, bytes.length);
      if (rb && bytesEq(bytes, rb)) return;
    }
    throw new Error(
      `Flash write rejected at 0x${addr.toString(16).toUpperCase()}. Unplug and replug the receiver, then try again.`,
    );
  }

  static async readBattery() {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const resp = await transport.exchange(UsbCommand.BATTERY, 0, [], 600);
        if (!resp || resp.length < 9) continue;
        if (resp[0] === UsbCommand.STATUS_EVENT) continue;

        const rawLevel = resp[5];
        const isCharging = resp[6];
        if (isCharging !== 0 && isCharging !== 1) continue;

        const mv = (resp[7] << 8) | resp[8];
        const validMv = mv >= 2500 && mv <= 4500;
        if (validMv) {
          const percent =
            isCharging === 0
              ? mvToBatteryPercent(mv)
              : rawLevel >= 1 && rawLevel <= 100
                ? rawLevel
                : mvToBatteryPercent(mv);
          return {
            mv,
            percent,
            isCharging: !!isCharging,
          };
        }

        if (mv === 0 && rawLevel >= 1 && rawLevel <= 100) {
          return {
            mv: 0,
            percent: rawLevel,
            isCharging: !!isCharging,
          };
        }
      } catch (_) {}
      if (attempt === 0) await transport.sleep(50);
    }
    return null;
  }

  static async readCidMid() {
    try {
      const resp = await transport.exchange(
        UsbCommand.READ_CHIP_ID,
        0,
        [0x01],
        600,
      );
      if (
        resp &&
        resp.length >= 7 &&
        resp[4] === 2 &&
        resp[5] > 0 &&
        resp[6] > 0
      ) {
        return { cid: resp[5], mid: resp[6] };
      }
    } catch (_) {}
    const info = transport.getDeviceInfo();
    return { cid: info ? info.cid : 23, mid: info ? info.mid : 5 };
  }

  static async readVersion() {
    try {
      const resp = await transport.exchange(
        UsbCommand.READ_VERSION,
        0,
        [0x01],
        600,
      );
      if (!resp) return null;
      const len = resp[4] || 8;
      const sub = resp.subarray(5, 5 + len);
      let str = "";
      for (let i = 0; i < sub.length; i++) {
        if (sub[i] >= 32 && sub[i] <= 126) str += String.fromCharCode(sub[i]);
      }
      return str.trim() || null;
    } catch (_) {
      return null;
    }
  }

  static async readLongRangeMode() {
    try {
      const resp = await transport.exchange(
        UsbCommand.GET_RF_BOOST,
        0,
        [0x00],
        500,
      );
      if (!resp || resp.length < 6) return false;
      const modeByte = resp[4] >= 2 ? resp[6] : resp[5];
      return modeByte === 0x01;
    } catch (_) {
      return false;
    }
  }

  static async setLongRangeMode(enabled) {
    await transport.sendPacket(UsbCommand.SET_RF_BOOST, 0, [
      enabled ? 0x01 : 0x00,
    ]);
    await transport.sleep(50);
  }

  static async get4kDongleRgb() {
    try {
      const resp = await transport.exchange(
        UsbCommand.GET_DONGLE_LED,
        0,
        [0x01],
        600,
      );
      if (!resp || resp.length < 15) return null;
      const colors = [
        { r: resp[6], g: resp[7], b: resp[8] },
        { r: resp[9], g: resp[10], b: resp[11] },
        { r: resp[12], g: resp[13], b: resp[14] },
      ];
      if (colors.every((c) => c.r === 0 && c.g === 0 && c.b === 0)) {
        return null;
      }
      return { mode: resp[5], colors };
    } catch (_) {
      return null;
    }
  }

  static async set4kDongleRgb(mode, colors = []) {
    const payload = [mode & 0xff];
    for (let i = 0; i < 3; i++) {
      const c = colors[i] || { r: 0, g: 255, b: 0 };
      payload.push(c.r & 0xff, c.g & 0xff, c.b & 0xff);
    }
    await transport.sendPacket(UsbCommand.SET_DONGLE_LED, 0, payload);
    await transport.sleep(50);
  }

  static async enterSurfaceCalibration() {
    await transport.sendPacket(UsbCommand.CALIBRATE_SENSOR, 0, [0x01]);
    await transport.sleep(100);
  }

  static async factoryReset() {
    await transport.sendPacket(UsbCommand.FACTORY_RESET, 0, [0x01]);
    await transport.sleep(250);
  }

  static async reloadSensorConfig(profileIndex = 0) {
    await transport.sendPacket(UsbCommand.RELOAD_SENSOR, 0, [
      profileIndex & 0x01,
    ]);
    await transport.sleep(60);
  }

  static async setActiveDpiStage(stageIndex, profileIndex = 0) {
    if (!transport.isConnected()) return;
    try {
      await this.writeFlashChunk(
        FlashAddr.CurrentDPI,
        build2ByteRecord(stageIndex),
      );
      await this.reloadSensorConfig(profileIndex);
    } catch (_) {}
  }

  static async liveUpdateDpi(stageIndex, targetDPI, profileIndex = 0) {
    if (!transport.isConnected()) return;
    try {
      const addr = FlashAddr.DPIStages + stageIndex * 4;
      const rec = encodeDpiRecord(targetDPI);
      await this.writeFlashChunk(addr, rec);
      await this.reloadSensorConfig(profileIndex);
    } catch (_) {}
  }

  static async readMacrosFromFlash() {
    return readMacros(this.readFlashChunk.bind(this));
  }

  static async commitMacrosToFlash(macros = [], opts = {}) {
    return commitMacros(
      macros,
      this.writeFlashChunk.bind(this),
      this.readFlashChunk.bind(this),
      opts,
    );
  }

  static async readShortcutsFromFlash() {
    return readShortcuts(this.readFlashChunk.bind(this));
  }

  static async commitShortcutsToFlash(shortcuts = [], opts = {}) {
    return commitShortcuts(shortcuts, this.writeFlashChunk.bind(this), opts);
  }

  static async readAllSettings() {
    if (!transport.isConnected()) {
      throw new Error("Device is not connected");
    }

    const rateChunk = await this.readFlashChunk(FlashAddr.ReportRate, 2);
    const maxDpiChunk = await this.readFlashChunk(FlashAddr.MaxDPI, 2);
    const currentDpiChunk = await this.readFlashChunk(FlashAddr.CurrentDPI, 2);
    const silenceChunk = await this.readFlashChunk(FlashAddr.SilenceHeight, 2);

    const reportRateCode = rateChunk ? rateChunk[0] : 1;
    const maxDPI = maxDpiChunk
      ? Math.max(1, Math.min(8, maxDpiChunk[0] || 5))
      : 5;
    const currentDPIIndex = currentDpiChunk
      ? Math.max(0, Math.min(maxDPI - 1, currentDpiChunk[0] || 0))
      : 0;
    const silenceHeight = silenceChunk ? silenceChunk[0] : 0;

    const dpiStages = [];
    for (let i = 0; i < 8; i++) {
      const chunk = await this.readFlashChunk(FlashAddr.DPIStages + i * 4, 4);
      dpiStages.push(
        chunk && chunk.length >= 3 ? decodeDpiRecord(chunk) : 800 + i * 400,
      );
    }

    const dpiColors = [];
    for (let i = 0; i < 8; i++) {
      const chunk = await this.readFlashChunk(FlashAddr.DPIColors + i * 4, 4);
      dpiColors.push(
        chunk && chunk.length >= 3
          ? { r: chunk[0], g: chunk[1], b: chunk[2] }
          : DEFAULT_DPI_COLORS[i],
      );
    }

    const perfRaw = {};
    for (const [key, addr] of Object.entries(PERF_2BYTE)) {
      const chunk = await this.readFlashChunk(addr, 2);
      perfRaw[key] = chunk ? chunk[0] : 0;
    }

    const keyDebounce = perfRaw.keyDebounce || 4;
    const motionSync = perfRaw.motionSync || 0;
    const linearCorrection = perfRaw.linearCorrection || 0;
    const rippleControl = perfRaw.rippleControl || 0;
    const powerSaving = perfRaw.powerSaving || 0;
    const rawSleep = perfRaw.sensorSleepTime;
    const rawEnable = perfRaw.customSleepEnable;
    const isSleepOff = rawSleep === 255 || rawEnable === 0;
    const customSleepEnable = !isSleepOff;
    const sensorSleepTime = isSleepOff
      ? 2
      : Math.min(254, Math.max(1, rawSleep));

    const keyBindings = [];
    for (let i = 0; i < 6; i += 2) {
      const chunk = await this.readFlashChunk(FlashAddr.KeyBindings + i * 4, 8);
      if (chunk && chunk.length >= 8) {
        keyBindings.push(
          { index: i, class: chunk[0], param1: chunk[1], param2: chunk[2] },
          { index: i + 1, class: chunk[4], param1: chunk[5], param2: chunk[6] },
        );
      } else {
        const d1 = PHYSICAL_BUTTON_DEFAULTS[i];
        const d2 = PHYSICAL_BUTTON_DEFAULTS[i + 1];
        keyBindings.push(
          { index: i, class: d1.class, param1: d1.p1, param2: d1.p2 },
          { index: i + 1, class: d2.class, param1: d2.p1, param2: d2.p2 },
        );
      }
    }

    const [
      battery,
      version,
      cidMid,
      longRangeMode,
      dongleRgb,
      macros,
      shortcuts,
    ] = await Promise.all([
      this.readBattery(),
      this.readVersion(),
      this.readCidMid(),
      this.readLongRangeMode(),
      this.get4kDongleRgb(),
      this.readMacrosFromFlash(),
      this.readShortcutsFromFlash(),
    ]);

    return {
      reportRate: codeToPollingRate(reportRateCode),
      reportRateCode,
      maxDPI,
      currentDPIIndex,
      silenceHeight,
      dpiStages,
      dpiColors,
      perf: {
        keyDebounce,
        motionSync: !!motionSync,
        linearCorrection: !!linearCorrection,
        rippleControl: !!rippleControl,
        powerSaving: !!powerSaving,
        sensorSleepTime,
        customSleepEnable: !!customSleepEnable,
      },
      keyBindings,
      battery,
      version,
      cid: cidMid.cid,
      mid: cidMid.mid,
      longRangeMode,
      dongleRgb,
      macros,
      shortcuts,
    };
  }

  static async commitSettings(state, opts = {}) {
    if (!transport.isConnected()) {
      throw new Error("Device is not connected");
    }

    const prev = opts.prevState || null;
    const writeIfChanged = async (rec, prevRec, addr) => {
      if (!prevRec || !bytesEq(rec, prevRec)) {
        await this.writeFlashChunk(addr, rec);
      }
    };

    const rateRec = build2ByteRecord(pollingRateToCode(state.reportRate));
    await writeIfChanged(
      rateRec,
      prev
        ? build2ByteRecord(pollingRateToCode(prev.reportRate ?? 1000))
        : null,
      FlashAddr.ReportRate,
    );

    const prevRec2 = (field, fallback = 0) =>
      prev && prev[field] !== undefined
        ? build2ByteRecord(prev[field] ?? fallback)
        : null;

    await writeIfChanged(
      build2ByteRecord(state.maxDPI || 5),
      prevRec2("maxDPI", 5),
      FlashAddr.MaxDPI,
    );
    await writeIfChanged(
      build2ByteRecord(state.currentDPIIndex || 0),
      prevRec2("currentDPIIndex", 0),
      FlashAddr.CurrentDPI,
    );
    await writeIfChanged(
      build2ByteRecord(state.silenceHeight || 0),
      prevRec2("silenceHeight", 0),
      FlashAddr.SilenceHeight,
    );

    for (const addr of [FlashAddr.XSpindown, FlashAddr.YSpindown]) {
      const cur = await this.readFlashChunk(addr, 2);
      await writeIfChanged(
        build2ByteRecord(0),
        cur ? Array.from(cur) : null,
        addr,
      );
    }

    for (let i = 0; i < 8; i++) {
      const rec = encodeDpiRecord(state.dpiStages[i] || 800);
      const pStage = prev?.dpiStages?.[i];
      await writeIfChanged(
        rec,
        pStage === undefined ? null : encodeDpiRecord(pStage || 800),
        FlashAddr.DPIStages + i * 4,
      );
    }

    for (let i = 0; i < 8; i++) {
      const c = state.dpiColors[i] || { r: 255, g: 0, b: 0 };
      const rec = build4ByteRecord(c.r, c.g, c.b);
      const pColor = prev?.dpiColors?.[i];
      await writeIfChanged(
        rec,
        pColor ? build4ByteRecord(pColor.r, pColor.g, pColor.b) : null,
        FlashAddr.DPIColors + i * 4,
      );
    }

    const sp = state.perf || {};
    const pp = prev?.perf || null;
    for (const [key, addr] of Object.entries(PERF_2BYTE)) {
      await writeIfChanged(
        build2ByteRecord(perfField(sp, key)),
        pp ? build2ByteRecord(perfField(pp, key)) : null,
        addr,
      );
    }

    for (let i = 0; i < 6; i++) {
      const b = state.keyBindings[i] || PHYSICAL_BUTTON_DEFAULTS[i];
      const rec = build4ByteRecord(b.class, b.param1, b.param2);
      const bPrev = prev?.keyBindings?.[i] || null;
      await writeIfChanged(
        rec,
        bPrev
          ? build4ByteRecord(bPrev.class, bPrev.param1, bPrev.param2)
          : null,
        FlashAddr.KeyBindings + i * 4,
      );
    }

    if (!prev || !!prev.longRangeMode !== !!state.longRangeMode) {
      if (state.longRangeMode !== undefined) {
        await this.setLongRangeMode(state.longRangeMode);
      }
    }

    if (state.dongleRgb && state.dongleRgb.mode) {
      const pRgb = prev?.dongleRgb;
      const rgbSame =
        pRgb &&
        pRgb.mode === state.dongleRgb.mode &&
        (pRgb.colors || []).length >= 3 &&
        (state.dongleRgb.colors || []).every(
          (c, k) =>
            c.r === pRgb.colors[k]?.r &&
            c.g === pRgb.colors[k]?.g &&
            c.b === pRgb.colors[k]?.b,
        );
      if (!rgbSame) {
        await this.set4kDongleRgb(state.dongleRgb.mode, state.dongleRgb.colors);
      }
    }

    if (state.macros) {
      await this.commitMacrosToFlash(state.macros, opts);
    }
    if (state.shortcuts) {
      await this.commitShortcutsToFlash(state.shortcuts, opts);
    }

    await this.reloadSensorConfig(state.activeProfileIndex || 0);
    return true;
  }
}
