import os
import json
import requests
from google import genai
from google.genai import types
from flask import Flask, render_template, request, jsonify
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)

gemini = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

ALADIN_API_KEY = os.getenv("ALADIN_API_KEY")
YOUTUBE_API_KEY = os.getenv("YOUTUBE_API_KEY")


def analyze_book_with_gemini(book_title: str, reason: str) -> dict:
    """Gemini를 사용해 책의 감성/주제 분석 및 검색어 생성"""
    prompt = f"""당신은 도서관 사서이자 문화 큐레이터입니다.
고등학생이 인상 깊게 읽은 책에 대해 이야기하면,
책의 감성과 주제를 분석하여 어울리는 음악과 함께 읽으면 좋은 책을 추천해줍니다.

책 제목: {book_title}
인상 깊었던 이유: {reason}

이 책을 분석해서 아래 JSON 형식으로 응답해주세요:
{{
  "summary": "책의 감성과 주제를 2-3문장으로 요약 (고등학생 눈높이에 맞게)",
  "mood": "책의 전체적인 분위기 (예: 서정적, 긴장감 넘치는, 따뜻한, 철학적 등)",
  "themes": ["주제 키워드 3개"],
  "music_queries": [
    "유튜브 검색어1 (한국어, 분위기에 맞는 음악 플레이리스트)",
    "유튜브 검색어2 (영어, 장르나 감성 기반)",
    "유튜브 검색어3 (구체적인 아티스트나 곡 스타일)"
  ],
  "book_queries": [
    "알라딘 검색어1 (비슷한 장르/주제)",
    "알라딘 검색어2 (같은 작가 관련 또는 비슷한 분위기)",
    "알라딘 검색어3 (고등학생 추천 관련 키워드)"
  ],
  "music_reason": "이런 음악을 추천하는 이유 1문장",
  "book_reason": "이런 책을 추천하는 이유 1문장"
}}"""

    # 사용 가능한 모델 순서대로 시도
    models = ["gemini-2.5-flash-lite", "gemini-2.0-flash-lite", "gemini-2.5-flash", "gemini-flash-latest"]
    last_error = None
    for model in models:
        try:
            response = gemini.models.generate_content(
                model=model,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json"
                )
            )
            return json.loads(response.text)
        except Exception as e:
            last_error = e
            continue
    raise last_error


def search_youtube_music(queries: list) -> list:
    """YouTube API로 음악 검색"""
    if not YOUTUBE_API_KEY:
        return []

    results = []
    seen_ids = set()

    for query in queries[:2]:  # 처음 2개 쿼리만 사용
        url = "https://www.googleapis.com/youtube/v3/search"
        params = {
            "key": YOUTUBE_API_KEY,
            "q": query,
            "part": "snippet",
            "type": "video",
            "maxResults": 3,
            "videoCategoryId": "10",  # 음악 카테고리
            "relevanceLanguage": "ko",
            "safeSearch": "strict"
        }
        try:
            resp = requests.get(url, params=params, timeout=5)
            resp.raise_for_status()
            data = resp.json()

            for item in data.get("items", []):
                video_id = item["id"]["videoId"]
                if video_id in seen_ids:
                    continue
                seen_ids.add(video_id)
                snippet = item["snippet"]
                results.append({
                    "title": snippet["title"],
                    "channel": snippet["channelTitle"],
                    "thumbnail": snippet["thumbnails"]["medium"]["url"],
                    "url": f"https://www.youtube.com/watch?v={video_id}",
                    "video_id": video_id
                })
                if len(results) >= 4:
                    break
        except Exception as e:
            print(f"YouTube API 오류: {e}")

        if len(results) >= 4:
            break

    return results[:4]


def search_aladin_books(queries: list) -> list:
    """알라딘 API로 도서 검색"""
    if not ALADIN_API_KEY:
        return []

    results = []
    seen_isbns = set()

    for query in queries[:2]:
        base_url = "http://www.aladin.co.kr/ttb/api/ItemSearch.aspx"
        full_url = (
            f"{base_url}?ttbkey={ALADIN_API_KEY}"
            f"&Query={requests.utils.quote(query)}"
            f"&QueryType=Keyword&MaxResults=3&start=1"
            f"&SearchTarget=Book&output=js&Version=20131101&Cover=Mid"
        )
        try:
            resp = requests.get(full_url, timeout=5)
            resp.raise_for_status()
            data = json.loads(resp.content)

            for item in data.get("item", []):
                isbn = item.get("isbn13") or item.get("isbn")
                if isbn in seen_isbns:
                    continue
                seen_isbns.add(isbn)
                results.append({
                    "title": item.get("title", ""),
                    "author": item.get("author", ""),
                    "publisher": item.get("publisher", ""),
                    "cover": item.get("cover", ""),
                    "url": item.get("link", ""),
                    "description": item.get("description", "")[:100] + "..." if item.get("description") else "",
                    "price": item.get("priceStandard", "")
                })
                if len(results) >= 4:
                    break
        except Exception as e:
            print(f"알라딘 API 오류: {e}")

        if len(results) >= 4:
            break

    return results[:4]


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/chat", methods=["POST"])
def chat():
    data = request.get_json()
    book_title = data.get("book_title", "").strip()
    reason = data.get("reason", "").strip()

    if not book_title or not reason:
        return jsonify({"error": "책 제목과 인상 깊었던 이유를 모두 입력해주세요."}), 400

    try:
        # 1. Gemini로 분석
        analysis = analyze_book_with_gemini(book_title, reason)

        # 2. YouTube 음악 검색
        music_list = search_youtube_music(analysis.get("music_queries", []))

        # 3. 알라딘 책 검색
        book_list = search_aladin_books(analysis.get("book_queries", []))

        return jsonify({
            "analysis": analysis,
            "music": music_list,
            "books": book_list
        })

    except json.JSONDecodeError:
        return jsonify({"error": "분석 중 오류가 발생했습니다. 다시 시도해주세요."}), 500
    except Exception as e:
        print(f"오류: {e}")
        return jsonify({"error": str(e)}), 500


if __name__ == "__main__":
    app.run(debug=True, port=5000)
