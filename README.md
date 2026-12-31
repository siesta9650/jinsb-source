# jinsb-source

jinsb tweak source.

Add this URL in jinsb Sources:

https://raw.githubusercontent.com/siesta9650/jinsb-source/main/source.json

## Live2D 透明桌寵 · 0.1.2 實驗版

桌寵跟著主畫面顯示，預設放在右下方。可以直接點按下方的圖示，進入 App 或鎖定時會嘗試暫停。請讓 jinsb 留在背景。桌寵與時鐘、充電動畫可分開啟用。

1. 重新整理來源，安裝並啟用「Live2D 透明桌寵」。先將模型欄位留空，回主畫面確認能看到會眨眼的小貓。這是用來調位置的 SVG 預覽。
2. 將有權使用的 ZIP 放到「檔案」→「我的 iPhone」→「jinsb」。在「本機模型 ZIP」輸入包含 `.zip` 的完整檔名，也可用選檔器。請勿輸入資料夾路徑。檔案最大 16 MiB，不需解壓。
3. 選擇序號 1，將「載入／重新載入」切換一次，回主畫面。切換方向不限。每次啟動桌寵或更換 ZIP 檔名時，預設都會等你切換。模型穩定顯示後，可選擇開啟「啟動時自動讀 ZIP」。
4. ZIP 須包含 `index.json`、`*.model.json` 或 `*.model3.json`，並保留模型本體、貼圖及動作檔的相對路徑。多套模型依 JSON 路徑排序，載入後可直接切換序號。替換同名檔後也請切換一次「載入／重新載入」。
5. 或者清空 ZIP 欄位，填入公開、無需登入的 HTTPS 模型 JSON 直連。JSON 與資源需在同一來源，允許跨來源讀取，且不經重新導向。不要填網頁或 ZIP 網址。

**相容性**　需可用的 WKWebView 與 WebGL。支援 Cubism 2 和部分 `.moc3` 模型，未涵蓋所有新版功能。載入時需連網取得固定校驗碼的顯示函式庫。本機 ZIP 在裝置上解析，播放器不會把模型檔上傳到 repo。請只開啟可信來源的檔案。

### 更新及閃退排查

如果開啟 jinsb 就閃退，先在「檔案」暫時把 ZIP 改名，保留原檔。更新到 0.1.2 後，先完全關閉 jinsb 再重新開啟。若舊版仍在執行，安裝新版後原有腳本可能繼續運行。從 Log 確認出現 `Live2D Pet: 0.1.2 · ready` 再操作。

先關閉「啟動時自動讀 ZIP」。將 [pet-check.zip](https://raw.githubusercontent.com/siesta9650/jinsb-source/main/pet/pet-check.zip) 存入 jinsb 資料夾，輸入 `pet-check.zip`，選序號 1，再切換一次「載入／重新載入」。小貓下方出現綠色 **ZIP OK** 表示小檔案已經讀取並解壓。這個測試只含一份 JSON，會連網載入 JSZip，不會啟動 Live2D。成功後再換回自己的 ZIP。若這一步就退出，請保留日誌，暫停測試大檔。

0.1.2 將儲存檔名與讀檔分開，改用有大小上限的讀取方式，避免將檔案屬性整批複製進腳本。已做瀏覽器與模擬測試，尚未在 iPhone 實測。

### 查看載入紀錄

在 jinsb 的 Log 搜尋 `Live2D Pet`。若 App 意外關閉，重開後可從 Log 的分享按鈕匯出 `jinsb_log.txt`。排查時只需分享故障時間附近的桌寵紀錄，請先遮掉個人資訊。

- `0.1.2 · ready` 表示新版已啟動。`zip-wait` 代表等待手動載入，`Pet:guide` 表示小貓預覽已載入。
- `zip-request` → `zip-open` → `zip-folder` → `zip-file` → `zip-handle` → `zip-read` 依序代表收到載入要求、開始找檔、取得資料夾路徑、確認檔案類型、開啟檔案及讀取完成。
- `zip-template-ready` 及 `zip-encoded` 表示網頁範本與 ZIP 資料已備妥。`Pet:zip-ok` 表示小型測試檔已通過。
- `zip-webkit` 表示準備交給 WebKit，`zip-sent` 表示已送出。看到 `Pet:cubism-2` 或 `Pet:cubism-web` 才代表模型已繪製。
- 若回到小貓，查看同一時間的錯誤。`zip-index` 請先選序號 1，`zip-missing` 表示 ZIP 內缺檔，`library` 請檢查連線，`manifest` 請檢查網址及跨來源權限。修正後切換一次「載入／重新載入」。

<details>
<summary>播放器原始碼與相依套件</summary>

執行 `node pet/build.cjs` 更新來源，執行 `node pet/test.cjs` 檢查發布內容及模擬顯示流程。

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
