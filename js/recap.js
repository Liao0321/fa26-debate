// 頒獎回顧（ceremony.html）：任何人都能重播頒獎動畫、錄成影片
//   資料來源：debate_awards/public（老師在主控台按「公開頒獎回顧」才會有）
//   管理員、控制老師在還沒公開時也能先預覽（讀 debate_awards/results）
//   動畫本身和投影畫面共用 ceremony.js，所以看起來一模一樣
import { collection, doc, onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { startPage, db, COL, esc, watchSettings, toast } from "./common.js";
import { CEREMONY_STEPS, THROWS_PER_TEAM } from "./awards.js";
import { renderCeremony, stopCeremony } from "./ceremony.js";
import { SoundBoard } from "./sound.js";

const stage = document.getElementById("stage");
const toolbar = document.getElementById("toolbar");
const sound = new SoundBoard();
// 回顧頁不讀投影電腦上的本機音樂，一律用網站內建的鼓聲、慶祝音樂
const music = { effect: (key) => `audio/${key}.mp3` };

const data = { settings: null, teams: {}, pub: undefined, preview: null, profile: null };
let step = 0;
let playAllTimer = null;

// ---------- 讀資料 ----------
watchSettings((s) => {
  data.settings = s;
  document.title = `頒獎回顧｜${s.eventName}`;
  document.getElementById("d-context").innerHTML = `<b>頒獎回顧</b>　${esc(s.eventName)}`;
  draw(false);
});
if (db) {
  onSnapshot(collection(db, COL.teams), (snap) => {
    data.teams = {};
    snap.forEach((d) => { data.teams[d.id] = d.data(); });
  }, (e) => console.warn(e));
  onSnapshot(doc(db, COL.awards, "public"), (snap) => {
    const first = data.pub === undefined;
    data.pub = snap.exists() && snap.data().published === true ? snap.data() : null;
    if (first || !playing()) draw(false);
  }, (e) => { console.warn(e); data.pub = null; draw(false); });
}
let previewing = false;
startPage({
  active: "recap",
  onProfile(p) {
    data.profile = p;
    // 還沒公開時，管理員和控制老師可以先預覽
    if (p?.canControl && !previewing) {
      previewing = true;
      onSnapshot(doc(db, COL.awards, "results"), (snap) => {
        data.preview = snap.exists() ? snap.data() : null;
        if (!data.pub && !playing()) draw(false);
      }, (e) => console.warn(e));
    }
  },
});

const awards = () => data.pub || data.preview || null;
const isPreview = () => !data.pub && !!data.preview;
const playing = () => !!playAllTimer;

// ---------- 畫面 ----------
function stepButtons() {
  document.getElementById("rc-steps").innerHTML = CEREMONY_STEPS.map((s) =>
    `<button class="btn btn-small ${s.step === step ? "btn-primary" : ""}" data-step="${s.step}" type="button">${s.step ? `${s.step} ` : ""}${esc(s.short)}</button>`).join("");
}

function draw(animate) {
  stepButtons();
  document.getElementById("rc-badge").innerHTML = isPreview() ? `<span class="d-rehearsal">預覽・還沒公開</span>` : "";
  if (!data.settings || data.pub === undefined) return;
  const a = awards();
  if (!a) {
    stopCeremony();
    stage.innerHTML = `
      <div class="d-band"></div>
      <div class="d-center">
        <span class="d-pill">AWARDS</span>
        <h1 class="d-title" style="font-size:clamp(36px,6vw,110px)">頒獎回顧</h1>
        <p class="d-muted">頒獎典禮結束後，老師公開結果，這裡就能重播頒獎動畫。</p>
      </div>`;
    return;
  }
  renderCeremony({ stage, step, animate, awards: a, teams: data.teams, settings: data.settings, sound, music });
}

// 每一步動畫大約多長（毫秒）：跟 ceremony.js 的時間一致，再多停一下讓大家看清楚結果
function stepDuration(s) {
  if (s === 0) return 4500;
  if (s === 3) return 700 + 10400 + 3500 + 2500;
  const n = THROWS_PER_TEAM * 2;
  const gap = Math.max(180, Math.min(320, 8000 / n));
  return 1400 + n * gap + 1300 + 3500 + 2500;
}

function play(s) {
  stopPlayAll();
  step = s;
  draw(s !== 0);
}

function stopPlayAll() {
  clearTimeout(playAllTimer);
  playAllTimer = null;
}

// 從開場一路播到 MVP；onDone：全部播完後呼叫（錄影用）
function playAll(onDone) {
  stopPlayAll();
  if (!awards()) { toast("頒獎結果還沒公開", "error"); return; }
  const go = (s) => {
    step = s;
    draw(s !== 0);
    playAllTimer = setTimeout(() => {
      if (s + 1 < CEREMONY_STEPS.length) go(s + 1);
      else { playAllTimer = null; onDone?.(); }
    }, stepDuration(s));
  };
  go(0);
}

// ---------- 音效 ----------
// 瀏覽器規定要先點一下才能出聲：第一次按播放就順便開啟音效（除非自己按了關閉）
const soundBtn = document.getElementById("sound-btn");
let userMuted = false;
function enableSound() {
  if (sound.enabled || userMuted) return;
  sound.enable();
  soundBtn.textContent = "🔊 音效開啟";
}
soundBtn.addEventListener("click", () => {
  userMuted = sound.enabled;
  if (userMuted) { sound.enabled = false; soundBtn.textContent = "🔇 音效關閉"; }
  else enableSound();
});
const vol = document.getElementById("volume");
vol.value = sound.volume;
vol.addEventListener("input", () => sound.setVolume(Number(vol.value)));

// ---------- 按鈕 ----------
document.getElementById("rc-steps").addEventListener("click", (e) => {
  const b = e.target.closest("[data-step]");
  if (!b) return;
  enableSound();
  play(Number(b.dataset.step));
});
document.getElementById("rc-play-all").addEventListener("click", () => { enableSound(); playAll(); });

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}
document.getElementById("fullscreen").addEventListener("click", toggleFullscreen);

