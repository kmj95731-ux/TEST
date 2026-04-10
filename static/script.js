const chatArea = document.getElementById("chatArea");
const bookTitleInput = document.getElementById("bookTitle");
const reasonInput = document.getElementById("reason");
const sendBtn = document.getElementById("sendBtn");
const btnText = document.getElementById("btnText");
const btnIcon = document.getElementById("btnIcon");

// Enter 키로 전송
reasonInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendMessage();
  }
});

bookTitleInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") reasonInput.focus();
});

async function sendMessage() {
  const bookTitle = bookTitleInput.value.trim();
  const reason = reasonInput.value.trim();

  if (!bookTitle || !reason) {
    shakeInput(!bookTitle ? bookTitleInput : reasonInput);
    return;
  }

  // 웰컴 카드 숨기기
  const welcomeCard = document.getElementById("welcomeCard");
  if (welcomeCard) welcomeCard.remove();

  // 입력 비활성화
  setLoading(true);

  // 사용자 메시지 버블
  appendUserBubble(bookTitle, reason);

  // 로딩 메시지
  const loadingEl = appendLoading();

  // 입력 초기화
  bookTitleInput.value = "";
  reasonInput.value = "";

  try {
    const response = await fetch("/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ book_title: bookTitle, reason }),
    });

    const data = await response.json();
    loadingEl.remove();

    if (!response.ok || data.error) {
      appendError(data.error || "오류가 발생했습니다.");
    } else {
      appendBotResponse(data);
    }
  } catch (err) {
    loadingEl.remove();
    appendError("서버 연결에 실패했습니다. 잠시 후 다시 시도해주세요.");
  }

  setLoading(false);
  scrollToBottom();
}

function appendUserBubble(bookTitle, reason) {
  const el = document.createElement("div");
  el.className = "message-user";
  el.innerHTML = `
    <div class="bubble">
      <div class="bubble-label">📖 내가 읽은 책</div>
      <div class="bubble-book">『${escHtml(bookTitle)}』</div>
      <div class="bubble-reason">${escHtml(reason)}</div>
    </div>
  `;
  chatArea.appendChild(el);
  scrollToBottom();
}

function appendLoading() {
  const el = document.createElement("div");
  el.className = "loading-msg";
  el.innerHTML = `
    <div class="loading-spinner"></div>
    <div class="loading-steps">
      <div class="loading-text">분석 중이에요...</div>
      <div class="loading-step active">🤖 Claude가 책의 감성을 분석하고 있어요</div>
      <div class="loading-step">🎵 어울리는 음악을 찾고 있어요</div>
      <div class="loading-step">📚 다음 책을 찾고 있어요</div>
    </div>
  `;
  chatArea.appendChild(el);
  scrollToBottom();

  // 로딩 단계 애니메이션
  const steps = el.querySelectorAll(".loading-step");
  let i = 0;
  const interval = setInterval(() => {
    steps.forEach((s) => s.classList.remove("active"));
    if (i < steps.length) steps[i].classList.add("active");
    i++;
    if (i >= steps.length) clearInterval(interval);
  }, 1200);

  el._interval = interval;
  return el;
}

