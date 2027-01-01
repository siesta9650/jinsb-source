# jinsb-source

jinsb tweak source.

Add this URL in jinsb Sources:

https://raw.githubusercontent.com/siesta9650/jinsb-source/main/source.json

## Live2D 透明桌寵 · 0.4.2 實驗版

0.4.2 新增「雙人對話人物間距 %」。向左拉近，向右拉遠。35% 至 100% 每次可調 1%，預設 62% 沿用 0.4.1 的間距。百分比以主角顯示區寬度為基準。主角保留單人時的位置和大小，只有來訪者滑動。較小的數值可能讓兩人肩膀重疊。調整間距不用重新載入模型。

0.4.1 將雙人對話的站位中心間距縮短 38%，姓名牌跟著人物向中央移動。單人位置、模型大小與共用對話框寬度維持原樣。

0.4.0 在「雙人對話」新增官方與自訂劇本選單。常駐模式另提供手動選取本機 ZIP 的入口。

0.3.1 的來訪者會在站位附近短距離滑動，同時淡入或淡出。單人與雙人對話都會顯示說話者的姓名。每句結束後，說話者會切回待機動作與中性表情，避免眨眼表情停留到下一輪。

0.3.0 新增愛音和爽世的雙人語音對話。兩人共用一個逐字對話框，姓名牌跟著說話者切換。沿用原有 ZIP 即可。

0.2.17 修復 0.2.15 和 0.2.16 的多行台詞導致播放器無法啟動的問題。保留 0.2.16 的台詞和設定，原有模型 ZIP 可直接沿用。

0.2.13 修正愛音首次點按的語音啟動時機。模型出現後，點一下角色，放開手指時就會請求語音。音訊中斷後會嘗試恢復，若未能及時恢復，會改用備用播放器播放同一句。語音載入速度仍受網路影響。

逐字對話框疊在角色腹部，跟著「寬度」一起縮放，長句自動收小字級和留白。說話時維持畫布大小，語音及文字都結束後再淡出。再次點按可切換台詞。

更新後關閉再開啟桌寵，確認 Log 出現 `Live2D Pet: 0.4.2 · ready`，再回到主畫面。角色選單預設為「千早愛音」。

### jinsb 2.4.0 的兩種載入方式

