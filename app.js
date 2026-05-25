const tg = window.Telegram?.WebApp;
tg?.ready();
tg?.expand();

const deck = document.querySelector("#deck");
const template = document.querySelector("#trackCardTemplate");
const trackInput = document.querySelector("#trackInput");
const uploadDrop = document.querySelector(".upload-drop");
const prevButton = document.querySelector("#prevButton");
const nextButton = document.querySelector("#nextButton");
const themeButton = document.querySelector("#themeButton");
const downloadButton = document.querySelector("#downloadButton");

const sampleTracks = [
  {
    title: "Neon Pulse Preview",
    artist: "SoundSwipe",
    url: "",
    seed: 12,
    demo: true,
  },
  {
    title: "Midnight Drop Demo",
    artist: "Local Artist",
    url: "",
    seed: 29,
    demo: true,
  },
];

let tracks = [...sampleTracks];
let currentIndex = 0;
let audio = new Audio();
let activeCard = null;
let isDragging = false;
let dragStartY = 0;
let dragDeltaY = 0;
let rafId = 0;

audio.preload = "metadata";

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60).toString().padStart(2, "0");
  return `${mins}:${secs}`;
}

function readableName(fileName) {
  return fileName.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim() || "Новый трек";
}

function seededNumber(seed, index) {
  const value = Math.sin(seed * 9301 + index * 49297) * 233280;
  return value - Math.floor(value);
}