function appendBotResponse(data) {
  const { analysis, music, books } = data;

  const wrapper = document.createElement("div");
  wrapper.className = "bot-response";

  // 봇 헤더
  wrapper.innerHTML = `
    <div class="response-header">
      <div class="bot-avatar">🤖</div>
      <div>
        <div class="bot-name">도서관 AI 큐레이터</div>
      </div>
    </div>
  `;

  // 분석 카드
  if (analysis) {
    const analysisCard = document.createElement("div");
    analysisCard.className = "analysis-card";

    const themes = (analysis.themes || []).map((t) => `<span class="mood-chip">${escHtml(t)}</span>`).join("");
    const moodChip = analysis.mood ? `<span class="mood-chip">✨ ${escHtml(analysis.mood)}</span>` : "";

    analysisCard.innerHTML = `
      <div class="card-title">📊 책 분석</div>
      <div class="analysis-summary">${escHtml(analysis.summary || "")}</div>
      <div class="mood-chips">${moodChip}${themes}</div>
    `;
    wrapper.appendChild(analysisCard);
  }

  // 음악 섹션
  const musicSection = document.createElement("div");
  musicSection.className = "section-card";

  const musicReason = analysis?.music_reason || "이 책의 감성에 어울리는 음악들이에요.";
  musicSection.innerHTML = `
    <div class="section-header">
      <span class="section-icon">🎵</span>
      <div class="section-title-wrap">
        <h3>이 책과 함께 들으면 좋은 음악</h3>
        <p>${escHtml(musicReason)}</p>
      </div>
    </div>
  `;

  const musicList = document.createElement("div");
  musicList.className = "music-list";

  if (music && music.length > 0) {
    music.forEach((item, idx) => {
      const a = document.createElement("a");
      a.className = "music-item";
      a.href = item.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";

      const thumb = item.thumbnail
        ? `<img class="music-thumb" src="${escHtml(item.thumbnail)}" alt="" loading="lazy" />`
        : `<div class="music-thumb-placeholder">🎵</div>`;

      a.innerHTML = `
        ${thumb}
        <div class="music-info">
          <div class="music-title">${escHtml(item.title)}</div>
          <div class="music-channel">${escHtml(item.channel)}</div>
        </div>
        <div class="music-play-icon">▶</div>
      `;
      musicList.appendChild(a);
    });
  } else {
    musicList.innerHTML = `
      <div class="api-notice">
        🔑 YouTube API 키가 필요합니다. .env 파일에 YOUTUBE_API_KEY를 설정해주세요.
        ${analysis?.music_queries ? `<br/>추천 검색어: <strong>${escHtml(analysis.music_queries[0] || "")}</strong>` : ""}
      </div>
    `;
  }

  musicSection.appendChild(musicList);
  wrapper.appendChild(musicSection);

  // 도서 섹션
  const bookSection = document.createElement("div");
  bookSection.className = "section-card";

  const bookReason = analysis?.book_reason || "이 책을 좋아했다면 이런 책도 좋아할 거예요.";
  bookSection.innerHTML = `
    <div class="section-header">
      <span class="section-icon">📚</span>
      <div class="section-title-wrap">
        <h3>다음에 읽으면 좋은 책</h3>
        <p>${escHtml(bookReason)}</p>
      </div>
    </div>
  `;

  const bookGrid = document.createElement("div");
  bookGrid.className = "book-grid";

  if (books && books.length > 0) {
    books.forEach((book) => {
      const a = document.createElement("a");
      a.className = "book-item";
      a.href = book.url || "#";
      a.target = "_blank";
      a.rel = "noopener noreferrer";

      const cover = book.cover
        ? `<img class="book-cover" src="${escHtml(book.cover)}" alt="" loading="lazy" />`
        : `<div class="book-cover-placeholder">📖</div>`;

      a.innerHTML = `
        ${cover}
        <div class="book-info">
          <div class="book-title">${escHtml(book.title)}</div>
          <div class="book-author">${escHtml(book.author)}</div>
          <div class="book-publisher">${escHtml(book.publisher)}</div>
        </div>
      `;
      bookGrid.appendChild(a);
    });
  } else {
    bookGrid.innerHTML = `
      <div class="api-notice" style="grid-column: 1/-1; margin: 12px 16px;">
        🔑 알라딘 API 키가 필요합니다. .env 파일에 ALADIN_API_KEY를 설정해주세요.
        ${analysis?.book_queries ? `<br/>추천 검색어: <strong>${escHtml(analysis.book_queries[0] || "")}</strong>` : ""}
      </div>
    `;
  }

  bookSection.appendChild(bookGrid);
  wrapper.appendChild(bookSection);

  chatArea.appendChild(wrapper);
  scrollToBottom();
}

function appendError(msg) {
  const el = document.createElement("div");
  el.className = "error-msg";
  el.textContent = `⚠️ ${msg}`;
  chatArea.appendChild(el);
}

function setLoading(isLoading) {
  sendBtn.disabled = isLoading;
  bookTitleInput.disabled = isLoading;
  reasonInput.disabled = isLoading;
  btnText.textContent = isLoading ? "분석 중..." : "추천 받기";
  btnIcon.textContent = isLoading ? "⏳" : "✨";
}

function scrollToBottom() {
  chatArea.scrollTop = chatArea.scrollHeight;
}

function shakeInput(el) {
  el.style.borderColor = "#fc5c65";
  el.focus();
  setTimeout(() => {
    el.style.borderColor = "";
  }, 1500);
}

function escHtml(str) {
  if (!str) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
