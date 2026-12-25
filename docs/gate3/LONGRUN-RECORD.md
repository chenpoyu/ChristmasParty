# Gate 3 長跑與啟停紀錄

## 受測對象
- 版本：**RC2，本機 commit `de9cbac`**（最終候選版本，沒有沿用 Gate 2 或 RC1 的結果）。
- 離線包：`release-out/Xmas2026/`，682 個檔案，內容樹雜湊 `F21FD5E39F1CD4A89101546E153A6B5584A32BDCA75E608FA494E388746218A3`。每個檔案的雜湊列在 `test-results/package-manifest.sha256.txt`。長跑後重新計算，雜湊相同，代表離線包沒有被改動。
- 伺服器：**離線包內的 `server.ps1`**，埠 8428，只監聽 127.0.0.1。
- 權限：一般使用者（`user-is-admin=False`），沒有修改任何電腦設定。
- 驅動程式：`tools/longrun/longrun.mjs`，用 Chrome 開 Host 與 Presenter 兩個分頁，攔截所有外部請求，每 60 秒取樣一次。

## 90 分鐘長跑結果
- 時間：2026-12-22 04:13:30 → 05:44:13（UTC），共 **90.7 分鐘**。
- 共 **42 輪**完整流程。每輪依序跑過 S01 待機 → S02 開場（完整 20 秒）→ S03 → S04 Bingo 抽 8 球（含快速抽號）→ S05 出題、提示、選同仁、答對、揭曉、開關排行榜 → S06 出題、選同仁、鎖定選項、答錯、揭曉 → S07 聖誕老人 → S08 揭曉 1–6 → S09 合照。
- 每 3 輪另做一次「緊急停止 2 秒 → 解除」和「重設彩排」，共 **14 次**。
- 原始資料：`test-results/longrun/run.log`、`samples.jsonl`（91 筆取樣）、`summary.json`。

| 指標 | 結果 | 判定 |
|---|---|---|
| JS 錯誤（page error／console error） | **0** | PASS |
| 外部網路請求 | **0**（所有非本機請求都會被攔截並計數） | PASS |
| 流程中斷（cycle error） | **0** | PASS |
| FPS（rAF） | 最低 58.7、最高 60.5；前 10 筆平均 60.2、後 10 筆平均 60.3 | PASS |
| 最差單幀 | 33.4 ms，只出現一次（S04 抽球，第 18 分鐘）；91 筆取樣中只有 3 筆超過 20 ms | PASS |
| Presenter JS heap | 2.9–6.0 MB；三段（0–30、30–60、60–90 分鐘）平均分別為 4.72、4.99、5.00 MB，已持平 | PASS |
| Host JS heap | 4.2–9.0 MB；三段平均分別為 7.11、7.82、8.04 MB。上升約 0.9 MB，後半段趨於持平（見下方說明） | PASS（附註） |
| DOM 節點 | 隨場景變化。三段最大值：Host 1418／1509／1500，Presenter 681／598／683，沒有持續上升 | PASS |
| 事件監聽器 | 隨場景變化。三段最大值：Host 150／184／184，Presenter 207／379／286；最後一筆取樣 Host 37、Presenter 112，會回落 | PASS |
| 音訊節點 | 煙火時會短暫升高（最大 265），之後回落到個位數或十幾個；AudioContext 一直是 running | PASS |
| 粒子數 | 0–942，跟著場景變化，場景結束後回落 | PASS |

**關於 Host heap 的附註**：90 分鐘內上升約 0.9 MB，30–60 分鐘與 60–90 分鐘兩段只差 0.22 MB，增幅持續變小。最大值 9 MB，遠低於會造成問題的程度。正式活動只有 60 分鐘、只跑一輪，不會出現 42 輪的累積。這裡如實記錄，不判定為記憶體洩漏，但也沒有進一步追查原因。

## 離線包啟停與重新啟動（`test-results/06-start-stop.txt`）
| 步驟 | 結果 |
|---|---|
| 用離線包的 `Stop-Event.cmd` 停止長跑用的伺服器 | `server.pid` 已移除，8428 埠關閉 |
| 在離線包副本上雙擊方式執行 `Start-Event.cmd`（第 1 次） | HTTP 200；伺服器 PID 36352；Chrome 以專用設定檔開啟 |
| `Stop-Event.cmd` | `server.pid` 已移除，8426 埠關閉 |
| `Start-Event.cmd`（重新啟動，第 2 次） | HTTP 200；新的 PID 18996 |
| `Stop-Event.cmd` | 埠關閉 |
| `Start-Event.cmd`（第 3 次） | HTTP 200；新的 PID 41516 |
| 第 3 次啟動後跑 2 分鐘完整流程 | 1 輪，0 錯誤，0 外部請求 |
| `Stop-Event.cmd` | 埠關閉；測試用的 Chrome 視窗（只限副本的專用設定檔）已關閉 |

- 啟停測試使用**離線包副本**（scratchpad），避免 `browser-profile` 資料夾混入正式離線包。測試後確認 `release-out/Xmas2026/` 內沒有 `browser-profile` 與 `server.pid`。
- 測試過程的說明：第一次用腳本呼叫 `Start-Event.cmd` 時，測試腳本本身在等待被伺服器繼承的輸出管線，因此卡住，並不是啟動器的問題。當時伺服器和 Chrome 都已正常啟動，紀錄中有標註。

## 沒有涵蓋的範圍
- 這次是在開發電腦上執行，不是活動電腦（**A26 維持 BLOCKED**）。
- 長跑用 Playwright 控制的 Chrome，沒有接投影機、音響，也沒有測試真實的雙螢幕延伸顯示。
- 沒有測試公司群組原則限制 PowerShell 的情況，需要在 12/23 彩排時確認（REHEARSAL-CHECKLIST A1–A2）。
