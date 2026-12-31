# jinsb-source

jinsb tweak source.

Add this URL in jinsb Sources:

https://raw.githubusercontent.com/siesta9650/jinsb-source/main/source.json

## Live2D 透明桌寵 · 0.2.10 實驗版

0.2.10 可直接用選單切換模型。逐字對話框疊在角色腹部，跟著「寬度」一起縮放，長句自動收小字級和留白。說話時維持畫布大小，語音及文字都結束後再淡出。再次點按可切換台詞。

更新後請完全關閉 jinsb 再開啟，確認 Log 出現 `Live2D Pet: 0.2.10 · ready`，再回到主畫面。預設「沿用檔名」會保留原本的設定。

1. 安裝並啟用「Live2D 透明桌寵」。未選擇模型時，主畫面右下方會顯示小貓預覽。請讓 jinsb 留在背景。
2. 將有權使用的 ZIP 放進「檔案」→「我的 iPhone」→「jinsb」→「live2d」，保留壓縮格式。舊版放在 jinsb 根目錄的 ZIP 也能讀取。兩處有同名檔時優先使用 live2d 裡的版本。
3. 在「模型來源」選角色，將「ZIP 內造型」設為「模型 1」，回主畫面等待載入。載入期間會顯示階段。傳送 ZIP 的百分比按已接收的資料量計算，解壓資源的百分比按檔案數計算。
4. ZIP 上限為 16 MiB，須包含 `index.json`、`*.model.json` 或 `*.model3.json`，並保留模型本體、貼圖及動作檔的相對路徑。多套模型依 JSON 路徑排序。

### 選擇模型

| 模型來源 | 使用方式 |
| --- | --- |
| 千早愛音 | 依序尋找 `anon.zip`、`anon1.zip`、`Anon-Live2D-originals.zip`。 |
| 長崎爽世 | 依序尋找 `soyo.zip`、`Soyo-Live2D-originals.zip`。 |
| 從資料夾選擇 | 回主畫面後，直接點選 `jinsb/live2d` 中的 ZIP。選擇在本次執行期間有效，切換「重新選檔／重載」可再次開啟清單。 |
| 沿用檔名 | 使用「自訂檔名」欄，保留舊版設定。 |
| 小貓預覽 | 暫時切回小貓，保留已填的檔名。 |

[jinsb 2.3.0 的選單](https://github.com/34306/jinsb/blob/2.3.0/jinsb/Sources.m#L208-L228)使用套件預先列出的選項。其他檔名的清單由桌寵在手機本機顯示。模型和檔案清單不會上傳。

爽世的 28 句繁中短句取材自 [haneoka 的長崎爽世語音資料](https://haneoka.org/intl/ja/characters/4/voices/)，經過改寫並搭配模型內的動作與表情。爽世採用無聲字幕，不播放愛音的音檔。愛音保留原有台詞和音量設定。

播放器需 WebKit、WebGL 和網路，會下載顯示函式庫，點按有語音的台詞時會向外部站台請求音檔。支援 Cubism 2 和部分 `.moc3` 模型。請只使用可信來源的檔案。

### 查看載入紀錄

在 jinsb 的 Log 找 `Live2D Pet`。分享紀錄時請先遮掉個人資訊。

- `zip-read` 表示 ZIP 已讀取。`zip-sent` 表示已送出所有分段，網頁端仍需完成解壓與繪製。
- `Pet:cubism-2` 或 `Pet:cubism-web` 表示已繪製模型。`Pet:guide` 表示正在顯示小貓。
- `zip-index` 請先選模型 1，`zip-missing` 表示 ZIP 內缺檔，`library` 請檢查網路。
- 若要單獨測試讀檔和解壓，可使用 [pet-check.zip](https://raw.githubusercontent.com/siesta9650/jinsb-source/main/pet/pet-check.zip) 並選模型 1。小貓下方出現綠色 **ZIP OK** 及 Log 出現 `Pet:zip-ok` 即代表測試成功。

<details>
<summary>播放器原始碼與相依套件</summary>

台詞由 `pet/lines.json` 和 `pet/soyo.json` 提供。執行 `node pet/build.cjs` 檢查腳本、選單並更新來源，再執行 `node pet/test.cjs` 核對發布內容並模擬載入流程。

在已安裝 Playwright 和 Chromium 的環境，執行 `node pet/dialogue.test.cjs` 測試逐字顯示、長句排版及音訊事件。也可用環境變數 `CHROME_PATH` 指定 Chrome。測試使用模擬音訊，不下載語音或模型。

顯示採用 [PixiJS](https://pixijs.com/)、[pixi-live2d-display](https://guansss.github.io/pixi-live2d-display/) 及對應的 [Live2D Cubism Core](https://www.live2d.com/en/sdk/download/web/)，ZIP 讀取採用 [JSZip](https://stuk.github.io/jszip/)。版本、下載位置與校驗碼列在 [libraries.json](pet/libraries.json)。第三方模型與函式庫不隨套件散布。

</details>

## MyGO!!!!! 充電動畫 · 1.0

<img src="charge/mygo-charge.gif" width="340" alt="MyGO!!!!! 手寫標誌的原始透明 GIF">

在 jinsb 重新整理上方來源，安裝並開啟「MyGO!!!!! 充電動畫」。它和像素時鐘可以分別開關，也可以一起使用。

- **接上電源**會播放一次手寫標誌，原速 2.8 秒。拔線時停止。啟用時若已在充電，請用預覽或重新插線。
- **預覽一次**每次切換都會播放，無需插線。可調整寬度、垂直位置和播放速度。
- **熄屏時** jinsb 可能暫停計時器。若螢幕亮起時仍接著電源，動畫可能延至亮屏才出現。請讓 jinsb 留在背景。

原始 GIF 共 70 幀，手機版保留原有節奏與透明背景，播放時不另外下載素材。上圖為原檔，套件只播放一次。

<details>
<summary>重建與測試</summary>

在可載入 `sharp` 0.35.5 的 Node.js 22 環境中執行 `node charge/build.cjs`，從原始 GIF、`package.json` 和 `tweak.js` 更新根目錄的 `source.json`。執行 `node charge/test.cjs` 可用模擬裝置測試套件的充電狀態與播放流程。實機顯示仍會受 iOS 與 jinsb 版本影響。

</details>

## MyGO!!!!! × Ave Mujica 像素時鐘 · 1.1

Pixel art lock screen clock with MyGO!!!!! and Ave Mujica members holding digit signs.

![MyGO!!!!! and Ave Mujica pixel art clock digits](preview.png)

1 Tomori, 2 Anon, 3 Rana, 4 Soyo, 5 Sakiko, 6 Taki, 7 Mutsumi, 8 Uika, 9 Umiri, 0 Nyamu.

如果已加入上方來源，請在 jinsb 重新整理並更新到 1.1 版。請讓 jinsb 留在背景，時鐘才會持續更新。
