# ting 的 jinsb 來源

MyGO!!!!! / Ave Mujica 主題的 jinsb 插件來源。

在 jinsb 的「來源」加入：

https://raw.githubusercontent.com/siesta9650/jinsb-source/main/source.json

## 插件

- **MyGO!!!!! × Ave Mujica 像素時鐘** — 十位成員舉數字牌的鎖屏時鐘。
- **MyGO!!!!! 充電動畫** — 插上充電線時播放手寫標誌動畫。
- **BanG Dream! it's Ayon!!** — 主畫面上的透明 Live2D 桌寵，點按會動作、說話，支援愛音與爽世雙人對話。從 GitHub 自動下載模型，支援繁中、英文和日文字幕。
- **AppData（中文版）** — 長按 App 圖示管理 App 資料，原作者 ZYN。

### BanG Dream! it's Ayon!! 0.5.2

「Ayon」取自愛音（Anon）與爽世（Soyo）的名字。原有桌寵可直接更新，套件識別碼與設定鍵維持不變。

**模型只從本 GitHub 倉庫的 [live2d](live2d) 目錄下載**，目前支援千早愛音和長崎爽世。不能匯入本機 ZIP、輸入其他模型網址或新增自訂角色。「自訂劇本」只切換對話內容，角色和造型仍來自同一組模型。

- 首次啟用會先下載主角，再按預載設定下載另一位。兩份快取共約 17.7 MB。切換造型、交換主角或重開桌寵會優先讀取本機快取。
- 每個角色分開驗證。快取遺失、損壞或新版套件指定的模型改變時，只重新下載需要的檔案。系統若限制或清除網站儲存空間，可能需要再次下載。下載失敗可點提示重試。
- 快取只涵蓋模型。顯示函式庫、部分語音及國際版字幕目錄仍需網路。更新倉庫內的模型後，維護者需執行 `node pet/build.cjs` 同步更新來源的檔案大小與校驗值。
- 「語言 / 言語 / Language」可選繁體中文、English 或日本語，切換桌寵的提示、姓名牌與字幕。設定標題採多語並列，語音維持日文。英文與日文會按語音路徑優先使用 haneoka 收錄的國際版台詞（[愛音](https://haneoka.org/intl/ja/characters/2/voices/) · [爽世](https://haneoka.org/intl/ja/characters/4/voices/)）。找不到對應台詞或目錄無法使用時，顯示內建翻譯。41 篇非官方自訂劇本使用原創日文台詞及預先合成的語音。

**English**

Only Anon and Soyo from this GitHub repository are supported. Models are cached locally and shared across outfits. Local ZIP imports and custom model URLs are unavailable. **Custom** changes the dialogue only. Choose **English** for English captions, names and status messages. Voices remain in Japanese. To try a duet, preload the other character and set **Duet chance** to 100%.

**日本語**

モデルはこの GitHub リポジトリの千早愛音と長崎そよのみです。ダウンロードしたモデルは端末に保存され、衣装を切り替えても再利用できます。手元の ZIP や外部 URL からのモデル追加には対応していません。「創作」は会話の内容だけを切り替えます。「言語」で「日本語」を選ぶと、字幕、名前、読み込み表示が日本語になります。もう一人を先読みして会話率を 100% にすると、掛け合いを試せます。
