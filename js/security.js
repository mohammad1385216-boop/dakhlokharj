
/* Local PIN gate and encrypted backup utilities.
   This is a convenience lock, not server-side authentication. */
(() => {
  const PROFILE_ID = "local-profile-v1";
  const STORES = ["accounts", "transactions", "transfers", "categories", "budgets"];
  const $ = id => document.getElementById(id);
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let pinConfig = null;
  let failedAttempts = 0;
  let cooldownUntil = 0;

  async function settings() { return await DB.get("settings", PROFILE_ID) || { profileId: PROFILE_ID }; }
  async function saveSettings(s) { await DB.put("settings", s); }
  function bytesToB64(bytes) {
    let binary = "";
    bytes.forEach(b => binary += String.fromCharCode(b));
    return btoa(binary);
  }
  function b64ToBytes(value) {
    const binary = atob(value);
    return Uint8Array.from(binary, c => c.charCodeAt(0));
  }
  async function deriveKey(pin, salt, usages) {
    const material = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256" },
      material, { name: "AES-GCM", length: 256 }, false, usages
    );
  }
  async function hashPin(pin, salt) {
    const material = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 210000, hash: "SHA-256" }, material, 256);
    return new Uint8Array(bits);
  }
  function validPin(pin) { return /^\d{4,8}$/.test(pin); }
  function setLocked(value) {
    document.body.classList.toggle("app-locked", value);
    $("lockScreen").hidden = !value;
    if (value) $("unlockPin").focus();
  }
  function showMessage(id, message) { $(id).textContent = message || ""; }

  async function initialize() {
    if (!crypto?.subtle) {
      $("securityStatus").textContent = "رمزگذاری در این محیط پشتیبانی نمی‌شود؛ از HTTPS یا localhost استفاده کن.";
      return;
    }
    const s = await settings();
    pinConfig = s.pinConfig || null;
    $("securityStatus").textContent = pinConfig ? "قفل PIN فعال است." : "قفل PIN هنوز فعال نشده است.";
    if (pinConfig) setLocked(true);
  }

  async function unlock(pin) {
    if (Date.now() < cooldownUntil) {
      const seconds = Math.ceil((cooldownUntil - Date.now()) / 1000);
      throw new Error(`برای تلاش دوباره ${seconds} ثانیه صبر کن.`);
    }
    const salt = b64ToBytes(pinConfig.salt);
    const candidate = await hashPin(pin, salt);
    const expected = b64ToBytes(pinConfig.hash);
    const match = candidate.length === expected.length && candidate.every((v, i) => v === expected[i]);
    if (!match) {
      failedAttempts++;
      if (failedAttempts >= 5) { cooldownUntil = Date.now() + 30000; failedAttempts = 0; }
      throw new Error("رمز واردشده درست نیست.");
    }
    failedAttempts = 0;
    setLocked(false);
    $("unlockPin").value = "";
  }

  async function setPin(pin) {
    if (!validPin(pin)) throw new Error("رمز باید ۴ تا ۸ رقم باشد.");
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const hash = await hashPin(pin, salt);
    const s = await settings();
    s.pinConfig = { salt: bytesToB64(salt), hash: bytesToB64(hash), updatedAt: new Date().toISOString() };
    await saveSettings(s);
    pinConfig = s.pinConfig;
    $("securityStatus").textContent = "قفل PIN فعال است.";
  }
  async function removePin(pin) {
    if (!pinConfig) return;
    const salt = b64ToBytes(pinConfig.salt);
    const candidate = await hashPin(pin, salt);
    const expected = b64ToBytes(pinConfig.hash);
    if (!candidate.every((v, i) => v === expected[i])) throw new Error("رمز فعلی درست نیست.");
    const s = await settings();
    delete s.pinConfig;
    await saveSettings(s);
    pinConfig = null;
    $("securityStatus").textContent = "قفل PIN غیرفعال است.";
  }

  async function makeBackup(encrypted) {
    const data = await DB.exportData(STORES);
    const payload = { app: "dakhlokharj", version: 1, createdAt: new Date().toISOString(), data };
    let output, filename, mime = "application/json";
    if (encrypted) {
      const pin = prompt("برای رمزگذاری فایل پشتیبان، یک رمز ۴ تا ۸ رقمی وارد کن:");
      if (pin === null) return;
      if (!validPin(pin)) throw new Error("رمز باید ۴ تا ۸ رقم باشد.");
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await deriveKey(pin, salt, ["encrypt"]);
      const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(JSON.stringify(payload)));
      output = JSON.stringify({ app: "dakhlokharj-encrypted-backup", version: 1, salt: bytesToB64(salt), iv: bytesToB64(iv), ciphertext: bytesToB64(new Uint8Array(cipher)) }, null, 2);
      filename = "dakhlokharj-backup-encrypted.json";
    } else {
      output = JSON.stringify(payload, null, 2);
      filename = "dakhlokharj-backup.json";
    }
    const blob = new Blob([output], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function parseBackup(file) {
    const parsed = JSON.parse(await file.text());
    let payload = parsed;
    if (parsed.app === "dakhlokharj-encrypted-backup") {
      const pin = prompt("رمز فایل پشتیبان را وارد کن:");
      if (pin === null) return null;
      if (!validPin(pin)) throw new Error("رمز باید ۴ تا ۸ رقم باشد.");
      try {
        const key = await deriveKey(pin, b64ToBytes(parsed.salt), ["decrypt"]);
        const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64ToBytes(parsed.iv) }, key, b64ToBytes(parsed.ciphertext));
        payload = JSON.parse(dec.decode(plain));
      } catch { throw new Error("رمز فایل اشتباه است یا فایل آسیب دیده است."); }
    }
    if (payload.app !== "dakhlokharj" || payload.version !== 1 || !payload.data) throw new Error("ساختار فایل پشتیبان معتبر نیست.");
    for (const name of STORES) if (!Array.isArray(payload.data[name])) throw new Error("اطلاعات فایل پشتیبان ناقص است.");
    const profileId = "local-profile-v1";
    for (const name of STORES) {
      for (const item of payload.data[name]) {
        if (!item || item.profileId !== profileId || typeof item.id !== "string") throw new Error("اطلاعات فایل با این پروفایل سازگار نیست.");
      }
    }
    return payload.data;
  }

  async function restore(file) {
    if (!file) return;
    const data = await parseBackup(file);
    if (!data) return;
    if (!confirm("بازیابی، اطلاعات فعلی این برنامک را با اطلاعات فایل جایگزین می‌کند. ابتدا از اطلاعات فعلی پشتیبان بگیر. ادامه می‌دهی؟")) return;
    await DB.replaceData(data, STORES);
    alert("بازیابی انجام شد. صفحه دوباره بارگذاری می‌شود.");
    location.reload();
  }

  document.addEventListener("DOMContentLoaded", () => {
    $("unlockForm").addEventListener("submit", async e => {
      e.preventDefault();
      try { await unlock($("unlockPin").value); showMessage("unlockError", ""); }
      catch (err) { showMessage("unlockError", err.message); }
    });
    $("setPinBtn").addEventListener("click", async () => {
      const pin = $("newPin").value, confirmPin = $("confirmPin").value;
      if (pin !== confirmPin) return showMessage("securityMessage", "دو رمز یکسان نیستند.");
      try { await setPin(pin); $("newPin").value = $("confirmPin").value = ""; showMessage("securityMessage", "رمز با موفقیت فعال شد."); }
      catch (err) { showMessage("securityMessage", err.message); }
    });
    $("removePinBtn").addEventListener("click", async () => {
      const pin = prompt("رمز فعلی را وارد کن:");
      if (pin === null) return;
      try { await removePin(pin); showMessage("securityMessage", "قفل PIN غیرفعال شد."); }
      catch (err) { showMessage("securityMessage", err.message); }
    });
    $("lockNowBtn").addEventListener("click", () => {
      if (!pinConfig) return showMessage("securityMessage", "برای قفل کردن، ابتدا PIN را فعال کن.");
      $("lockScreen").hidden = false; setLocked(true);
    });
    $("exportPlainBtn").addEventListener("click", async () => {
      try { await makeBackup(false); showMessage("securityMessage", "فایل پشتیبان دریافت شد."); }
      catch (err) { showMessage("securityMessage", err.message); }
    });
    $("exportEncryptedBtn").addEventListener("click", async () => {
      try { await makeBackup(true); showMessage("securityMessage", "فایل پشتیبان رمزگذاری‌شده دریافت شد."); }
      catch (err) { showMessage("securityMessage", err.message); }
    });
    $("restoreFile").addEventListener("change", async e => {
      try { await restore(e.target.files[0]); }
      catch (err) { showMessage("securityMessage", err.message); }
      finally { e.target.value = ""; }
    });
    initialize().catch(err => { console.error(err); $("securityStatus").textContent = "راه‌اندازی امنیت انجام نشد."; });
  });

  window.Security = { initialize, lockNow: () => setLocked(true) };
})();
