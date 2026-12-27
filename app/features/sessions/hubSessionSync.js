import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { addLog } from "../../core/sseLog.js";
import { t } from "../../i18n/t.js";

export const AGY_CLI_DIR = path.join(os.homedir(), ".gemini", "antigravity-cli");

function shortErr(err, max = 120) {
  return String(err?.message || err).replace(/\s+/g, " ").trim().slice(0, max);
}

function readProtoVarint(buf, pos) {
  let val = 0n, shift = 0n, i = pos;
  while (i < buf.length) {
    const byte = buf[i++];
    val |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) return { val, next: i };
    shift += 7n;
    if (shift > 63n) return null;
  }
  return null;
}

function encodeProtoVarint(n) {
  let v = BigInt(n);
  if (v < 0n) return null;
  const out = [];
  do {
    let byte = Number(v & 0x7fn);
    v >>= 7n;
    if (v > 0n) byte |= 0x80;
    out.push(byte);
  } while (v > 0n);
  return Buffer.from(out);
}

function transformProtoFields(buf, handler) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const chunks = [];
  let i = 0, changed = false;
  while (i < b.length) {
    const start = i;
    const tag = readProtoVarint(b, i);
    if (!tag || tag.val <= 0n) return null;
    const fieldNum = Number(tag.val >> 3n);
    const wireType = Number(tag.val & 7n);
    i = tag.next;
    let end, payload = null;
    if (wireType === 0) {
      const v = readProtoVarint(b, i);
      if (!v) return null;
      end = v.next;
    } else if (wireType === 1) {
      end = i + 8;
    } else if (wireType === 2) {
      const lenV = readProtoVarint(b, i);
      if (!lenV || lenV.val > BigInt(b.length - lenV.next)) return null;
      const len = Number(lenV.val);
      payload = b.subarray(lenV.next, lenV.next + len);
      end = lenV.next + len;
    } else if (wireType === 5) {
      end = i + 4;
    } else {
      return null;
    }
    if (end > b.length) return null;
    i = end;
    const res = handler(fieldNum, wireType, payload);
    if (res === false) return null;
    if (res === undefined) {
      chunks.push(b.subarray(start, end));
    } else if (res === null) {
      changed = true;
    } else if (Buffer.isBuffer(res) && wireType === 2) {
      changed = true;
      const tagBuf = encodeProtoVarint((BigInt(fieldNum) << 3n) | 2n);
      const lenBuf = encodeProtoVarint(res.length);
      if (!tagBuf || !lenBuf) return null;
      chunks.push(tagBuf, lenBuf, res);
    } else {
      return null;
    }
  }
  return { changed, buf: changed ? Buffer.concat(chunks) : b };
}

function stripCliPrintModeFromMetadata(metaBuf) {
  if (!metaBuf || !metaBuf.length) return { changed: false, buf: metaBuf };
  return transformProtoFields(metaBuf, (fn, wt, payload) => {
    if (fn !== 12 || wt !== 2 || !payload) return undefined;
    const inner = transformProtoFields(payload, (ifn) => (ifn === 11 ? null : undefined));
    if (!inner) return false;
    if (!inner.changed) return undefined;
    return inner.buf.length > 0 ? inner.buf : null;
  });
}

function stripCliPrintModeFromSummary(rawSummaryBuf) {
  if (!rawSummaryBuf || !rawSummaryBuf.length) return { changed: false, buf: rawSummaryBuf };
  return transformProtoFields(rawSummaryBuf, (fn, wt, payload) => {
    if (fn !== 17 || wt !== 2 || !payload) return undefined;
    const inner = stripCliPrintModeFromMetadata(payload);
    if (!inner) return false;
    if (!inner.changed) return undefined;
    return inner.buf;
  });
}

export function promoteCliSessionToHubDb(id, { cliDir = AGY_CLI_DIR } = {}) {
  let updated = false;
  const convDbPath = path.join(cliDir, "conversations", `${id}.db`);
  const sumDbPath = path.join(cliDir, "conversation_summaries.db");
  if (existsSync(convDbPath)) {
    let cdb = null;
    try {
      cdb = new DatabaseSync(convDbPath);
      cdb.exec("PRAGMA busy_timeout = 3000;");
      const row = cdb.prepare("SELECT data FROM trajectory_metadata_blob WHERE id = 'main'").get();
      if (row?.data) {
        const stripped = stripCliPrintModeFromMetadata(row.data);
        if (stripped?.changed) {
          cdb.prepare("UPDATE trajectory_metadata_blob SET data = ? WHERE id = 'main'").run(stripped.buf);
          updated = true;
        }
      }
    } catch (err) {
      addLog("sessions", t("backend.sess_sync_meta_err", { id: id.slice(0, 8) }), shortErr(err, 120));
    } finally {
      try { cdb?.close(); } catch {}
    }
  }
  if (existsSync(sumDbPath)) {
    let sdb = null;
    try {
      sdb = new DatabaseSync(sumDbPath);
      sdb.exec("PRAGMA busy_timeout = 3000;");
      const row = sdb.prepare("SELECT non_top_level, raw_summary FROM conversation_summaries WHERE conversation_id = ? AND app_data_dir = 'antigravity-cli'").get(id);
      if (row) {
        const stripped = row.raw_summary ? stripCliPrintModeFromSummary(row.raw_summary) : { changed: false, buf: row.raw_summary };
        if (stripped && (Number(row.non_top_level) !== 0 || stripped.changed)) {
          sdb.prepare("UPDATE conversation_summaries SET non_top_level = 0, raw_summary = ? WHERE conversation_id = ? AND app_data_dir = 'antigravity-cli'")
            .run(stripped.changed ? stripped.buf : row.raw_summary, id);
          updated = true;
        }
      }
    } catch (err) {
      addLog("sessions", t("backend.sess_show_chat_err", { id: id.slice(0, 8) }), shortErr(err, 120));
    } finally {
      try { sdb?.close(); } catch {}
    }
  }
  return updated;
}
