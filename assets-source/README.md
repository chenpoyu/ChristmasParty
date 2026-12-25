# Christmas2026 — Gemini 素材來源包

## 使用方式

將 ZIP 解壓縮到 `D:\Code\Christmas2026`，保留 ZIP 內的 `assets-source/` 根目錄。與既有文件及 JSON 合併，不需覆蓋程式或原始規格。

本包包含實際已上傳的 12 張 Gemini 圖片（7 張背景、5 張設計參考圖），另外附上先前製作的 2 份 Bingo PDF。圖片及 PDF 皆保留原始位元組，僅調整檔名與分類；JPEG 未假裝成 WebP，也未進行去背、裁切或重新壓縮。

## 來源檔案

| 來源路徑 | 說明 |
| --- | --- |
| `backgrounds/scene01-standby-background.jpeg` | Scene 01：待機，右側聖誕樹，左側留白 |
| `backgrounds/scene03-dining-background.jpeg` | Scene 03：午宴壁爐與聖誕樹 |
| `backgrounds/scene05-zhuyin-stage.jpeg` | Scene 05：黃銅齒輪與星軌解密舞台 |
| `backgrounds/scene06-quiz-stage.jpeg` | Scene 06：空白攝影棚搶答舞台 |
| `backgrounds/scene07-mystery-stage.jpeg` | Scene 07：暗燈單一聚光燈 |
| `backgrounds/scene08-finale-stage.jpeg` | Scene 08：極光劇院空舞台 |
| `backgrounds/scene09-closing-background.jpeg` | Scene 09：雙側聖誕樹及極光合照背景 |
| `references/scene01-standby-mockup.jpeg` | 第一階段待機主視覺；置中聖誕樹，非修正版背景 |
| `references/scene02-opening-climax-mockup.jpeg` | 第一階段開場高潮概念圖；可參考運鏡，非分層素材 |
| `references/scene04-bingo-mockup.jpeg` | 第一階段 Bingo 示意圖，含固定標題、號碼及抽球機，不可當正式抽號背景 |
| `references/scene08-finale-mockup.webp` | 第一階段揭曉高潮示意圖，含固定文字和紅綠禮物盒 |
| `references/host-view-mockup.jpeg` | 第二階段主持人控制台示意圖；畫面內固定資訊僅供參考 |
| `print/Christmas-Bingo-5x5-Host.pdf` | 先前製作的主持人用 Bingo PDF，待 Claude 比對 JSON |
| `print/Christmas-Bingo-5x5-Player-Cards.pdf` | 先前製作的玩家用 Bingo 紙卡 PDF，待 Claude 比對 JSON |

## 尚缺實檔

第三階段第一批文字中列出的 10 張圖僅提供 Gemini 內部 image_generation_content ID，這些圖並未實際上傳到本對話。不得以第一階段示意圖假冒正式素材。先沿用程式繪製的備援方案。

| 預期來源路徑 | 說明 |
| --- | --- |
| `backgrounds/scene04-bingo-stage.webp` | 第三階段 Bingo 空舞台 |
| `objects/bingo-machine.png` | 抽球機 |
| `objects/bingo-ball-gold.png` | 香檳金球 |
| `objects/bingo-ball-red.png` | 酒紅球 |
| `objects/bingo-ball-green.png` | 聖誕綠球 |
| `objects/santa-character.png` | 聖誕老人 |
| `objects/gift-green-body.png` | 綠盒身 |
| `objects/gift-green-lid.png` | 綠盒蓋 |
| `objects/gift-red-body.png` | 紅盒身 |
| `objects/gift-red-lid.png` | 紅盒蓋 |
| `opening/opening-night-sky.webp` | 開場星空 |
| `opening/opening-santa-sleigh.png` | 開場雪橇 |
| `opening/opening-christmas-tree.png` | 開場聖誕樹 |
| `opening/opening-gift-group.png` | 開場禮物組 |
| `opening/scene02-opening-part01.mp4` | 選用開場影片第一段 |
| `opening/scene02-opening-part02.mp4` | 選用開場影片第二段 |
| `audio/` | 音樂及音效來源檔 |
| `fonts/` | 離線字型來源檔 |

## 給 Claude Code

- 重新掃描 assets-source/，參照 ASSET-SOURCE-MANIFEST.json 中的實際格式、尺寸和 SHA-256。
- backgrounds 是第二階段實際取得的背景底稿，按 handoff 規範轉為正式 WebP；原始 JPEG 保持不變。
- references 僅供設計參考。Bingo 示意圖與揭曉示意圖含寫死的資訊，不可作為正式互動背景。
- objects/、opening/、audio/、fonts/ 是待補素材的空目錄；未聲稱這些素材已交付。
- print/ 的 PDF 請先與既有 JSON 比對，決定 Phase 0 的 A05 是否通過；本包沒有修改卡片資料，也未聲稱兩者已通過一致性驗證。
- 其餘缺檔依既有程式繪製備援策略處理，勿因為缺少選用素材阻塞離線彩排。