- **開啟 Stay without jinsb** 時，若桌寵在常駐模式執行，請點主畫面的「選取 ZIP」，透過系統檔案選擇器選取 `anon.zip`、`soyo.zip`。可一次多選或分兩次選。只選主角時可按「先載入主角」。這個模式不會上傳或永久保存 ZIP。重啟桌寵、更換角色、造型或重新載入後需再選檔。切換劇本無須重選。
- 此功能已用桌面瀏覽器驗證，iPhone 主畫面的 WebKit 仍須實機確認。若未出現系統選檔視窗，請在 jinsb 關閉 **Stay without jinsb**，重新啟用桌寵，讓 jinsb 留在背景，依下方步驟自動讀取。兩種執行模式見 [jinsb 2.4.0 官方說明](https://github.com/34306/jinsb/blob/2.4.0/source_template/README.md#tweakjs)。

### 一般模式自動讀取

1. 安裝並啟用「Live2D 透明桌寵」。找不到模型時，主畫面右下方會顯示小貓預覽。請讓 jinsb 留在背景。
2. 將有權使用的 ZIP 放進「檔案」→「我的 iPhone」→「jinsb」→「live2d」，保留壓縮格式。舊版放在 jinsb 根目錄的 ZIP 也能讀取。兩處有同名檔時優先使用 live2d 裡的版本。
3. 在「角色」選擇愛音或爽世，將「ZIP 內造型」設為「模型 1」，回主畫面等待載入。載入期間會顯示階段。傳送 ZIP 的百分比按已接收的資料量計算，解壓資源的百分比按檔案數計算。
4. ZIP 上限為 16 MiB，須包含 `index.json`、`*.model.json` 或 `*.model3.json`，並保留模型本體、貼圖及動作檔的相對路徑。多套模型依 JSON 路徑排序。

### 選擇模型

| 角色 | 唯一檔名 | 造型 |
| --- | --- | --- |
| 千早愛音 | `anon.zip` | 1 至 15 |
| 長崎爽世 | `soyo.zip` | 1 至 14 |

直接點選 [jinsb 2.3.0 的內建選單](https://github.com/34306/jinsb/blob/2.3.0/jinsb/PrefsUI.m#L64-L73) 切換角色。只檢查所選角色的指定檔名，不掃描目錄。替換同名 ZIP 後切換一次「重新載入」。從愛音的第 15 套切換至爽世時會先顯示第 1 套。

### 雙人對話

「角色」決定平時留在桌面的人。「預先載入模型」的愛音、爽世開關可同時開啟，預設全開。主角本來就會載入，另一位才需要預載。可用「來訪角色造型」指定編號，預設跟隨主角的造型編號。爽世沒有第 15 套，此時會改用第 1 套。

先載入主角，接著背景預載來訪者。上方顯示「已就緒」後，點按有 30% 機率觸發。可把「雙人對話機率 %」調到 100 測試，設為 0 可暫停觸發。想省記憶體可關閉來訪者的預載。預載中或另一個 ZIP 缺失時，點按仍有單人互動。

「雙人對話」預設為「官方劇本」，沿用下方六篇演出後故事。選擇「自訂劇本」後，從下一次對話起隨機播放《再繞一圈》和 40 篇交往日常。同一次載入中每篇播過一輪才會重抽。兩組劇本各自播放。

[自訂劇本](pet/custom.json) 為非官方創作，內含日文台詞、繁中字幕與動作。174 段日語語音由 GPT-SoVITS 預先合成，播放時從 [GitHub](pet/voices/v040) 逐句讀取，需要網路。手機不需安裝語音模型。角色暱稱統一寫作 soyorin。

來訪者站在空間較大的一側，滑動距離為站位寬度的 16%，最多 28 點。空間不足時會限制最大間距，必要時只縮小來訪者。對話框盡量置於兩人中間，姓名牌跟隨說話者。台詞依序播放，不會連續抽到同一篇。對話中連點不會打斷，語音載入失敗時保留字幕。結束後來訪者淡出滑離。進出場共用固定大小的畫布，觸控範圍維持在主角原本的位置。

六篇演出後故事沿用台詞庫裡的字幕與語音連結。[愛音 & 爽世 1](https://haneoka.org/intl/zh-TW/stories/afterlive_10129/) · [2](https://haneoka.org/intl/zh-TW/stories/afterlive_10130/) · [3](https://haneoka.org/intl/zh-TW/stories/afterlive_10131/) ／ [爽世 & 愛音 1](https://haneoka.org/intl/zh-TW/stories/afterlive_10152/) · [2](https://haneoka.org/intl/zh-TW/stories/afterlive_10153/) · [3](https://haneoka.org/intl/zh-TW/stories/afterlive_10154/)

### 爽世的語音

沿用 0.2.16 的 121 句台詞及其語音連結。如有自備音檔，對應編號的本機檔案會優先播放。

1. 自備可使用的 MP3、M4A 或 WAV 音檔，依 [桌寵字幕](pet/soyo.json) 由 001 開始編號。例如第 22 句對應 `voices/022.mp3`。
2. 將 `voices` 資料夾放在 `soyo.zip` 最外層，與 `assets` 並列。整包須在 16 MiB 以內。替換後切換一次「重新載入」。

播放器需 WebKit、WebGL 和網路，會下載顯示函式庫，點按有語音的台詞時會向外部站台請求音檔。支援 Cubism 2 和部分 `.moc3` 模型。請只使用可信來源的檔案。

### 查看載入紀錄

在 jinsb 的 Log 找 `Live2D Pet`。分享紀錄時請先遮掉個人資訊。

- `zip-read` 表示 ZIP 已讀取。`zip-sent` 表示已送出所有分段，網頁端仍需完成解壓與繪製。
- `Pet:cubism-2` 或 `Pet:cubism-web` 表示已繪製模型。`Pet:guide` 表示正在顯示小貓。
- `Pet:duo-ready` 表示來訪者已預載。`guest-skip` 或 `Pet:guest-error` 表示來訪者預載失敗，請檢查另一個 ZIP 和造型設定。
- `zip-index` 請先選模型 1，`zip-missing` 表示 ZIP 內缺檔，`library` 請檢查網路。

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