// ============================================================
// 錄成影片：用瀏覽器的「分享畫面」錄下這個分頁（含音效），播完自動存檔
//   電腦版 Chrome / Edge 最穩；手機請用手機內建的螢幕錄影
// ============================================================
const recBtn = document.getElementById("rc-record");
const recNote = document.getElementById("rc-rec");
let recorder = null;
if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) {
  recBtn.disabled = true;
  recBtn.title = "這個瀏覽器不支援錄影，請用電腦版 Chrome，或用手機內建的螢幕錄影";
}

async function startRecording() {
  if (recorder) return stopRecording();
  if (!awards()) { toast("頒獎結果還沒公開", "error"); return; }
  enableSound();
  toast("請在跳出的視窗選「這個分頁」，並勾選「分享分頁音訊」", "ok", 6000);
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30 }, audio: true,
      preferCurrentTab: true, selfBrowserSurface: "include", surfaceSwitching: "exclude",
    });
  } catch {
    return; // 使用者按了取消
  }
  const type = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"]
    .find((t) => MediaRecorder.isTypeSupported(t)) || "";
  const chunks = [];
  const rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 8_000_000 } : {});
  recorder = rec;
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    document.body.classList.remove("is-recording");
    recNote.classList.add("hidden");
    recBtn.textContent = "⏺ 錄成影片";
    recorder = null;
    if (!chunks.length) return;
    const ext = (rec.mimeType || type).includes("mp4") ? "mp4" : "webm";
    const blob = new Blob(chunks, { type: rec.mimeType || type || "video/webm" });
    const a = Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(blob),
      download: `${data.settings?.eventName || "辯論比賽"}_頒獎典禮.${ext}`,
    });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    toast(`影片已下載（.${ext}）`, "ok", 5000);
  };
  stream.getVideoTracks()[0]?.addEventListener("ended", stopRecording); // 按了瀏覽器的「停止分享」
  document.body.classList.add("is-recording");
  recBtn.textContent = "⏹ 停止錄影";
  recNote.classList.remove("hidden");
  setTimeout(() => recNote.classList.add("hidden"), 2500); // 提示只在開頭出現一下，免得錄進影片太久
  // 等分享提示列收起來、畫面穩定再開始
  setTimeout(() => {
    if (recorder !== rec) return;
    rec.start(1000);
    playAll(() => setTimeout(stopRecording, 1500));
  }, 1200);
}
function stopRecording() {
  stopPlayAll();
  if (recorder && recorder.state !== "inactive") recorder.stop();
  else if (recorder) recorder.onstop();
}
recBtn.addEventListener("click", startRecording);

document.addEventListener("keydown", (e) => {
  if (e.target.closest("input, textarea, select")) return;
  if (e.key === "Escape" && recorder) stopRecording();
  if (e.key === "f" || e.key === "F") toggleFullscreen();
});

// 工具列和滑鼠游標：3 秒不動就隱藏（錄影時一直藏著）
let hideTimer;
function showToolbar() {
  if (document.body.classList.contains("is-recording")) return;
  toolbar.classList.remove("is-hidden");
  document.body.classList.remove("no-cursor");
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => {
    toolbar.classList.add("is-hidden");
    document.body.classList.add("no-cursor");
  }, 3000);
}
document.addEventListener("mousemove", showToolbar);
document.addEventListener("pointerdown", showToolbar);
showToolbar();
stepButtons();