function drawCover(canvas, track, index) {
  const ctx = canvas.getContext("2d");
  const width = canvas.width;
  const height = canvas.height;
  const hue = (track.seed * 31 + index * 47) % 360;

  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, `hsl(${hue}, 72%, 54%)`);
  gradient.addColorStop(0.46, `hsl(${(hue + 80) % 360}, 64%, 44%)`);
  gradient.addColorStop(1, `hsl(${(hue + 170) % 360}, 70%, 36%)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.globalCompositeOperation = "screen";
  for (let i = 0; i < 18; i += 1) {
    const radius = 28 + seededNumber(track.seed, i) * 120;
    ctx.beginPath();
    ctx.arc(
      seededNumber(track.seed + 4, i) * width,
      seededNumber(track.seed + 8, i) * height,
      radius,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = `hsla(${(hue + i * 18) % 360}, 90%, 72%, 0.18)`;
    ctx.fill();
  }

  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = "rgba(16, 19, 20, 0.46)";
  ctx.fillRect(0, height * 0.68, width, height * 0.32);

  ctx.fillStyle = "rgba(247, 244, 237, 0.92)";
  ctx.font = "700 34px system-ui, sans-serif";
  ctx.fillText(track.artist.slice(0, 18), 28, height - 74);
  ctx.font = "900 44px system-ui, sans-serif";
  ctx.fillText(track.title.slice(0, 16), 28, height - 28);
}

function makeWaveform(container, seed) {
  container.textContent = "";
  for (let i = 0; i < 48; i += 1) {
    const bar = document.createElement("span");
    const value = 18 + seededNumber(seed + 17, i) * 82;
    bar.style.setProperty("--bar", `${value}%`);
    bar.style.setProperty("--level", `${0.34 + seededNumber(seed + 33, i) * 0.66}`);
    container.append(bar);
  }
}

function emptyState() {
  deck.innerHTML = `
    <div class="empty-state">
      <div>
        <strong>Загрузите первые MP3</strong>
        <span>После выбора файлов здесь появится свайп-лента с плеером.</span>
      </div>
    </div>
  `;
}

function createCard(track, index, role) {
  const node = template.content.firstElementChild.cloneNode(true);
  node.dataset.index = index;
  node.classList.add(role);
  node.querySelector(".artist-name").textContent = track.artist;
  node.querySelector(".track-title").textContent = track.title;
  node.querySelector(".price").textContent = track.demo ? "demo preview" : "0.1 TON download";

  drawCover(node.querySelector(".cover-canvas"), track, index);
  makeWaveform(node.querySelector(".waveform"), track.seed);

  const playButton = node.querySelector(".play-button");
  const seek = node.querySelector(".seek");

  playButton.addEventListener("click", () => togglePlay(index));
  seek.addEventListener("input", () => {
    if (!audio.duration || index !== currentIndex) return;
    audio.currentTime = (Number(seek.value) / 1000) * audio.duration;
  });

  node.addEventListener("pointerdown", onPointerDown);
  node.addEventListener("pointermove", onPointerMove);
  node.addEventListener("pointerup", onPointerUp);
  node.addEventListener("pointercancel", onPointerUp);

  return node;
}

function renderDeck() {
  if (!tracks.length) {
    emptyState();
    return;
  }

  deck.innerHTML = "";
  const prevIndex = (currentIndex - 1 + tracks.length) % tracks.length;
  const nextIndex = (currentIndex + 1) % tracks.length;

  if (tracks.length > 1) deck.append(createCard(tracks[prevIndex], prevIndex, "is-prev"));
  deck.append(createCard(tracks[currentIndex], currentIndex, "is-current"));
  if (tracks.length > 1) deck.append(createCard(tracks[nextIndex], nextIndex, "is-next"));

  activeCard = deck.querySelector(".is-current");
  syncPlayerUi();
  loadCurrentAudio(false);
}

function loadCurrentAudio(autoplay) {
  const track = tracks[currentIndex];
  audio.pause();
  audio.src = track?.url || "";
  audio.currentTime = 0;
  if (autoplay && track?.url) {
    audio.play().catch(() => {});
  }
  syncPlayerUi();
}

function syncPlayerUi() {
  const hasAudio = Boolean(tracks[currentIndex]?.url);

  document.querySelectorAll(".track-card").forEach((card) => {
    const isCurrent = Number(card.dataset.index) === currentIndex;
    const seek = card.querySelector(".seek");
    const current = card.querySelector(".current-time");
    const duration = card.querySelector(".duration");
    const isPlaying = isCurrent && !audio.paused && hasAudio;

    card.classList.toggle("is-playing", Boolean(isPlaying));
    seek.disabled = !isCurrent || !hasAudio;
    seek.value = isCurrent && audio.duration ? String((audio.currentTime / audio.duration) * 1000) : "0";
    current.textContent = isCurrent ? formatTime(audio.currentTime) : "0:00";
    duration.textContent = isCurrent ? formatTime(audio.duration) : "0:00";
  });
}

function togglePlay(index) {
  if (index !== currentIndex) {
    currentIndex = index;
    renderDeck();
  }

  if (!tracks[currentIndex].url) {
    tg?.HapticFeedback?.notificationOccurred("warning");
    return;
  }

  if (audio.paused) {
    audio.play().catch(() => {});
  } else {
    audio.pause();
  }
  syncPlayerUi();
}

function go(direction) {
  if (tracks.length < 2) return;
  const outgoing = activeCard;
  const wasPlaying = !audio.paused;

  outgoing?.classList.add(direction > 0 ? "fly-up" : "fly-down");
  tg?.HapticFeedback?.impactOccurred("light");

  window.setTimeout(() => {
    currentIndex = (currentIndex + direction + tracks.length) % tracks.length;
    renderDeck();
    if (wasPlaying) loadCurrentAudio(true);
  }, 240);
}

function onPointerDown(event) {
  if (!event.currentTarget.classList.contains("is-current")) return;
  isDragging = true;
  dragStartY = event.clientY;
  dragDeltaY = 0;
  event.currentTarget.setPointerCapture(event.pointerId);
}

function onPointerMove(event) {
  if (!isDragging || !activeCard) return;
  dragDeltaY = event.clientY - dragStartY;
  cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(() => {
    const lift = Math.min(Math.abs(dragDeltaY) / 10, 18);
    const rotate = dragDeltaY / -40;
    activeCard.style.transition = "none";
    activeCard.style.transform = `translate3d(0, ${dragDeltaY}px, ${lift}px) rotateX(${rotate}deg) scale(${1 + Math.min(Math.abs(dragDeltaY) / 1800, 0.035)})`;
  });
}

function onPointerUp() {
  if (!isDragging || !activeCard) return;
  isDragging = false;
  activeCard.style.transition = "";
  activeCard.style.transform = "";

  if (Math.abs(dragDeltaY) > 90) {
    go(dragDeltaY < 0 ? 1 : -1);
  }
  dragDeltaY = 0;
}

function addFiles(files) {
  const newTracks = [...files]
    .filter((file) => file.type.startsWith("audio/") || file.name.toLowerCase().endsWith(".mp3"))
    .map((file, index) => ({
      title: readableName(file.name),
      artist: tg?.initDataUnsafe?.user?.first_name || "Uploaded Artist",
      url: URL.createObjectURL(file),
      file,
      seed: file.name.length * 17 + file.size + index,
      demo: false,
    }));

  if (!newTracks.length) return;
  tracks = newTracks;
  currentIndex = 0;
  renderDeck();
  tg?.HapticFeedback?.notificationOccurred("success");
}

trackInput.addEventListener("change", (event) => {
  addFiles(event.target.files);
  event.target.value = "";
});

["dragenter", "dragover"].forEach((type) => {
  uploadDrop.addEventListener(type, (event) => {
    event.preventDefault();
    uploadDrop.classList.add("is-dragging");
  });
});

["dragleave", "drop"].forEach((type) => {
  uploadDrop.addEventListener(type, (event) => {
    event.preventDefault();
    uploadDrop.classList.remove("is-dragging");
  });
});

uploadDrop.addEventListener("drop", (event) => {
  addFiles(event.dataTransfer.files);
});

prevButton.addEventListener("click", () => go(-1));
nextButton.addEventListener("click", () => go(1));
themeButton.addEventListener("click", () => document.body.classList.toggle("warm"));

downloadButton.addEventListener("click", () => {
  const track = tracks[currentIndex];
  const message = track?.demo
    ? "Это демо-карточка. Загрузите свой MP3, чтобы подготовить скачивание."
    : "Здесь будет TON-платеж 0.1 и выдача ссылки на скачивание через API.";

  tg?.showAlert ? tg.showAlert(message) : window.alert(message);
});

audio.addEventListener("timeupdate", syncPlayerUi);
audio.addEventListener("durationchange", syncPlayerUi);
audio.addEventListener("play", syncPlayerUi);
audio.addEventListener("pause", syncPlayerUi);
audio.addEventListener("ended", () => go(1));

renderDeck();
