# 歡樂聖誕・好禮滿載 2026

**繁體中文** | [English](README.en.md)

為 15 人以內的聖誕午宴打造的互動節目系統。主持人在控制台掌握流程，投影端同步呈現動畫開場、Bingo 抽球、注音與搶答遊戲、福袋揭曉。全程在本機執行，不需要網路、後端或帳號。

![待機主視覺](docs/screenshots/main/P-S01-standby.png)

| Bingo 抽球（投影） | 主持人控制台 |
|---|---|
| ![Bingo 抽球](docs/screenshots/main/P-S04-bingo-drawn.png) | ![主持人控制台](docs/screenshots/main/H-S04-1920.png) |
| **知識搶答（投影）** | **福袋揭曉（投影）** |
| ![知識搶答](docs/screenshots/main/P-S06-quiz-revealed.png) | ![福袋揭曉](docs/screenshots/main/P-S08-1-intro.png) |

> 截圖取自彩排模式，畫面中的姓名都是測試資料。介面目前只有繁體中文。

## 功能

- **雙視窗同步**：主持人控制台負責操作，投影畫面只負責呈現。投影視窗晚開、重新整理或關掉重開，都會恢復到目前狀態。
- **九個場景**：待機、20 秒動畫開場、午宴、Bingo、注音積分戰、知識搶答、聖誕老人隱藏任務、福袋揭曉、閉幕合照。
- **Bingo**：1–50 不放回抽號、15 張固定卡片自動核對；同時中獎的人數超過名額時，由系統公平抽籤。
- **積分賽**：36 題計分題庫（另有 1 題暖身）、計時、排行榜、得分更正、同分決勝。
- **發獎紀錄**：防止重複發獎，可更名、撤銷，並匯出 CSV。
- **現場備援**：緊急停止、單螢幕模式、自動備份與還原，彩排與正式資料完全隔離。

## 快速開始

需要 Node.js（以 v24 測試）和 Chrome 或 Edge。

```bash
npm ci
npm run dev
```

1. 用瀏覽器開啟 <http://127.0.0.1:5180/>。
2. 在「彩排」區塊開啟主持人控制台與投影畫面，兩個視窗要用同一個瀏覽器。
3. 把投影視窗移到投影機螢幕，按 `F11` 全螢幕，並點一下畫面啟用音效。

### 控制台快捷鍵

| 按鍵 | 動作 |
|---|---|
| `Space` | 目前場景的主要操作 |
| `←` `→` | 切換場景 |
| `P` | 暫停／繼續 |
| `M` | 靜音 |
| `F` | 全螢幕 |
| `H` | 單螢幕模式 |
| `Esc` | 緊急停止 |

## 製作 Windows 離線包

```powershell
npm run build
powershell -ExecutionPolicy Bypass -File tools/release/package.ps1
```

離線包會產生在 `release-out/Xmas2026/`，重新打包時會先清空這個資料夾。把整個資料夾複製到活動電腦，雙擊 `Start-Event.cmd` 啟動，結束時雙擊 `Stop-Event.cmd`。活動電腦不需要安裝 Node.js，伺服器只監聽 `127.0.0.1`。

## 線上展示（GitHub Pages）

這是純前端網站，可以直接部署到 GitHub Pages。在專案的 **Settings → Pages** 把 **Source** 設為 **GitHub Actions**，之後每次推送到 `main` 都會自動測試、建置並部署。

- 請用電腦瀏覽器開啟，從「彩排」區塊進入控制台與投影畫面。
- 資料只存在訪客自己的瀏覽器，不會上傳，也不會互相影響。
- 題庫答案包含在網頁程式中，請勿用線上版舉辦需要保密題目的比賽。

## 改成自己的活動

| 檔案 | 內容 |
|---|---|
| `config/event.config.json` | 活動名稱、日期、場景時程、獎品數量 |
| `config/QUESTION-BANK.json` | 注音與搶答題庫 |
| `config/bingo-cards.json` | 15 張 Bingo 卡片，需與 `assets-source/print/` 的紙本 PDF 一致 |

部分標題與台詞直接寫在 `src/` 的畫面元件中，改名時請一併搜尋。

## 運作方式

```mermaid
flowchart LR
  H[主持人控制台] -->|指令| R[Reducer 驗證與計算]
  R -->|完整狀態與備份| S[(localStorage)]
  R -->|去除答案等機密的公開狀態| B[BroadcastChannel]
  B --> P[投影畫面]
  S -->|重新開啟時還原| H
```

- 同一時間只有一個控制台能寫入，由 Web Locks 和寫入序號保護；第二個控制台會變成唯讀。
- 每次操作都先存檔再廣播，存檔失敗就回復到前一個狀態。
- 投影端只會收到可公開的資料，不含未揭曉的答案。

**技術**：Vue 3、TypeScript、Vite、Pinia、GSAP、Canvas、Web Audio API、Vitest、Playwright

```text
config/         活動設定、題庫、Bingo 卡片
src/core/       遊戲規則與狀態
src/sync/       雙視窗同步與儲存
src/host/       主持人控制台
src/presenter/  投影場景
src/audio/      即時合成的音效與背景音
src/fx/         粒子特效
tests/          單元測試與端對端測試
docs/           規格、遊戲規則、主持稿、長跑紀錄
```

## 測試

```bash
npm run typecheck
npm test
npm run build
npm run test:e2e
```

端對端測試使用本機安裝的 Google Chrome，執行前要先 build。目前共有 75 個單元測試與 23 個端對端測試。

離線包在 2026-12-22 做過約 90 分鐘的連續運轉測試：42 輪完整流程、0 個 JavaScript 錯誤、0 個外部網路請求。這是公開版更名之前的版本，詳見[長跑紀錄](docs/gate3/LONGRUN-RECORD.md)。

## 限制

- 為單一主持人、同一台電腦的雙螢幕設計，不支援跨裝置連線。
- 資料存在瀏覽器的 localStorage，清除瀏覽資料會一併刪除活動紀錄。
- 題庫含 2026 年的時事題，之後使用前請更新。

## 素材與授權

- 七張場景背景由 Google Gemini 生成；抽球機、聖誕老人、禮盒與粒子由程式繪製，音效由 Web Audio 即時合成。
- 字型為 Noto Sans TC 與 Cinzel（SIL Open Font License）。其他套件依各自的授權條款。
- 開發過程使用 Claude Code 協助。
- 本專案保留所有權利（All rights reserved）。公開原始碼僅供瀏覽參考，未經同意請勿重製、修改或散布。第三方套件與字型不在此限。
