# AutoRecordSystem 自動更新紀錄系統

**繁體中文** | [English](README.en.md)

用 GitHub Actions 自動記錄「誰、在什麼時候、上傳了什麼」。組員每次 push，系統就把上傳帳號、時間、提交訊息與檔案差異整理成表格，寫回專案的 README，不必再手動維護更新紀錄。

## 效果

README 會出現像這樣的區塊（以下為虛構範例）：

> | 時間（Asia/Taipei） | 上傳帳號 | 分支 | 變更摘要 |
> |---|---|---|---|
> | 2026-01-02 14:30:05 +08:00 | member-a | feature/login | 新增登入頁面 |
> | 2026-01-02 11:12:40 +08:00 | member-b | main | 修正資料讀取錯誤；補上測試 |

點變更摘要可以看到該次上傳的每筆提交，以及每個檔案新增、刪除的行數。

## 特色

- **為小組專題設計**：表格與說明都是繁體中文，組員和老師打開 README 就能看到每次上傳。
- **分開記錄上傳者與 commit 作者**：代替組員上傳或合併分支時，仍看得出是誰上傳、內容是誰寫的。
- **每次上傳都有永久明細**：列出每筆提交，以及每個檔案新增、刪除的行數；README 只顯示最近的紀錄，舊明細仍會保留。
- **安裝只要一個檔案**：其他專案用一行 `uses` 引用，修正錯誤時不必逐一更新各專案的腳本。
- **自動執行**：網頁編輯、GitHub Desktop、指令 push 都會記錄，所有分支適用。
- **集中在一處**：各分支的上傳都記到預設分支（通常是 `main`），並標示來源分支；合併時不會因紀錄檔衝突。
- **不需要額外設定金鑰**：使用 GitHub 內建的 `GITHUB_TOKEN`，也沒有要安裝的套件。
- **不覆蓋原本內容**：只更新 README 裡的自動區塊，手寫內容會保留。
- **多人同時上傳也不漏**：遇到衝突會重讀最新版本再重試，不使用強制推送。
- **統計每人的上傳與提交**：同一提交只算一次，不含合併提交，合併分支不會灌水。
- **紀錄遺失會提醒**：合併衝突時如果弄丟紀錄，Actions 會顯示警告並列出是哪幾筆。
- **不重複記錄**：重跑同一次 Actions 不會多出一筆。

## 安裝到自己的專案

1. 在專案新增 `.github/workflows/record-push.yml`，內容如下：

   ```yaml
   name: Record team uploads

   on:
     push:
       branches: ['**']

   permissions:
     contents: write
     actions: read

   jobs:
     record:
       runs-on: ubuntu-latest
       timeout-minutes: 15
       steps:
         - uses: ccalice07/AutoRecordSystem@v1
   ```

   只需要這一個檔案，腳本會由 GitHub 自動取得，不必複製。

2. 確認專案的 **Settings → Actions → General** 允許執行 Actions。
3. commit 並 push 到預設分支。這次 push 就會成為第一筆紀錄。

系統每次會在預設分支多一筆 `github-actions[bot]` 的 commit，所以**在預設分支 push 前請先 `git pull`**；其他分支不受影響。如果預設分支的保護規則禁止直接寫入，需要請管理員調整。

## 運作方式

```text
push → record-push.yml 觸發 → record-push.cjs 讀取提交與檔案差異 → 以一筆 bot commit 寫到預設分支
```

| 產生的檔案 | 內容 |
|---|---|
| `README.md` 自動區塊 | 最近的紀錄，預設 100 筆 |
| `docs/team-activity/README.md` | 組員統計與全部紀錄的總表 |
| `docs/team-activity/pushes/<run ID>.md` | 單次上傳的完整明細 |
| `docs/team-activity/index.json` | 機器可讀的索引 |

## 調整設定

需要時在 `uses` 下面加上 `with`，沒寫的項目使用預設值：

```yaml
      - uses: ccalice07/AutoRecordSystem@v1
        with:
          readme-limit: 50
          summary-limit: 3
```

| 參數 | 預設值 | 說明 |
|---|---:|---|
| `readme-limit` | 100 | README 顯示最近幾筆紀錄 |
| `summary-limit` | 5 | 每筆摘要最多列出幾筆提交 |

`@v1` 會自動取得 v1 的修正。想固定在某個版本，改用 `@v1.0.0`。各版本的差異見 [CHANGELOG.md](CHANGELOG.md)。

詳細規則與限制請看 [docs/team-activity/GUIDE.md](docs/team-activity/GUIDE.md)。

## 測試

修改 `action.yml` 或 `.github/scripts/` 後 push 或開 PR，GitHub 會自動執行測試。也可以在自己的電腦執行，需要 Node.js，不會連線到 GitHub：

```bash
node .github/scripts/test-record-push.cjs
```

## 授權

本專案採用 [MIT License](LICENSE)，歡迎自由使用、修改與分享，只要保留原本的著作權與授權聲明。

## 本專案的上傳紀錄

這個 repo 也裝了同一套系統，下方區塊由它自動產生。

<!-- team-activity:start -->
## 自動組員更新紀錄

最近上傳者：ccalice07；時間：2026-12-31 02:47:23 +08:00。

[每次上傳的帳號、時間、提交與檔案差異](docs/team-activity/README.md)

| 時間（Asia/Taipei） | 上傳帳號 | 分支 | 變更摘要 |
|---|---|---|---|
| 2026-12-31 02:47:23 +08:00 | ccalice07 | main | [發布新版時自動移動 v1 標籤](docs/team-activity/pushes/52816514346.md) |
| 2026-12-31 02:44:59 +08:00 | ccalice07 | main | [加上組員統計與紀錄遺失警告，並修正兩個邊界情況](docs/team-activity/pushes/52816092856.md) |
| 2026-12-28 14:02:44 +08:00 | ccalice07 | main | [加上 MIT License](docs/team-activity/pushes/52236228159.md) |
| 2026-12-28 12:31:13 +08:00 | ccalice07 | main | [做成可引用的 GitHub Action](docs/team-activity/pushes/52224734928.md) |
| 2026-12-28 12:26:27 +08:00 | ccalice07 | main | [README 紀錄表格加上分支欄](docs/team-activity/pushes/52224148780.md) |
| 2026-12-28 12:22:35 +08:00 | ccalice07 | main | [紀錄集中寫到預設分支，並修正摘要與統計問題](docs/team-activity/pushes/52223681965.md) |
| 2026-12-27 22:23:14 +08:00 | ccalice07 | main | [分支改名或沒有新提交的新分支不再產生紀錄](docs/team-activity/pushes/52122214676.md) |
| 2026-12-27 22:18:23 +08:00 | ccalice07 | main | [在中英文 README 補充專案特色](docs/team-activity/pushes/52121613301.md) |
| 2026-12-26 17:42:00 +08:00 | ccalice07 | main | [Initial commit；整理自動更新紀錄系統為可重複使用的版本；改善紀錄腳本的效能、穩定性與測試；新增英文版 README 與語言切換連結；修正改寫第一個提交後強制推送會記錄失敗的問題](docs/team-activity/pushes/51929715564.md) |
<!-- team-activity:end -->
