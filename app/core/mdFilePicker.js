import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { t } from "../i18n/t.js";

const MAX_BYTES = 1048576;
const PS_SCRIPT = [
  "[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)",
  "Add-Type -AssemblyName System.Windows.Forms",
  "$owner = New-Object System.Windows.Forms.Form",
  "$owner.TopMost = $true",
  "$owner.StartPosition = 'CenterScreen'",
  "$dlg = New-Object System.Windows.Forms.OpenFileDialog",
  `$dlg.Title = '${t("backend.picker_title").replace(/'/g, "''")}'`,
  "$dlg.Filter = 'Markdown (*.md)|*.md'",
  "$dlg.CheckFileExists = $true",
  "$dlg.Multiselect = $false",
  "try { if ($dlg.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) { [Console]::Write($dlg.FileName) } } finally { $dlg.Dispose(); $owner.Dispose() }"
].join("; ");

function openWindowsFileDialog() {
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-STA", "-Command", PS_SCRIPT],
      { timeout: 120000, windowsHide: true, encoding: "utf8" },
      (err, stdout) => {
        if (err) {
          resolve({
            ok: false,
            error: err.killed ? t("backend.picker_timeout") : String(err.message || t("backend.picker_open_err"))
          });
          return;
        }
        resolve({ ok: true, filePath: String(stdout || "").trim() });
      }
    );
  });
}

export async function pickMarkdownFile() {
  const picked = await openWindowsFileDialog();
  if (!picked.ok) return picked;

  const { filePath } = picked;
  if (!filePath) return { ok: false, canceled: true };
  if (!/\.md$/i.test(filePath)) return { ok: false, error: t("backend.picker_md_only") };

  try {
    const st = await fs.stat(filePath);
    if (!st.isFile()) return { ok: false, error: t("backend.picker_invalid_file") };
    if (st.size > MAX_BYTES) return { ok: false, error: t("backend.picker_too_large") };

    const content = await fs.readFile(filePath, "utf8");
    return { ok: true, name: path.basename(filePath), size: st.size, content };
  } catch (err) {
    return { ok: false, error: String(err?.message || t("backend.picker_read_err")) };
  }
}
